import { parseMinutes } from "../time.js";

export type NewService = {
  nameEn: string;
  nameRu: string;
  namePl: string;
  durationMin: number;
  priceCents: number;
};

function cleanLabel(value: string, max: number, allowDigits: boolean): string | null {
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > max) return null;
  const pattern = allowDigits ? /^[\p{L}\p{N}\s.'’&+()/-]+$/u : /^[\p{L}\s.'’-]+$/u;
  if (!pattern.test(name)) return null;
  if (!/\p{L}/u.test(name)) return null;
  return name;
}

export function parsePriceToCents(raw: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const cents = Math.round(Number(raw) * 100);
  if (cents < 0 || cents > 1_000_000) return null;
  return cents;
}

/** `/addservice English | Russian | Polish | minutes | price` */
export function parseAddService(payload: string): NewService | null {
  const parts = payload.split("|").map((part) => part.trim());
  if (parts.length !== 5) return null;
  const [rawEn, rawRu, rawPl, durationRaw, priceRaw] = parts;
  if (rawEn === undefined || rawRu === undefined || rawPl === undefined || durationRaw === undefined || priceRaw === undefined) {
    return null;
  }
  const nameEn = cleanLabel(rawEn, 80, true);
  const nameRu = cleanLabel(rawRu, 80, true);
  const namePl = cleanLabel(rawPl, 80, true);
  if (!nameEn || !nameRu || !namePl) return null;
  if (!/^\d+$/.test(durationRaw)) return null;
  const durationMin = Number(durationRaw);
  if (durationMin < 10 || durationMin > 480) return null;
  const priceCents = parsePriceToCents(priceRaw);
  if (priceCents === null) return null;
  return { nameEn, nameRu, namePl, durationMin, priceCents };
}

export function parseMasterName(payload: string): string | null {
  return cleanLabel(payload, 60, false);
}

export function parseSingleId(payload: string): number | null {
  const match = /^(\d+)$/.exec(payload.trim());
  if (!match) return null;
  const id = Number(match[1]);
  return id >= 1 ? id : null;
}

export function parseIdPair(payload: string): { masterId: number; serviceId: number } | null {
  const match = /^(\d+)\s+(\d+)$/.exec(payload.trim());
  if (!match) return null;
  const masterId = Number(match[1]);
  const serviceId = Number(match[2]);
  if (masterId < 1 || serviceId < 1) return null;
  return { masterId, serviceId };
}

/** Weekday is ISO: 1 Monday … 7 Sunday. The window must be at least 30 minutes. */
export function parseHours(payload: string): { masterId: number; weekday: number; startMin: number; endMin: number } | null {
  const match = /^(\d+)\s+([1-7])\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})$/.exec(payload.trim());
  if (!match?.[1] || !match[2] || !match[3] || !match[4]) return null;
  const masterId = Number(match[1]);
  if (masterId < 1) return null;
  const startMin = parseMinutes(match[3]);
  const endMin = parseMinutes(match[4]);
  if (startMin === null || endMin === null || endMin - startMin < 30) return null;
  return { masterId, weekday: Number(match[2]), startMin, endMin };
}

export function parseRemoveHours(payload: string): { masterId: number; weekday: number } | null {
  const match = /^(\d+)\s+([1-7])$/.exec(payload.trim());
  if (!match?.[1] || !match[2]) return null;
  const masterId = Number(match[1]);
  if (masterId < 1) return null;
  return { masterId, weekday: Number(match[2]) };
}
