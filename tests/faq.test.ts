import { describe, expect, it } from "vitest";
import { normalizeSearch, searchFaq, type FaqRecord } from "../src/faq/search.js";

const items: FaqRecord[] = [
  {
    id: 1,
    category: "prices",
    question: "Ile kosztuje wizyta?",
    answer: "Cena zależy od usługi.",
    keywords: "price cost cena",
  },
  {
    id: 2,
    category: "policy",
    question: "Czy mogę odwołać wizytę?",
    answer: "Tak, co najmniej 3 godziny wcześniej.",
    keywords: "cancel odwolanie",
  },
  {
    id: 3,
    category: "prices",
    question: "How much is coloring?",
    answer: "The price is on the booking screen.",
    keywords: "price coloring",
  },
  {
    id: 4,
    category: "policy",
    question: "Can I cancel if the price changed?",
    answer: "Yes, write to a person.",
    keywords: "cancel price",
  },
];

describe("searchFaq", () => {
  it("folds Polish accents", () => {
    expect(normalizeSearch("Strzyżenie")).toBe("strzyzenie");
    const found = searchFaq(
      [{ id: 4, category: "prices", question: "Strzyżenie", answer: "45 min", keywords: "" }],
      "strzyzenie",
    );
    expect(found.map((item) => item.id)).toEqual([4]);
  });

  it("ranks a hit on every word above a partial hit", () => {
    const found = searchFaq(items, "price cancel");
    expect(found[0]?.id).toBe(4);
    expect(found.map((item) => item.id)).toEqual([4, 1, 2, 3]);
  });

  it("ignores a one-letter query and a query with no hit", () => {
    expect(searchFaq(items, "a")).toEqual([]);
    expect(searchFaq(items, "parking")).toEqual([]);
  });
});
