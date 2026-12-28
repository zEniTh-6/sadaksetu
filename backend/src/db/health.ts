import { withConnection } from "./pool";

const HEALTH_TIMEOUT_MS = 3000;

export async function pingDatabase(): Promise<void> {
  const ping = withConnection((connection) =>
    connection.execute("SELECT 1 FROM dual"),
  );

  // The driver's callTimeout still waits for a reply from the database, so it
  // does not help when the database is frozen.
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error("The database did not answer in time")),
      HEALTH_TIMEOUT_MS,
    );
  });

  try {
    await Promise.race([ping, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
