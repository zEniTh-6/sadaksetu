import { loadConfig, readEnv } from "./config";
import { closePool, openPool } from "./db/pool";
import { closeFeedback } from "./jobs/closeFeedback";
import { lateWorkAlerts } from "./jobs/lateWorkAlerts";
import { progressChecks, scheduleProgressChecks } from "./jobs/progressCheck";
import { reportChecks } from "./jobs/reportChecks";
import { runJobs } from "./jobs/runJobs";
import { scheduleEvery } from "./jobs/schedule";

async function main(): Promise<void> {
  const config = loadConfig(readEnv());
  await openPool(config.db);

  const stop = new AbortController();
  process.on("SIGINT", () => stop.abort());
  process.on("SIGTERM", () => stop.abort());

  console.log("Worker started");
  const { progressCheckHour } = config.contractor;
  const { jobMaxAttempts } = config.reports;
  const scheduleLateWork = scheduleEvery(
    config.alerts.checkMinutes,
    ["CHECK_DEADLINES", "SEND_REMINDERS", "CLOSE_FEEDBACK"],
    jobMaxAttempts,
  );
  await runJobs(
    {
      ...reportChecks(config.locationCheck),
      ...progressChecks(progressCheckHour, config.deadlines),
      ...lateWorkAlerts(config),
      ...closeFeedback(),
    },
    async () => {
      const now = new Date();
      await scheduleProgressChecks(now, progressCheckHour, jobMaxAttempts);
      await scheduleLateWork(now);
    },
    stop.signal,
  );
  await closePool();
  console.log("Worker stopped");
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
