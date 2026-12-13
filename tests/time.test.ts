import { describe, expect, it } from "vitest";
import { addDays, isoWeekday, isValidISODate, localDateISO, localMinutes, parseMinutes, zonedDateTime } from "../src/time.js";

describe("calendar helpers", () => {
  it("rejects a calendar date that does not exist", () => {
    expect(isValidISODate("2026-02-31")).toBe(false);
    expect(isValidISODate("2026-12-13")).toBe(true);
  });

  it("rolls across the new year and maps Sunday to weekday 7", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(isoWeekday("2026-12-13")).toBe(7);
    expect(isoWeekday("2026-12-14")).toBe(1);
    expect(parseMinutes("09:30")).toBe(9 * 60 + 30);
    expect(parseMinutes("24:00")).toBeNull();
  });
});

describe("studio timezone", () => {
  it("converts Warsaw winter and summer time to UTC", () => {
    expect(zonedDateTime("2026-01-15", "10:00", "Europe/Warsaw").toISOString()).toBe("2026-01-15T09:00:00.000Z");
    expect(zonedDateTime("2026-03-29", "10:00", "Europe/Warsaw").toISOString()).toBe("2026-03-29T08:00:00.000Z");
  });

  it("reads the local date and minutes back from those instants", () => {
    const summer = zonedDateTime("2026-03-29", "10:00", "Europe/Warsaw");
    expect(localDateISO(summer, "Europe/Warsaw")).toBe("2026-03-29");
    expect(localMinutes(summer, "Europe/Warsaw")).toBe(10 * 60);
  });
});
