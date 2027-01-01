import { loadConfig, readEnv } from "./config";
import { closePool, openPool } from "./db/pool";
import { progressChecks, scheduleProgressChecks } from "./jobs/progressCheck";
import { reportChecks } from "./jobs/reportChecks";
import { runJobs } from "./jobs/runJobs";

async function main(): Promise<void> {
  const config = loadConfig(readEnv());
  await openPool(config.db);

  const stop = new AbortController();
  process.on("SIGINT", () => stop.abort());
  process.on("SIGTERM", () => stop.abort());

  console.log("Worker started");
  const { progressCheckHour } = config.contractor;
  await runJobs(
    {
      ...reportChecks(config.locationCheck),
      ...progressChecks(progressCheckHour, config.deadlines),
    },
    () =>
      scheduleProgressChecks(
        new Date(),
        progressCheckHour,
        config.reports.jobMaxAttempts,
      ),
    stop.signal,
  );
  await closePool();
  console.log("Worker stopped");
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
