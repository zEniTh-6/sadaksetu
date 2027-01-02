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

// The date in India, as YYYY-MM-DD.
export function dayInCity(time: Date): string {
  return new Date(dayNumber(time) * 86_400_000).toISOString().slice(0, 10);
}

// For a date without a time, such as 2027-01-26.
export function formatDate(day: string): string {
  return format(new Date(day), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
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

export function formatTime(iso: string): string {
  return format(new Date(iso), { hour: "numeric", minute: "2-digit" });
}

// For a title, such as "3 January", with the year if it is another one.
export function formatDayAndMonth(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const isThisYear = dayInCity(date).slice(0, 4) === dayInCity(now).slice(0, 4);
  return format(date, {
    day: "numeric",
    month: "long",
    year: isThisYear ? undefined : "numeric",
  });
}

export function daysBetween(iso: string, now: Date): number {
  return dayNumber(now) - dayNumber(new Date(iso));
}

export function formatDay(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const daysAgo = daysBetween(iso, now);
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
