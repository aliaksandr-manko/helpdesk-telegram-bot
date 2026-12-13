import type { Lang } from "../i18n/index.js";
import { zonedDateTime } from "../time.js";

const LOCALES: Record<Lang, string> = { en: "en-GB", ru: "ru-RU", pl: "pl-PL" };

export function serviceName(
  service: { nameEn: string; nameRu: string; namePl: string },
  lang: Lang,
): string {
  if (lang === "ru") return service.nameRu;
  if (lang === "pl") return service.namePl;
  return service.nameEn;
}

export function faqQuestion(
  item: { questionEn: string; questionRu: string; questionPl: string },
  lang: Lang,
): string {
  if (lang === "ru") return item.questionRu;
  if (lang === "pl") return item.questionPl;
  return item.questionEn;
}

export function faqAnswer(
  item: { answerEn: string; answerRu: string; answerPl: string },
  lang: Lang,
): string {
  if (lang === "ru") return item.answerRu;
  if (lang === "pl") return item.answerPl;
  return item.answerEn;
}

export function formatPrice(cents: number, currency: string, lang: Lang): string {
  return new Intl.NumberFormat(LOCALES[lang], { style: "currency", currency }).format(cents / 100);
}

export function formatWhen(date: Date, lang: Lang, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALES[lang], {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatDayLabel(isoDate: string, lang: Lang, timeZone: string): string {
  const noon = zonedDateTime(isoDate, "12:00", timeZone);
  return new Intl.DateTimeFormat(LOCALES[lang], {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(noon);
}
