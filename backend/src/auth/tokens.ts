import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import type { AuthConfig } from "../config";
import { HttpError } from "../errors";

export function createAccessToken(userId: number, auth: AuthConfig): string {
  return jwt.sign({}, auth.jwtSecret, {
    algorithm: "HS256",
    subject: String(userId),
    expiresIn: auth.accessTokenMinutes * 60,
  });
}

export function readAccessToken(token: string, auth: AuthConfig): number {
  let userId: number;
  try {
    const payload = jwt.verify(token, auth.jwtSecret, {
      algorithms: ["HS256"],
    });
    userId = Number(payload.sub);
  } catch (error) {
    const expired = error instanceof jwt.TokenExpiredError;
    throw new HttpError(401, expired ? "Token expired" : "Invalid token");
  }
  if (!Number.isSafeInteger(userId)) {
    throw new HttpError(401, "Invalid token");
  }
  return userId;
}

export function createRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

// The token is random and long, so a fast hash is enough here.
export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
