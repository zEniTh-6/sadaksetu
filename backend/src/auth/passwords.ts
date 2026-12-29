import bcrypt from "bcrypt";

const COST = 12;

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
