import type { RequestHandler } from "express";
import type { AuthConfig } from "../config";
import { findAccount, type Role, type User } from "../db/users";
import { HttpError } from "../errors";
import { readAccessToken } from "./tokens";

declare module "express-serve-static-core" {
  interface Request {
    user?: User;
  }
}

// Reads the account on every request, so disabling it or changing its role
// takes effect before the token expires.
export function requireAuth(auth: AuthConfig): RequestHandler {
  return async (req, _res, next) => {
    const token = /^Bearer (.+)$/i.exec(req.get("Authorization") ?? "")?.[1];
    if (!token) {
      throw new HttpError(401, "Login required");
    }
    const { userId, issuedAt } = readAccessToken(token, auth);
    const account = await findAccount(userId);
    if (!account) {
      throw new HttpError(401, "Invalid token");
    }
    const { user, tokensValidFrom } = account;
    if (!user.isActive) {
      throw new HttpError(403, "This account is disabled", "ACCOUNT_DISABLED");
    }
    if (tokensValidFrom && issuedAt <= tokensValidFrom) {
      throw new HttpError(401, "Login required");
    }
    req.user = user;
    next();
  };
}

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!roles.includes(currentUser(req).role)) {
      throw new HttpError(403, "Not allowed");
    }
    next();
  };
}

export function currentUser(req: { user?: User }): User {
  if (!req.user) {
    throw new HttpError(401, "Login required");
  }
  return req.user;
}
