import { useSyncExternalStore } from "react";

// A new photo for a report has the same address as the old one. After a
// change, all photos are loaded again instead of taken from the memory.
let current = 0;
const listeners = new Set<() => void>();

export function reloadPhotos(): void {
  current++;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const read = () => current;

export function usePhotoVersion(): number {
  return useSyncExternalStore(subscribe, read, read);
}
