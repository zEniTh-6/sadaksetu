import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { ApiError, messageOf } from "../api/client";
import type { ReportPhoto, VoiceRecording } from "../report/draft";
import { currentSession } from "../session/session";
import {
  isWaiting,
  nextItem,
  refusedWith,
  type Action,
  type QueuedItem,
} from "./actions";
import {
  fileUri,
  readItems,
  removeItem,
  storeItem,
  writeItem,
} from "./queueFiles";
import { sendAction, type Answer } from "./send";

const SECOND = 1000;
const WAITS = [30, 60, 120, 300, 600, 1800].map((count) => count * SECOND);
// After this, the person goes on and the sending continues on its own.
const LONGEST_LOOK_MS = 15 * SECOND;

type Outcome =
  { state: "sent"; answer: Answer } | { state: "refused"; error: ApiError };

export type Submitted = { isSent: true; answer: Answer } | { isSent: false };

let items: QueuedItem[] = [];
// Goes up with everything that was sent, so that the screens load again.
let sentCount = 0;
let owner: number | undefined;
let sending: Promise<void> | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
// How often there was no connection, and until when each item has to wait.
let lostCount = 0;
let waitUntil = 0;
const tries = new Map<string, { count: number; until: number }>();
let reportsUntil = 0;
interface Watcher {
  // False after the person has left the form.
  isOpen: () => boolean;
  tell: (outcome: Outcome) => void;
}
const watchers = new Map<string, Watcher>();
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function change(next: QueuedItem[]): void {
  items = next;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const readQueue = () => items;
const readSent = () => sentCount;

export const useQueue = () =>
  useSyncExternalStore(subscribe, readQueue, readQueue);
export const useSentCount = () =>
  useSyncExternalStore(subscribe, readSent, readSent);

export async function openQueue(userId: number): Promise<void> {
  owner = userId;
  const found = await readItems(userId);
  if (owner === userId) {
    // Something can have been added while the files were read.
    const known = new Set(found.map(({ id }) => id));
    change([...found, ...items.filter(({ id }) => !known.has(id))]);
    sendNow();
  }
}

// The files stay on the phone for the same person.
export function closeQueue(): void {
  owner = undefined;
  clearTimeout(timer);
  lostCount = 0;
  waitUntil = 0;
  reportsUntil = 0;
  tries.clear();
  watchers.clear();
  change([]);
}

const waitOf = (count: number) => WAITS[Math.min(count, WAITS.length) - 1];

// For a connection that came back, for the button, and when the app is opened.
// The limit of the server for reports still counts.
export function sendNow(): void {
  lostCount = 0;
  waitUntil = 0;
  tries.clear();
  void send();
}

function send(): Promise<void> {
  clearTimeout(timer);
  sending ??= sendAll().finally(() => {
    sending = undefined;
    planNext();
  });
  return sending;
}

function startOf(item: QueuedItem): number {
  return Math.max(
    waitUntil,
    tries.get(item.id)?.until ?? 0,
    item.action.type === "REPORT" ? reportsUntil : 0,
  );
}

async function sendAll(): Promise<void> {
  const userId = owner;
  for (;;) {
    const item = nextItem(items, (entry) => startOf(entry) <= Date.now());
    if (!item || userId === undefined || owner !== userId) {
      return;
    }
    try {
      const photos = item.photos.map(({ name, capturedAt }) => ({
        uri: fileUri(item, name),
        capturedAt,
      }));
      const recording = item.recording && {
        uri: fileUri(item, item.recording.name),
        language: item.recording.language,
      };
      const answer = await sendAction(item.id, item.action, photos, recording);
      lostCount = 0;
      removeItem(item);
      sentCount++;
      finish(item, { state: "sent", answer });
    } catch (error) {
      if (!(await handleFailure(item, error))) {
        return;
      }
    }
  }
}

// Returns false if trying the other items makes no sense now.
async function handleFailure(
  item: QueuedItem,
  error: unknown,
): Promise<boolean> {
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 0) {
    lostCount++;
    waitUntil = Date.now() + waitOf(lostCount);
    return false;
  }
  // The same person has to sign in again. Nothing is lost.
  if (
    status === 401 ||
    (error instanceof ApiError && error.code === "ACCOUNT_DISABLED")
  ) {
    waitUntil = Date.now() + WAITS[WAITS.length - 1];
    return false;
  }
  if (status === 429) {
    const seconds = (error as ApiError).retryAfterSeconds ?? 60;
    const until = Date.now() + seconds * SECOND;
    if (item.action.type === "REPORT") {
      reportsUntil = until;
    } else {
      tries.set(item.id, { count: 1, until });
    }
    return true;
  }
  if (status === undefined || status === 408 || status >= 500) {
    const count = (tries.get(item.id)?.count ?? 0) + 1;
    tries.set(item.id, { count, until: Date.now() + waitOf(count) });
    return true;
  }
  await refuse(item, error as ApiError);
  return true;
}

