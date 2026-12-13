import { addDays, formatMinutes, isoWeekday } from "../time.js";

/** A busy stretch on a single studio day, in minutes from local midnight. End is exclusive. */
export type BusyRange = { startMin: number; endMin: number };

export type Slot = { startMin: number; label: string };

/** Half-open ranges: a visit that ends at 10:00 does not block a visit that starts at 10:00. */
export function rangesOverlap(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && startB < endA;
}

export function generateSlots(input: {
  workStartMin: number;
  workEndMin: number;
  durationMin: number;
  stepMin: number;
  busy: BusyRange[];
  /** Hide starts strictly before this minute. Used for "today" plus the lead time. */
  notBeforeMin?: number;
}): Slot[] {
  if (input.stepMin <= 0 || input.durationMin <= 0) return [];
  if (input.workEndMin <= input.workStartMin) return [];

  const slots: Slot[] = [];
  for (let start = input.workStartMin; start + input.durationMin <= input.workEndMin; start += input.stepMin) {
    if (input.notBeforeMin !== undefined && start < input.notBeforeMin) continue;
    const end = start + input.durationMin;
    const blocked = input.busy.some((range) => rangesOverlap(start, end, range.startMin, range.endMin));
    if (!blocked) slots.push({ startMin: start, label: formatMinutes(start) });
  }
  return slots;
}

/**
 * Clip a visit onto one calendar day.
 * A visit that ends at local midnight is stored as the next day at 00:00, so that
 * boundary does not block the following morning.
 */
export function clipBusyToDay(input: {
  startDay: string;
  startMin: number;
  endDay: string;
  endMin: number;
  day: string;
}): BusyRange | null {
  if (input.day < input.startDay || input.day > input.endDay) return null;
  if (input.day === input.endDay && input.endMin === 0 && input.startDay !== input.endDay) return null;

  const startMin = input.day === input.startDay ? input.startMin : 0;
  const endMin = input.day === input.endDay ? input.endMin : 24 * 60;
  if (endMin <= startMin) return null;
  return { startMin, endMin };
}

export function datesWithSlots(input: {
  today: string;
  horizonDays: number;
  hoursByWeekday: Map<number, { startMin: number; endMin: number }>;
  durationMin: number;
  stepMin: number;
  nowMin: number;
  leadMin: number;
  busyByDay: Map<string, BusyRange[]>;
}): string[] {
  const days: string[] = [];
  for (let offset = 0; offset < input.horizonDays; offset += 1) {
    const day = addDays(input.today, offset);
    const hours = input.hoursByWeekday.get(isoWeekday(day));
    if (!hours) continue;
    const slots = generateSlots({
      workStartMin: hours.startMin,
      workEndMin: hours.endMin,
      durationMin: input.durationMin,
      stepMin: input.stepMin,
      busy: input.busyByDay.get(day) ?? [],
      notBeforeMin: offset === 0 ? input.nowMin + input.leadMin : undefined,
    });
    if (slots.length > 0) days.push(day);
  }
  return days;
}

export function canChange(startsAt: Date, now: Date, noticeMs: number): boolean {
  return startsAt.getTime() - now.getTime() >= noticeMs;
}
