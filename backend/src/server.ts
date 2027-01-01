import { createApp } from "./app";
import { loadConfig, readEnv } from "./config";
import { closePool, openPool } from "./db/pool";
import { loadWards } from "./domain/wards";
import { updateIssueWards } from "./issues/updateIssueWards";

async function main(): Promise<void> {
  const config = loadConfig(readEnv());
  await openPool(config.db);
  loadWards();
  const updated = await updateIssueWards();
  if (updated > 0) {
    console.log(`Set the ward of ${updated} issues`);
  }

  const server = createApp(config).listen(config.port, (error) => {
    if (error) {
      console.error(error.message);
      process.exit(1);
    }
    console.log(`Listening on port ${config.port}`);
  });

  const shutDown = () => {
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutDown);
  process.on("SIGTERM", shutDown);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
