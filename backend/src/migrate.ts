import path from "node:path";
import { loadConfig, readEnv } from "./config";
import { runMigrations } from "./db/migrations";
import { closePool, openPool } from "./db/pool";

async function main(): Promise<void> {
  await openPool(loadConfig(readEnv()).db);
  try {
    const applied = await runMigrations(path.join(__dirname, "../migrations"));
    for (const file of applied) {
      console.log(`Applied ${file}`);
    }
    if (applied.length === 0) {
      console.log("No new migrations");
    }
  } finally {
    await closePool();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
