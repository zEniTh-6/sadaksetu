import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import type { AuthConfig } from "../config";
import { HttpError } from "../errors";

// Who a token belongs to and when it was given out, in milliseconds because the
// standard claim only has seconds.
export interface AccessToken {
  userId: number;
  issuedAt: Date;
}

export function createAccessToken(
  { userId, issuedAt }: AccessToken,
  auth: AuthConfig,
): string {
  return jwt.sign({ issuedAtMs: issuedAt.getTime() }, auth.jwtSecret, {
    algorithm: "HS256",
    subject: String(userId),
    expiresIn: auth.accessTokenMinutes * 60,
  });
}

export function readAccessToken(token: string, auth: AuthConfig): AccessToken {
  let userId: number;
  let issuedAt: Date;
  try {
    const payload = jwt.verify(token, auth.jwtSecret, {
      algorithms: ["HS256"],
    });
    userId = Number(payload.sub);
    issuedAt = readIssuedAt(payload);
  } catch (error) {
    const expired = error instanceof jwt.TokenExpiredError;
    throw new HttpError(401, expired ? "Token expired" : "Invalid token");
  }
  if (!Number.isSafeInteger(userId)) {
    throw new HttpError(401, "Invalid token");
  }
  return { userId, issuedAt };
}

// Tokens from before issuedAtMs existed only have the standard claim.
function readIssuedAt(payload: string | jwt.JwtPayload): Date {
  const { issuedAtMs, iat = 0 } = payload as jwt.JwtPayload;
  return new Date(typeof issuedAtMs === "number" ? issuedAtMs : iat * 1000);
}

export function createRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

// The token is random and long, so a fast hash is enough here.
export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