async function refuse(item: QueuedItem, error: ApiError): Promise<void> {
  const refusal = { message: messageOf(error), code: error.code };
  const others = refusedWith(item, items);
  // A screen that still waits shows the reason itself and keeps the photos.
  const isWatched = watchers.get(item.id)?.isOpen() ?? false;
  const refused = [...(isWatched ? [] : [item]), ...others].map((entry) => ({
    ...entry,
    refusal,
  }));
  for (const entry of refused) {
    // If this fails, the server says the same again later.
    await writeItem(entry).catch(() => undefined);
  }
  change(
    items.map((entry) => refused.find(({ id }) => id === entry.id) ?? entry),
  );
  if (isWatched) {
    removeItem(item);
    finish(item, { state: "refused", error });
  }
}

function finish({ id }: QueuedItem, outcome: Outcome): void {
  tries.delete(id);
  const watcher = watchers.get(id);
  watchers.delete(id);
  change(items.filter((entry) => entry.id !== id));
  watcher?.tell(outcome);
}

function planNext(): void {
  const waiting = items.filter(isWaiting);
  if (owner === undefined || waiting.length === 0) {
    return;
  }
  const next = Math.min(...waiting.map(startOf));
  timer = setTimeout(() => void send(), Math.max(SECOND, next - Date.now()));
}

// Saves first and then sends. Throws the reason if the server refuses it while
// the form is open. Otherwise the item stays with the reason. Also throws
// NotSavedError if it is neither saved nor sent.
export async function submit(
  action: Action,
  about: string,
  isOpen: () => boolean,
  photos: ReportPhoto[] = [],
  recording?: VoiceRecording,
): Promise<Submitted> {
  const { user } = currentSession()!;
  const id = randomUUID();
  let item: QueuedItem;
  try {
    item = await storeItem(
      {
        id,
        userId: user.id,
        phoneEnd: user.phone.slice(-4),
        about,
        savedAt: new Date().toISOString(),
        action,
      },
      photos,
      recording,
    );
  } catch (notSaved) {
    return sendUnsaved(id, action, photos, recording, notSaved);
  }
  const outcome = new Promise<Outcome>((tell) =>
    watchers.set(id, { isOpen, tell }),
  );
  change([...items, item]);
  waitUntil = 0;
  void send();
  const result = await Promise.race([outcome, noAnswer(id)]);
  if (result?.state === "refused") {
    throw result.error;
  }
  photos.forEach(({ uri }) => deleteFile(uri));
  if (recording) {
    deleteFile(recording.uri);
  }
  return result ? { isSent: true, answer: result.answer } : { isSent: false };
}

// Ends early when the connection is lost.
function noAnswer(id: string): Promise<undefined> {
  return new Promise((resolve) => {
    const start = Date.now();
    const check = setInterval(() => {
      const isLost = sending === undefined;
      if (isLost || Date.now() - start >= LONGEST_LOOK_MS) {
        clearInterval(check);
        watchers.delete(id);
        resolve(undefined);
      }
    }, 200);
  });
}

// The phone is full, but the server may still be reached.
async function sendUnsaved(
  id: string,
  action: Action,
  photos: ReportPhoto[],
  recording: VoiceRecording | undefined,
  notSaved: unknown,
): Promise<Submitted> {
  try {
    return {
      isSent: true,
      answer: await sendAction(id, action, photos, recording),
    };
  } catch (error) {
    const isRefused =
      error instanceof ApiError && error.status >= 400 && error.status < 500;
    throw isRefused ? error : notSaved;
  }
}

export function deleteFile(uri: string): void {
  try {
    new File(uri).delete();
  } catch {
    // The phone empties its cache itself.
  }
}

export function deleteItem(item: QueuedItem): void {
  removeItem(item);
  tries.delete(item.id);
  change(items.filter(({ id }) => id !== item.id));
}

export async function tryAgain(item: QueuedItem): Promise<void> {
  const again = { ...item, refusal: undefined };
  await writeItem(again);
  change(items.map((entry) => (entry.id === item.id ? again : entry)));
  sendNow();
}

export function findItem(id: string | undefined): QueuedItem | undefined {
  return items.find((item) => item.id === id);
}
