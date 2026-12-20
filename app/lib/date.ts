const DEFAULT_TIMEZONE =
  process.env.APP_TIMEZONE?.trim() ||
  process.env.TZ?.trim() ||
  "America/Los_Angeles";

export interface LocalTimeContext {
  isoDate: string;
  timeLabel: string;
  period: "morning" | "afternoon" | "evening" | "late night";
  timeZone: string;
}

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

/**
 * Returns the UTC epoch milliseconds for 12:00 PM in DEFAULT_TIMEZONE on a YYYY-MM-DD date.
 */
export function getLocalNoonTimestampMs(dateStr: string): number {
  const utcNoon = Date.parse(`${dateStr}T12:00:00Z`);
  if (isNaN(utcNoon)) return Date.now();
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: DEFAULT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date(utcNoon));
    const get = (type: string) =>
      Number(parts.find((p) => p.type === type)?.value ?? 0);
    const localAsUtc = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour") % 24,
      get("minute"),
      get("second")
    );
    const offsetMs = localAsUtc - utcNoon;
    return utcNoon - offsetMs;
  } catch {
    return utcNoon;
  }
}

/**
 * Returns the local date, clock time (e.g. "11:35 PM"), and time-of-day period
 * so AI coaches tailor meal/recovery advice to the user's actual hour.
 */
export function getLocalTimeContext(date: Date = new Date()): LocalTimeContext {
  const isoDate = getLocalIsoDate(date);
  try {
    const timeLabel = new Intl.DateTimeFormat("en-US", {
      timeZone: DEFAULT_TIMEZONE,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);

    const hourParts = new Intl.DateTimeFormat("en-US", {
      timeZone: DEFAULT_TIMEZONE,
      hour: "numeric",
      hour12: false,
    }).formatToParts(date);
    const hourNum = Number(hourParts.find((p) => p.type === "hour")?.value ?? 12) % 24;

    let period: LocalTimeContext["period"] = "late night";
    if (hourNum >= 5 && hourNum < 12) period = "morning";
    else if (hourNum >= 12 && hourNum < 17) period = "afternoon";
    else if (hourNum >= 17 && hourNum < 21) period = "evening";

    return { isoDate, timeLabel, period, timeZone: DEFAULT_TIMEZONE };
  } catch {
    return {
      isoDate,
      timeLabel: date.toISOString().slice(11, 16) + " UTC",
      period: "afternoon",
      timeZone: "UTC",
    };
  }
}
