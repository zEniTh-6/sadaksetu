import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { AuthConfig } from "../config";
import { insertAuditEntry } from "../db/auditLog";
import { withTransaction } from "../db/pool";
import {
  findRefreshTokenUser,
  insertRefreshToken,
  markSessionUsed,
  revokeRefreshToken,
} from "../db/refreshTokens";
import {
  findLoginByPhone,
  findUserById,
  lockAccount,
  type User,
} from "../db/users";
import { HttpError } from "../errors";
import { parseInput } from "../validation";
import {
  nameField,
  passwordField,
  phoneField,
  privacyNoticeField,
} from "./accountFields";
import { createAccount } from "./accounts";
import { FailedLogins, limitByIp, limitByPhone, LIMITS } from "./limits";
import { passwordMatches } from "./passwords";
import {
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
} from "./tokens";

// Strict, so that a request that tries to set a role is refused.
const registerBody = z.strictObject({
  fullName: nameField,
  phone: phoneField,
  password: passwordField,
  privacyNoticeVersion: privacyNoticeField,
});

const loginBody = z.strictObject({
  phone: phoneField,
  password: z.string().min(1).max(200),
});

const refreshTokenBody = z.strictObject({
  refreshToken: z.string().min(1).max(200),
});

export function authRoutes(auth: AuthConfig): Router {
  const router = Router();

  router.post(
    "/register",
    limitByIp(LIMITS.registerPerIp),
    validateBody(registerBody),
    limitByPhone(LIMITS.registerPerPhone),
    register,
  );
  router.post(
    "/login",
    limitByIp(LIMITS.loginPerIp),
    validateBody(loginBody),
    limitByPhone(LIMITS.loginPerPhone),
    login(auth),
  );
  router.post("/refresh", refresh(auth));
  router.post("/logout", logout);
  return router;
}

function validateBody(schema: z.ZodType): RequestHandler {
  return (req, _res, next) => {
    req.body = parseInput(schema, req.body);
    next();
  };
}

const register: RequestHandler = async (req, res) => {
  const details = req.body as z.infer<typeof registerBody>;
  const user = await createAccount({ ...details, role: "CITIZEN" });
  res.status(201).json({ user });
};

function login(auth: AuthConfig): RequestHandler {
  const failedLogins = new FailedLogins();

  return async (req, res) => {
    // From before the password is checked, so that a reset at the same moment
    // also ends this login.
    const issuedAt = new Date();
    const { phone, password } = req.body as z.infer<typeof loginBody>;
    const found = await findLoginByPhone(phone);

    if (!(await passwordMatches(password, found?.passwordHash)) || !found) {
      if (await failedLogins.add(phone, req.ip)) {
        await recordFailedLoginBurst(found?.user, req.ip);
      }
      throw new HttpError(401, "Wrong mobile number or password");
    }
    if (!found.user.isActive) {
      throw new HttpError(403, "This account is disabled");
    }

    await failedLogins.clear(phone);
    const refreshToken = await startSession(found.user, auth, issuedAt);
    res.json({
      accessToken: createAccessToken({ userId: found.user.id, issuedAt }, auth),
      refreshToken,
      user: found.user,
    });
  };
}

async function recordFailedLoginBurst(
  user: User | undefined,
  ip: string | undefined,
): Promise<void> {
  await withTransaction((connection) =>
    insertAuditEntry(connection, {
      action: "FAILED_LOGIN_BURST",
      entityType: "USER",
      entityId: user?.id,
      evidenceRefs: `ip:${ip}`,
    }),
  );
}

async function startSession(
  user: User,
  auth: AuthConfig,
  issuedAt: Date,
): Promise<string> {
  const refreshToken = createRefreshToken();
  await withTransaction(async (connection) => {
    const account = (await lockAccount(connection, user.id))!;
    if (!account.user.isActive) {
      throw new HttpError(403, "This account is disabled");
    }
    if (account.tokensValidFrom && issuedAt <= account.tokensValidFrom) {
      throw new HttpError(401, "Wrong mobile number or password");
    }
    await insertRefreshToken(
      connection,
      user.id,
      hashRefreshToken(refreshToken),
      auth.refreshTokenDays,
    );
    await insertAuditEntry(connection, {
      actor: user,
      action: "LOGIN",
      entityType: "USER",
      entityId: user.id,
    });
  });
  return refreshToken;
}

function refresh(auth: AuthConfig): RequestHandler {
  return async (req, res) => {
    const { refreshToken } = parseInput(refreshTokenBody, req.body);
    const issuedAt = new Date();
    const tokenHash = hashRefreshToken(refreshToken);
    const userId = await findRefreshTokenUser(tokenHash);
    const user = userId === undefined ? undefined : await findUserById(userId);
    if (!user) {
      throw new HttpError(401, "Login required");
    }
    if (!user.isActive) {
      throw new HttpError(403, "This account is disabled");
    }
    await markSessionUsed(tokenHash);
    const token = { userId: user.id, issuedAt };
    res.json({ accessToken: createAccessToken(token, auth), user });
  };
}

const logout: RequestHandler = async (req, res) => {
  const { refreshToken } = parseInput(refreshTokenBody, req.body);
  await revokeRefreshToken(hashRefreshToken(refreshToken));
  res.status(204).end();
};
