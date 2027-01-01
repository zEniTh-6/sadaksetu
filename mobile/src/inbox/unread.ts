import { useEffect, useSyncExternalStore } from "react";
import { countUnread } from "../api/notifications";
import { refreshWhileInUse } from "./refreshWhileInUse";

let current = 0;
const listeners = new Set<() => void>();

export function setUnread(unread: number): void {
  current = unread;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const read = () => current;

export function useUnread(): number {
  return useSyncExternalStore(subscribe, read, read);
}

// For the tabs of each role, which stay open until the person signs out.
export function useUnreadRefresh(): void {
  useEffect(() => {
    // The last count stays if the server cannot be reached.
    const refresh = () => void countUnread().then(setUnread, () => {});
    refresh();
    const stop = refreshWhileInUse(refresh);
    return () => {
      stop();
      setUnread(0);
    };
  }, []);
}
