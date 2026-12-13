import { describe, expect, it, beforeEach } from "vitest";

import { readCache, writeCache } from "../weather-cache";

interface Sample {
  temperature: number;
}

const isSample = (data: unknown): data is Sample =>
  typeof (data as Sample)?.temperature === "number";

const KEY = "test:weather";

describe("weather cache", () => {
  beforeEach(() => localStorage.clear());

  it("round-trips a payload", () => {
    writeCache(KEY, { temperature: 31 });
    expect(readCache(KEY, isSample)?.data).toEqual({ temperature: 31 });
  });

  it("returns null when nothing is cached", () => {
    expect(readCache(KEY, isSample)).toBeNull();
  });

  it("drops entries older than six hours", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ data: { temperature: 31 }, savedAt: Date.now() - 7 * 60 * 60 * 1000 }),
    );
    expect(readCache(KEY, isSample)).toBeNull();
  });

  it("drops malformed or unvalidated entries", () => {
    localStorage.setItem(KEY, "{not json");
    expect(readCache(KEY, isSample)).toBeNull();
    localStorage.setItem(
      KEY,
      JSON.stringify({ data: { temperature: "31" }, savedAt: Date.now() }),
    );
    expect(readCache(KEY, isSample)).toBeNull();
  });
});
