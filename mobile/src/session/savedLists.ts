import { Directory, Paths } from "expo-file-system";

export const savedLists = () => new Directory(Paths.cache, "saved-lists");

export function deleteSavedLists(): void {
  try {
    savedLists().delete();
  } catch {
    // Nothing was saved.
  }
}
