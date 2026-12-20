const DEFAULT_TIMEZONE =
  process.env.APP_TIMEZONE?.trim() ||
  process.env.TZ?.trim() ||
  "America/Los_Angeles";

/**
 * Returns YYYY-MM-DD in the configured local timezone (defaults to America/Los_Angeles)
 * so server renders and APIs do not roll over to tomorrow at 4:00 PM PST (00:00 UTC).
 */
export function getLocalIsoDate(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: DEFAULT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Returns YYYY-MM in the configured local timezone.
 */
export function getLocalIsoMonth(date: Date = new Date()): string {
  return getLocalIsoDate(date).slice(0, 7);
}
