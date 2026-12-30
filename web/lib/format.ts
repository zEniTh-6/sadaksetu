import { messages } from "@/messages";
import type { Support } from "./issues";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const dateTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

export function formatAge(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / MINUTE_MS);
  if (minutes < 1) {
    return messages.age.now;
  }
  if (minutes < 60) {
    return messages.age.minutes(minutes);
  }
  const hours = Math.floor(minutes / 60);
  return hours < 24
    ? messages.age.hours(hours)
    : messages.age.days(Math.floor(hours / 24));
}

export function formatPlace(latitude: number, longitude: number): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

export function formatSupport(support: Support): string {
  const { distinctSupporters, firstSupportAt, lastSupportAt } = support;
  if (!firstSupportAt || !lastSupportAt) {
    return messages.queue.noSupport;
  }
  const people = messages.queue.supporters(distinctSupporters);
  if (distinctSupporters === 1) {
    return people;
  }
  const span = Date.parse(lastSupportAt) - Date.parse(firstSupportAt);
  return `${people} ${messages.queue.supportSpan(Math.floor(span / DAY_MS))}`;
}
