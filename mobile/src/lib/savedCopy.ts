import { File } from "expo-file-system";
import { ApiError } from "../api/client";
import { savedFiles } from "../session/savedFiles";
import { currentSession } from "../session/session";

export interface Saved<T> {
  data: T;
  // When this was loaded, if the phone is offline now and shows a saved copy.
  savedAt: string | null;
}

const fileOf = (name: string, userId = currentSession()?.user.id) =>
  new File(savedFiles(), `${userId}-${name}.json`);

export const isOffline = (error: unknown) =>
  error instanceof ApiError && error.status === 0;

// Keeps the last answer as text, so the list can also be read without signal.
export async function loadOrSaved<T>(
  name: string,
  load: () => Promise<T>,
): Promise<Saved<T>> {
  const userId = currentSession()?.user.id;
  try {
    const data = await load();
    // The person may have signed out in the meantime.
    if (userId !== undefined && currentSession()?.user.id === userId) {
      await saveCopy(name, data);
    }
    return { data, savedAt: null };
  } catch (error) {
    const saved = isOffline(error) ? await readCopy<T>(name) : undefined;
    if (!saved) {
      throw error;
    }
    return saved;
  }
}

export async function saveCopy<T>(name: string, data: T): Promise<void> {
  try {
    savedFiles().create({ intermediates: true, idempotent: true });
    const copy: Saved<T> = { data, savedAt: new Date().toISOString() };
    await fileOf(name).write(JSON.stringify(copy));
  } catch {
    // Without space on the phone there is only no copy.
  }
}

export async function readCopy<T>(name: string): Promise<Saved<T> | undefined> {
  try {
    return JSON.parse(await fileOf(name).text()) as Saved<T>;
  } catch {
    return undefined;
  }
}
