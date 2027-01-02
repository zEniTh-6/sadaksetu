import { Directory, File } from "expo-file-system";
import { config } from "../config";
import { savedFiles } from "../session/savedFiles";
import { currentSession } from "../session/session";

const folder = () => new Directory(savedFiles(), "photos");
const nameOf = (path: string) => `${path.replaceAll("/", "_")}.jpg`;

// The photos that people need on site without signal: of the contractor's own
// jobs and of the Officer's visits. All other photos only stay in the memory.
export function savedPhotoUri(path: string): string | undefined {
  try {
    const file = new File(folder(), nameOf(path));
    return file.exists && file.size > 0 ? file.uri : undefined;
  } catch {
    return undefined;
  }
}

// Loads what is missing, and deletes what is not needed any more.
export async function savePhotos(paths: string[]): Promise<void> {
  folder().create({ intermediates: true, idempotent: true });
  const names = new Set(paths.map(nameOf));
  for (const entry of folder().list()) {
    if (!names.has(entry.name)) {
      entry.delete();
    }
  }
  for (const path of paths) {
    const session = currentSession();
    if (!session || savedPhotoUri(path)) {
      continue;
    }
    // Under another name until it is complete.
    const part = new File(folder(), "loading.part");
    await File.downloadFileAsync(config.apiUrl + path, part, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
      idempotent: true,
    });
    if (currentSession()?.user.id === session.user.id) {
      await part.move(new File(folder(), nameOf(path)), { overwrite: true });
    } else {
      part.delete();
    }
  }
}
