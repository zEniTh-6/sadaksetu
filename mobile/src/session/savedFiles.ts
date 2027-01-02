import { Directory, File, Paths } from "expo-file-system";

// Copies of what the server sent, for the time without signal. Not the cache,
// because the phone may empty that one at any time.
export const savedFiles = () => new Directory(Paths.document, "saved");

// The same for everybody, so it stays after signing out.
export const cityFile = () => new File(Paths.document, "city.json");

export function deleteSavedFiles(): void {
  try {
    savedFiles().delete();
  } catch {
    // Nothing was saved.
  }
}
