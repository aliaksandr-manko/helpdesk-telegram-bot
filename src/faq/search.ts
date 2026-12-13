export const FAQ_CATEGORIES = ["hours", "prices", "location", "policy"] as const;

export type FaqCategory = (typeof FAQ_CATEGORIES)[number];

export function isFaqCategory(value: string): value is FaqCategory {
  return (FAQ_CATEGORIES as readonly string[]).includes(value);
}

export type FaqRecord = {
  id: number;
  category: string;
  question: string;
  answer: string;
  keywords: string;
};

/** Lowercase, strip accents, keep letters and digits. "Strzyżenie" and "strzyzenie" match. */
export function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function searchFaq(items: FaqRecord[], query: string, limit = 5): FaqRecord[] {
  const terms = normalizeSearch(query)
    .split(" ")
    .filter((term) => term.length > 1);
  if (terms.length === 0) return [];

  return items
    .map((item) => {
      const haystack = normalizeSearch(`${item.question} ${item.keywords} ${item.answer}`);
      let score = 0;
      for (const term of terms) {
        if (haystack.includes(term)) score += 1;
      }
      return { item, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.item.id - b.item.id)
    .slice(0, limit)
    .map((row) => row.item);
}
