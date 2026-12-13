import { describe, expect, it } from "vitest";
import {
  canChange,
  clipBusyToDay,
  datesWithSlots,
  generateSlots,
  rangesOverlap,
} from "../src/booking/availability.js";

const nine = 9 * 60;
const twelve = 12 * 60;

describe("generateSlots", () => {
  it("fits a visit that ends exactly when the day ends", () => {
    const slots = generateSlots({
      workStartMin: nine,
      workEndMin: twelve,
      durationMin: 60,
      stepMin: 30,
      busy: [],
    });
    expect(slots.map((slot) => slot.label)).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
  });

  it("keeps overlapping start times until something is actually booked", () => {
    const slots = generateSlots({
      workStartMin: nine,
      workEndMin: 11 * 60,
      durationMin: 45,
      stepMin: 30,
      busy: [],
    });
    expect(slots.map((slot) => slot.label)).toEqual(["09:00", "09:30", "10:00"]);
  });

  it("blocks every start that would overlap a booked visit", () => {
    const slots = generateSlots({
      workStartMin: nine,
      workEndMin: 11 * 60,
      durationMin: 45,
      stepMin: 30,
      busy: [{ startMin: nine, endMin: nine + 45 }],
    });
    expect(slots.map((slot) => slot.label)).toEqual(["10:00"]);
  });

  it("lets the next visit start when the previous one ends", () => {
    expect(rangesOverlap(10 * 60, 10 * 60 + 30, nine, 10 * 60)).toBe(false);
    const slots = generateSlots({
      workStartMin: nine,
      workEndMin: twelve,
      durationMin: 30,
      stepMin: 30,
      busy: [{ startMin: nine, endMin: 10 * 60 }],
    });
    expect(slots[0]?.label).toBe("10:00");
  });

  it("hides today's starts that are before the lead time", () => {
    const slots = generateSlots({
      workStartMin: nine,
      workEndMin: twelve,
      durationMin: 30,
      stepMin: 30,
      busy: [],
      notBeforeMin: 10 * 60 + 7,
    });
    expect(slots.map((slot) => slot.label)).toEqual(["10:30", "11:00", "11:30"]);
  });

  it("returns nothing when the service is longer than the working day", () => {
    expect(generateSlots({
      workStartMin: nine,
      workEndMin: 10 * 60,
      durationMin: 90,
      stepMin: 30,
      busy: [],
    })).toEqual([]);
  });
});

describe("clipBusyToDay", () => {
  it("returns the visit as-is on the same day", () => {
    expect(clipBusyToDay({
      startDay: "2026-12-14",
      startMin: 10 * 60,
      endDay: "2026-12-14",
      endMin: 11 * 60,
      day: "2026-12-14",
    })).toEqual({ startMin: 10 * 60, endMin: 11 * 60 });
  });

  it("does not block the next morning when a visit ends at midnight", () => {
    expect(clipBusyToDay({
      startDay: "2026-12-14",
      startMin: 23 * 60,
      endDay: "2026-12-15",
      endMin: 0,
      day: "2026-12-15",
    })).toBeNull();
    expect(clipBusyToDay({
      startDay: "2026-12-14",
      startMin: 23 * 60,
      endDay: "2026-12-15",
      endMin: 0,
      day: "2026-12-14",
    })).toEqual({ startMin: 23 * 60, endMin: 24 * 60 });
  });
});

describe("datesWithSlots", () => {
  it("offers the next Monday when today is Sunday and the specialist works Mondays", () => {
    const days = datesWithSlots({
      today: "2026-12-13",
      horizonDays: 7,
      hoursByWeekday: new Map([[1, { startMin: nine, endMin: twelve }]]),
      durationMin: 60,
      stepMin: 30,
      nowMin: 8 * 60,
      leadMin: 0,
      busyByDay: new Map(),
    });
    expect(days).toEqual(["2026-12-14"]);
  });

  it("drops today when the lead time is already past the last possible start", () => {
    const days = datesWithSlots({
      today: "2026-12-14",
      horizonDays: 2,
      hoursByWeekday: new Map([[1, { startMin: nine, endMin: twelve }]]),
      durationMin: 60,
      stepMin: 30,
      nowMin: 11 * 60 + 30,
      leadMin: 0,
      busyByDay: new Map(),
    });
    expect(days).toEqual([]);
  });
});

describe("canChange", () => {
  const start = new Date("2026-12-14T10:00:00.000Z");

  it("allows a change exactly at the notice boundary", () => {
    const now = new Date(start.getTime() - 3 * 60 * 60 * 1000);
    expect(canChange(start, now, 3 * 60 * 60 * 1000)).toBe(true);
  });

  it("refuses a change one minute inside the notice window", () => {
    const now = new Date(start.getTime() - 3 * 60 * 60 * 1000 + 60 * 1000);
    expect(canChange(start, now, 3 * 60 * 60 * 1000)).toBe(false);
  });
});
