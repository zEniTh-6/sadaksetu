const KEY = "sadaksetu.lastActivity";
const SAVE_EVERY_MS = 5_000;

// Shared by all tabs, so that working in one of them keeps the others open.
// Only a time is stored here, never a token.
export function recordActivity(now = Date.now()): void {
  if (now - (lastActivity() ?? 0) >= SAVE_EVERY_MS) {
    localStorage.setItem(KEY, String(now));
  }
}

export function forgetActivity(): void {
  localStorage.removeItem(KEY);
}

export function hasActivity(): boolean {
  return lastActivity() !== null;
}

export function isIdle(idleMinutes: number, now = Date.now()): boolean {
  const last = lastActivity();
  return last === null || now - last >= idleMinutes * 60_000;
}

export function isSignOutInOtherTab(event: StorageEvent): boolean {
  return event.key === null || (event.key === KEY && event.newValue === null);
}

function lastActivity(): number | null {
  const value = Number(localStorage.getItem(KEY));
  return value > 0 ? value : null;
}
