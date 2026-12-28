import { createApp } from "./app";
import { loadConfig, readEnv } from "./config";
import { closePool, openPool } from "./db/pool";

async function main(): Promise<void> {
  const config = loadConfig(readEnv());
  await openPool(config.db);

  const server = createApp(config.isProduction).listen(config.port, (error) => {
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
