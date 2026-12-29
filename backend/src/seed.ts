import { z } from "zod";
import { passwordField } from "./auth/accountFields";
import { createAccount, type AccountDetails } from "./auth/accounts";
import { loadConfig, readEnv } from "./config";
import { closePool, openPool } from "./db/pool";
import { findLoginByPhone } from "./db/users";
import { parseInput } from "./validation";

const seedEnv = z.object({
  SEED_ADMIN_PASSWORD: passwordField,
  SEED_OFFICER_PASSWORD: passwordField,
  SEED_CONTRACTOR_PASSWORD: passwordField,
});

export function seedAccounts(env: NodeJS.ProcessEnv): AccountDetails[] {
  const passwords = parseInput(seedEnv, env);
  return [
    {
      role: "ADMIN",
      fullName: "Dev Admin",
      phone: "9000000001",
      password: passwords.SEED_ADMIN_PASSWORD,
    },
    {
      role: "OFFICER",
      fullName: "Dev Officer",
      phone: "9000000002",
      password: passwords.SEED_OFFICER_PASSWORD,
    },
    {
      role: "CONTRACTOR",
      fullName: "Dev Contractor",
      phone: "9000000003",
      password: passwords.SEED_CONTRACTOR_PASSWORD,
      companyName: "Dev Roadworks",
    },
  ];
}

export async function seed(accounts: AccountDetails[]): Promise<void> {
  for (const account of accounts) {
    if (await findLoginByPhone(account.phone)) {
      console.log(`${account.role} ${account.phone} already exists`);
      continue;
    }
    await createAccount(account, "SYSTEM");
    console.log(`Created ${account.role} ${account.phone}`);
  }
}

async function main(): Promise<void> {
  const env = readEnv();
  const config = loadConfig(env);
  if (config.isProduction) {
    throw new Error("The seed accounts are for development only");
  }
  const accounts = seedAccounts(env);
  await openPool(config.db);
  try {
    await seed(accounts);
  } finally {
    await closePool();
  }
}

if (require.main === module) {
  main().catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
