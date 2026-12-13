import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/env.js";

const base = {
  BOT_TOKEN: "123456:test-token",
  DATABASE_URL: "postgresql://helpdesk:helpdesk@localhost:5432/helpdesk",
};

describe("parseConfig", () => {
  it("fills the studio defaults", () => {
    const config = parseConfig(base);
    expect(config.businessName).toBe("Studio Nova");
    expect(config.timeZone).toBe("Europe/Warsaw");
    expect(config.currency).toBe("PLN");
    expect(config.botMode).toBe("polling");
    expect(config.adminIds.size).toBe(0);
    expect(config.cancelNoticeHours).toBe(3);
    expect(config.slotStepMin).toBe(30);
  });

  it("rejects a bad timezone and a webhook without https", () => {
    expect(() => parseConfig({ ...base, BUSINESS_TIMEZONE: "Mars/Olympus" })).toThrow(/BUSINESS_TIMEZONE/);
    expect(() => parseConfig({
      ...base,
      BOT_MODE: "webhook",
      WEBHOOK_URL: "http://example.com/telegram/webhook",
      WEBHOOK_SECRET: "abcdefghijklmnop",
    })).toThrow(/WEBHOOK_URL/);
  });

  it("accepts a webhook config and a list of admin ids", () => {
    const config = parseConfig({
      ...base,
      BOT_MODE: "webhook",
      WEBHOOK_URL: "https://studio.example.com/telegram/webhook",
      WEBHOOK_SECRET: "abcdefghijklmnop",
      ADMIN_IDS: "10, 20",
      OPERATOR_LANGUAGE: "pl",
    });
    expect(config.botMode).toBe("webhook");
    expect([...config.adminIds]).toEqual(["10", "20"]);
    expect(config.operatorLanguage).toBe("pl");
  });
});
