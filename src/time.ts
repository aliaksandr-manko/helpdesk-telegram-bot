import { fromZonedTime } from "date-fns-tz";

export function parseMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

export function formatMinutes(total: number): string {
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function isValidISODate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function addDays(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match || !isValidISODate(isoDate)) throw new Error(`Bad date ${isoDate}`);
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** ISO weekday: 1 Monday … 7 Sunday. */
export function isoWeekday(isoDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match || !isValidISODate(isoDate)) throw new Error(`Bad date ${isoDate}`);
  const jsDay = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

export function zonedDateTime(isoDate: string, hhmm: string, timeZone: string): Date {
  if (!isValidISODate(isoDate) || parseMinutes(hhmm) === null) {
    throw new Error(`Bad local time ${isoDate} ${hhmm}`);
  }
  return fromZonedTime(`${isoDate}T${hhmm}:00`, timeZone);
}

export function localDateISO(date: Date, timeZone: string): string {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  // en-CA is YYYY-MM-DD, but keep the digits if a runtime inserts another separator.
  const match = /(\d{4})\D(\d{2})\D(\d{2})/.exec(formatted);
  if (!match) throw new Error(`Could not format ${date.toISOString()} in ${timeZone}`);
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function localMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hourRaw = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  const hour = hourRaw === 24 ? 0 : hourRaw;
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    throw new Error(`Could not read the time of ${date.toISOString()} in ${timeZone}`);
  }
  return hour * 60 + minute;
}
