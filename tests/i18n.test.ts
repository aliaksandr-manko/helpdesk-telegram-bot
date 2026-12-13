import { describe, expect, it } from "vitest";
import { detectLanguage, dictionaries, t, type Lang } from "../src/i18n/index.js";

function leaves(value: unknown, prefix = ""): Map<string, string> {
  const found = new Map<string, string>();
  if (typeof value === "string") {
    found.set(prefix, value);
    return found;
  }
  if (typeof value === "object" && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${key}` : key;
      for (const [childPath, text] of leaves(child, path)) found.set(childPath, text);
    }
  }
  return found;
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? "").sort();
}

describe("translations", () => {
  const english = leaves(dictionaries.en);

  it("covers English, Russian, and Polish", () => {
    expect(Object.keys(dictionaries).sort()).toEqual(["en", "pl", "ru"]);
  });

  it.each(["ru", "pl"] as const)("%s has the same keys, text, and placeholders as English", (lang: Lang) => {
    const translated = leaves(dictionaries[lang]);
    expect([...translated.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [path, source] of english) {
      const text = translated.get(path);
      expect(text, path).toBeTruthy();
      expect(text?.trim(), path).not.toBe("");
      expect(placeholders(text ?? ""), path).toEqual(placeholders(source));
    }
  });

  it("fills placeholders and leaves unknown ones visible", () => {
    expect(t("en", "start.greeting", { name: "Anna" })).toBe("Hi, Anna!");
    expect(t("ru", "booking.cancelled", { id: 12 })).toContain("12");
    expect(t("pl", "reminders.h2", { business: "Studio Nova" })).toContain("{service}");
  });
});

describe("detectLanguage", () => {
  it("maps Telegram locales and falls back to English", () => {
    expect(detectLanguage(undefined)).toBe("en");
    expect(detectLanguage("en")).toBe("en");
    expect(detectLanguage("en-US")).toBe("en");
    expect(detectLanguage("ru")).toBe("ru");
    expect(detectLanguage("ru-RU")).toBe("ru");
    expect(detectLanguage("pl")).toBe("pl");
    expect(detectLanguage("pl_PL")).toBe("pl");
    expect(detectLanguage("de")).toBe("en");
    expect(detectLanguage("uk")).toBe("en");
  });
});
