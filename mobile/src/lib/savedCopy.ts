import { File } from "expo-file-system";
import { ApiError } from "../api/client";
import { savedLists } from "../session/savedLists";
import { currentSession } from "../session/session";

export interface Saved<T> {
  data: T;
  // When this was loaded, if the phone is offline now and shows a saved copy.
  savedAt: string | null;
}

// Keeps the last answer as text, so the list can also be read without signal.
export async function loadOrSaved<T>(
  name: string,
  load: () => Promise<T>,
): Promise<Saved<T>> {
  const userId = currentSession()?.user.id;
  const fileName = `${userId}-${name}.json`;
  try {
    const data = await load();
    // The person may have signed out in the meantime.
    if (userId !== undefined && currentSession()?.user.id === userId) {
      save(fileName, { data, savedAt: new Date().toISOString() });
    }
    return { data, savedAt: null };
  } catch (error) {
    const saved =
      error instanceof ApiError && error.status === 0
        ? await read<T>(fileName)
        : undefined;
    if (!saved) {
      throw error;
    }
    return saved;
  }
}

function save<T>(fileName: string, copy: Saved<T>): void {
  try {
    savedLists().create({ intermediates: true, idempotent: true });
    new File(savedLists(), fileName).write(JSON.stringify(copy));
  } catch {
    // Without space on the phone there is only no copy.
  }
}

async function read<T>(fileName: string): Promise<Saved<T> | undefined> {
  try {
    return JSON.parse(
      await new File(savedLists(), fileName).text(),
    ) as Saved<T>;
  } catch {
    return undefined;
  }
}
