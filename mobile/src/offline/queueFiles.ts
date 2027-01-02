import { Directory, File, Paths } from "expo-file-system";
import { NotSavedError } from "../lib/notSaved";
import type { ReportPhoto, VoiceRecording } from "../report/draft";
import type { QueuedItem } from "./actions";

// Not the cache, because the phone may empty that one at any time.
const root = () => new Directory(Paths.document, "queue");
const folderOf = ({ id, userId }: Pick<QueuedItem, "id" | "userId">) =>
  new Directory(root(), String(userId), id);

const ITEM = "item.json";
const RECORDING = "recording.wav";

export function fileUri(item: QueuedItem, name: string): string {
  return new File(folderOf(item), name).uri;
}

// A file of an item that still waits, which only the queue may delete.
export const isQueued = (uri: string) => uri.startsWith(root().uri);

// Returns only when the photos and the details are really on the phone. Nothing
// stays behind when that fails.
export async function storeItem(
  item: Omit<QueuedItem, "photos">,
  photos: ReportPhoto[],
  recording?: VoiceRecording,
): Promise<QueuedItem> {
  const folder = folderOf(item);
  const stored: QueuedItem = {
    ...item,
    photos: photos.map(({ capturedAt }, index) => ({
      name: `${index}.jpg`,
      capturedAt,
    })),
    ...(recording && {
      recording: { name: RECORDING, language: recording.language },
    }),
  };
  try {
    folder.create({ intermediates: true, idempotent: true });
    for (const [index, { uri }] of photos.entries()) {
      await copyFile(uri, new File(folder, stored.photos[index].name));
    }
    if (recording) {
      await copyFile(recording.uri, new File(folder, RECORDING));
    }
    await writeItem(stored);
    return stored;
  } catch {
    removeItem(item);
    throw new NotSavedError();
  }
}

async function copyFile(uri: string, copy: File): Promise<void> {
  const source = new File(uri);
  await source.copy(copy);
  if (!copy.exists || copy.size === 0 || copy.size !== source.size) {
    throw new Error("The file is not complete");
  }
}

// Written next to the old one and then moved, so that a full phone or a crash
// never leaves half a file.
export async function writeItem(item: QueuedItem): Promise<void> {
  const folder = folderOf(item);
  const text = JSON.stringify(item);
  const part = new File(folder, `${ITEM}.part`);
  await part.write(text);
  if ((await part.text()) !== text) {
    throw new Error("The details are not complete");
  }
  await part.move(new File(folder, ITEM), { overwrite: true });
}

export function removeItem(item: Pick<QueuedItem, "id" | "userId">): void {
  try {
    folderOf(item).delete();
  } catch {
    // It is already gone.
  }
}

export async function readItems(userId: number): Promise<QueuedItem[]> {
  const folder = new Directory(root(), String(userId));
  if (!folder.exists) {
    return [];
  }
  const items: QueuedItem[] = [];
  for (const entry of folder.list()) {
    if (entry instanceof Directory) {
      try {
        const text = await new File(entry, ITEM).text();
        items.push(JSON.parse(text) as QueuedItem);
      } catch {
        // The app was closed before it was saved.
        entry.delete();
      }
    }
  }
  return items.sort((a, b) => a.savedAt.localeCompare(b.savedAt));
}

export interface WaitingOwner {
  phoneEnd: string;
  count: number;
}

// For the sign-in page: whose items are still on this phone.
export async function findOwners(): Promise<WaitingOwner[]> {
  if (!root().exists) {
    return [];
  }
  const owners: WaitingOwner[] = [];
  for (const entry of root().list()) {
    const items = await readItems(Number(entry.name));
    if (items.length > 0) {
      owners.push({ phoneEnd: items[0].phoneEnd, count: items.length });
    }
  }
  return owners;
}
