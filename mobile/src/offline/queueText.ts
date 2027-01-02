import { isWaiting, type QueuedItem } from "./actions";
import type { WaitingOwner } from "./queueFiles";

export function queueText(items: QueuedItem[]): string | null {
  const waiting = items.filter(isWaiting).length;
  const refused = items.length - waiting;
  const parts = [
    waiting > 0 && `${waiting} waiting to send`,
    refused > 0 && `${refused} not accepted`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

// For the sign-in page, without the whole number.
export function ownerText({ count, phoneEnd }: WaitingOwner): string {
  return `${count} ${count === 1 ? "item is" : "items are"} still on this phone. Sign in with the number ending in ${phoneEnd} to send ${count === 1 ? "it" : "them"}.`;
}
