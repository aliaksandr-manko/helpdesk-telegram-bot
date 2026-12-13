export const CUSTOMER_MESSAGE_MAX = 1000;
export const BROADCAST_MAX = 3500;

export function cleanText(input: string, max: number): { ok: true; text: string } | { ok: false; reason: "empty" | "long" } {
  const text = input.trim();
  if (!text) return { ok: false, reason: "empty" };
  if ([...text].length > max) return { ok: false, reason: "long" };
  return { ok: true, text };
}
