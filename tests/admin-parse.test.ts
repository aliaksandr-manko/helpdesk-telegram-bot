import { describe, expect, it } from "vitest";
import {
  parseAddService,
  parseHours,
  parseIdPair,
  parseMasterName,
  parsePriceToCents,
  parseRemoveHours,
} from "../src/admin/parse.js";
import { cleanText } from "../src/text-check.js";

describe("admin parsers", () => {
  it("reads a service in three languages", () => {
    expect(parseAddService("Haircut | Стрижка | Strzyżenie | 45 | 80")).toEqual({
      nameEn: "Haircut",
      nameRu: "Стрижка",
      namePl: "Strzyżenie",
      durationMin: 45,
      priceCents: 8000,
    });
    expect(parsePriceToCents("80.50")).toBe(8050);
    expect(parseAddService("Haircut | Стрижка | 45 | 80")).toBeNull();
    expect(parseAddService("Haircut | Стрижка | Strzyżenie | 5 | 80")).toBeNull();
  });

  it("accepts a specialist name with Polish letters", () => {
    expect(parseMasterName("  Olga   Wiśniewska ")).toBe("Olga Wiśniewska");
    expect(parseMasterName("A")).toBeNull();
    expect(parseMasterName("Anna 1")).toBeNull();
  });

  it("reads working hours and rejects a backwards window", () => {
    expect(parseHours("2 1 09:00 17:00")).toEqual({
      masterId: 2,
      weekday: 1,
      startMin: 9 * 60,
      endMin: 17 * 60,
    });
    expect(parseHours("2 0 09:00 17:00")).toBeNull();
    expect(parseHours("2 1 17:00 09:00")).toBeNull();
    expect(parseHours("2 1 09:00 09:15")).toBeNull();
    expect(parseRemoveHours("2 7")).toEqual({ masterId: 2, weekday: 7 });
    expect(parseIdPair("3 4")).toEqual({ masterId: 3, serviceId: 4 });
  });
});

describe("cleanText", () => {
  it("trims and rejects an empty or oversized message", () => {
    expect(cleanText("  hello  ", 10)).toEqual({ ok: true, text: "hello" });
    expect(cleanText("   ", 10)).toEqual({ ok: false, reason: "empty" });
    expect(cleanText("abcdef", 3)).toEqual({ ok: false, reason: "long" });
  });
});
