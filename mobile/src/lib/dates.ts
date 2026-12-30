const TIME_ZONE = "Asia/Kolkata";

function format(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    ...options,
  }).format(date);
}

function dayNumber(date: Date): number {
  const [day, month, year] = format(date, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
    .split("/")
    .map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

export function formatDateTime(iso: string): string {
  return format(new Date(iso), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDay(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const daysAgo = dayNumber(now) - dayNumber(date);
  if (daysAgo <= 0) {
    return `Today, ${format(date, { hour: "numeric", minute: "2-digit" })}`;
  }
  if (daysAgo === 1) {
    return "Yesterday";
  }
  if (daysAgo < 7) {
    return `${daysAgo} days ago`;
  }
  return format(date, { day: "numeric", month: "short", year: "numeric" });
}
