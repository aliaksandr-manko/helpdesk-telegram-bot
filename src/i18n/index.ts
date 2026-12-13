import { en } from "./en.js";
import { pl } from "./pl.js";
import { ru } from "./ru.js";

export const dictionaries = { en, ru, pl } as const;

export type Lang = keyof typeof dictionaries;

const LANGS = new Set<string>(Object.keys(dictionaries));

export function isLang(value: string): value is Lang {
  return LANGS.has(value);
}

/** Telegram language_code is usually "en", "ru", or "pl-PL". Anything else stays English. */
export function detectLanguage(languageCode: string | undefined): Lang {
  const base = (languageCode ?? "").toLowerCase().split(/[-_]/)[0] ?? "";
  if (base === "ru") return "ru";
  if (base === "pl") return "pl";
  return "en";
}

export function t(lang: Lang, path: string, vars?: Record<string, string | number>): string {
  const parts = path.split(".");
  let node: unknown = dictionaries[lang];
  for (const part of parts) {
    if (typeof node !== "object" || node === null || !(part in node)) {
      throw new Error(`Missing translation ${lang}.${path}`);
    }
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== "string") {
    throw new Error(`Translation ${lang}.${path} is not text`);
  }
  if (!vars) return node;
  return node.replace(/\{(\w+)\}/g, (whole, key: string) => {
    const value = vars[key];
    return value === undefined ? whole : String(value);
  });
}

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export function weekdayLabel(lang: Lang, isoDay: number): string {
  const name = WEEKDAYS[isoDay - 1];
  if (!name) return String(isoDay);
  return t(lang, `weekday.${name}`);
}
