import { loadConfig, readEnv } from "./config";
import { requeueFailedChecks } from "./db/aiResults";
import { closePool, openPool, withTransaction } from "./db/pool";

async function main(): Promise<void> {
  await openPool(loadConfig(readEnv()).db);
  try {
    const count = await withTransaction(requeueFailedChecks);
    console.log(`${count} failed AI checks will be tried again`);
  } finally {
    await closePool();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
