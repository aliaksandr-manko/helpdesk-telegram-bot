import { describe, expect, it } from "vitest";
import { reminderPlan } from "../src/booking/reminders.js";

const HOUR = 60 * 60 * 1000;

function booking(hoursFromNow: number, flags?: { h24?: boolean; h2?: boolean; status?: "confirmed" | "cancelled" }) {
  return {
    startsAt: new Date(Date.now() + hoursFromNow * HOUR),
    status: flags?.status ?? "confirmed" as const,
    reminder24hSent: flags?.h24 ?? false,
    reminder2hSent: flags?.h2 ?? false,
  };
}

describe("reminderPlan", () => {
  it("waits until the visit is inside 24 hours", () => {
    expect(reminderPlan(booking(30), new Date())).toEqual({ send: [], skip: [] });
  });

  it("sends the day-before note at 24 hours and at 3 hours", () => {
    expect(reminderPlan(booking(24), new Date()).send).toEqual(["24h"]);
    expect(reminderPlan(booking(3), new Date())).toEqual({ send: ["24h"], skip: [] });
  });

  it("sends only the short reminder inside 2 hours and skips the late day-before note", () => {
    expect(reminderPlan(booking(2), new Date())).toEqual({ send: ["2h"], skip: ["24h"] });
    expect(reminderPlan(booking(0.5), new Date())).toEqual({ send: ["2h"], skip: ["24h"] });
  });

  it("does not repeat a note that was already sent", () => {
    expect(reminderPlan(booking(1, { h24: true }), new Date())).toEqual({ send: ["2h"], skip: [] });
    expect(reminderPlan(booking(1, { h24: true, h2: true }), new Date())).toEqual({ send: [], skip: [] });
  });

  it("ignores cancelled and past visits", () => {
    expect(reminderPlan(booking(1, { status: "cancelled" }), new Date())).toEqual({ send: [], skip: [] });
    expect(reminderPlan(booking(-1), new Date())).toEqual({ send: [], skip: [] });
  });
});
