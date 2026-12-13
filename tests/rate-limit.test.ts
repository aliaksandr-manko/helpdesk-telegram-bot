import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../src/rate-limit.js";

describe("createRateLimiter", () => {
  it("allows a burst and then blocks until the window resets", () => {
    const limiter = createRateLimiter(2, 1_000);
    expect(limiter.allow("user", 0)).toBe(true);
    expect(limiter.allow("user", 10)).toBe(true);
    expect(limiter.allow("user", 20)).toBe(false);
    expect(limiter.allow("other", 20)).toBe(true);
    expect(limiter.allow("user", 1_000)).toBe(true);
  });
});
