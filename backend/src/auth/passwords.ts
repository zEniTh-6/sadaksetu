import { randomInt } from "node:crypto";
import bcrypt from "bcrypt";

const COST = 12;

// Without characters that look alike when someone reads them out.
const LETTERS = "abcdefghjkmnpqrstuvwxyz";
const DIGITS = "23456789";

const pick = (from: string, count: number) =>
  Array.from({ length: count }, () => from[randomInt(from.length)]).join("");

// Such as "kfwp-7392-hxrm-4685", to be typed once.
export function createTemporaryPassword(): string {
  return [
    pick(LETTERS, 4),
    pick(DIGITS, 4),
    pick(LETTERS, 4),
    pick(DIGITS, 4),
  ].join("-");
}

let unusedHash: Promise<string> | undefined;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

// Compares even when there is no account, so that the response time does not
// show which numbers are registered.
export async function passwordMatches(
  password: string,
  hash: string | undefined,
): Promise<boolean> {
  unusedHash ??= hashPassword("no account has this password");
  const matches = await bcrypt.compare(password, hash ?? (await unusedHash));
  return matches && hash !== undefined;
}
