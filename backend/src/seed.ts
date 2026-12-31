import { z } from "zod";
import { passwordField } from "./auth/accountFields";
import { createAccount, type AccountDetails } from "./auth/accounts";
import { loadConfig, readEnv } from "./config";
import {
  findCalendarPeriods,
  insertCalendarPeriod,
} from "./db/calendarPeriods";
import { closePool, openPool, withTransaction } from "./db/pool";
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
    {
      role: "CONTRACTOR",
      fullName: "Dev Contractor Two",
      phone: "9000000004",
      password: passwords.SEED_CONTRACTOR_PASSWORD,
      companyName: "Sample Paving",
      contactPhone: "9000000014",
    },
    {
      role: "CONTRACTOR",
      fullName: "Dev Contractor Three",
      phone: "9000000005",
      password: passwords.SEED_CONTRACTOR_PASSWORD,
      companyName: "Sample Civil Works",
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

const HOLIDAYS = [
  { name: "Republic Day", date: "01-26" },
  { name: "Maharashtra Day", date: "05-01" },
  { name: "Independence Day", date: "08-15" },
  { name: "Gandhi Jayanti", date: "10-02" },
];

// Only holidays with a fixed date, for this year and the next one.
export async function seedHolidays(year: number): Promise<void> {
  await withTransaction(async (connection) => {
    const known = await findCalendarPeriods(connection);
    for (const { name, date } of HOLIDAYS) {
      for (const day of [`${year}-${date}`, `${year + 1}-${date}`]) {
        if (known.some((period) => period.firstDay === day)) {
          continue;
        }
        await insertCalendarPeriod(connection, {
          name,
          type: "HOLIDAY",
          firstDay: day,
          lastDay: day,
          appliesToHigh: false,
        });
        console.log(`Created holiday ${day} ${name}`);
      }
    }
  });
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
    await seedHolidays(new Date().getFullYear());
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
