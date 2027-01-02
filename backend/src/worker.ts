import { createAiClient } from "./ai/AiClient";
import { loadConfig, readEnv } from "./config";
import { closePool, openPool } from "./db/pool";
import { aiChecks } from "./jobs/aiChecks";
import { closeFeedback } from "./jobs/closeFeedback";
import { deleteRecordings } from "./jobs/deleteRecordings";
import { lateWorkAlerts } from "./jobs/lateWorkAlerts";
import { progressChecks, scheduleProgressChecks } from "./jobs/progressCheck";
import { recurrenceCheck } from "./jobs/recurrence";
import { reportChecks } from "./jobs/reportChecks";
import { runJobs } from "./jobs/runJobs";
import { scheduleEvery } from "./jobs/schedule";
import { writeOutRecordings } from "./jobs/writeOutRecordings";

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
    [
      "CHECK_DEADLINES",
      "SEND_REMINDERS",
      "CLOSE_FEEDBACK",
      "DELETE_RECORDINGS",
    ],
    jobMaxAttempts,
  );
  const mainLoop = runJobs(
    {
      ...reportChecks(config.locationCheck),
      ...recurrenceCheck(config.reports),
      ...progressChecks(progressCheckHour, config.deadlines),
      ...lateWorkAlerts(config),
      ...closeFeedback(),
      ...deleteRecordings(config.reports.detailWindowDays),
    },
    async () => {
      const now = new Date();
      await scheduleProgressChecks(now, progressCheckHour, jobMaxAttempts);
      await scheduleLateWork(now);
    },
    stop.signal,
  );
  // A loop of its own, so that a slow or stopped AI service holds up nothing
  // else.
  const aiLoop = config.ai
    ? runJobs(
        aiChecks(createAiClient(config.ai), config.reports),
        async () => undefined,
        stop.signal,
      )
    : console.log("AI_URL is not set, so the AI checks wait");
  // Recordings take longer, so the photos do not wait for them either.
  const voiceLoop =
    config.ai && config.reports.voice.isOn
      ? runJobs(
          writeOutRecordings(createAiClient(config.ai)),
          async () => undefined,
          stop.signal,
        )
      : undefined;
  await Promise.all([mainLoop, aiLoop, voiceLoop]);
  await closePool();
  console.log("Worker stopped");
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
