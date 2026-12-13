import { localDateISO, localMinutes } from "../time.js";
import { clipBusyToDay, type BusyRange } from "./availability.js";

export function buildBusyByDay(
  bookings: { startsAt: Date; endsAt: Date }[],
  days: string[],
  timeZone: string,
): Map<string, BusyRange[]> {
  const map = new Map<string, BusyRange[]>();
  for (const day of days) map.set(day, []);

  for (const booking of bookings) {
    const clippedFrom = {
      startDay: localDateISO(booking.startsAt, timeZone),
      startMin: localMinutes(booking.startsAt, timeZone),
      endDay: localDateISO(booking.endsAt, timeZone),
      endMin: localMinutes(booking.endsAt, timeZone),
    };
    for (const day of days) {
      const range = clipBusyToDay({ ...clippedFrom, day });
      if (range) map.get(day)?.push(range);
    }
  }

  return map;
}
