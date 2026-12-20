import { describe, expect, it } from "vitest";

import {
  analyzeSeo,
  effectiveSeoDescription,
  effectiveSeoTitle,
  parseKeywords,
  SEO_LIMITS,
  SEO_TITLE_SUFFIX,
} from "@/lib/seo-analysis";

describe("seo-analysis", () => {
  it("parses, normalizes and dedupes keywords", () => {
    expect(parseKeywords("بازار محلی، نوروز, بازار محلی,  NOWRUZ ")).toEqual([
      "بازار محلی",
      "نوروز",
      "nowruz",
    ]);
    expect(parseKeywords("")).toEqual([]);
  });

  it("falls back to the post title and summary/body when overrides are empty", () => {
    expect(effectiveSeoTitle("خبر شهر", "  ")).toBe(`خبر شهر${SEO_TITLE_SUFFIX}`);
    expect(effectiveSeoTitle("خبر شهر", "عنوان دستی")).toBe("عنوان دستی");
    expect(effectiveSeoDescription("", "چکیده", "متن")).toBe("چکیده");
    expect(effectiveSeoDescription("", "", "متن کامل")).toBe("متن کامل");
    expect(effectiveSeoDescription("توضیح متا", "چکیده", "متن")).toBe("توضیح متا");
  });

  it("scores a fully optimized post green", () => {
    const result = analyzeSeo({
      title: "خبر شهر",
      seoTitle: "آخرین خبرها از بازار محلی بهبهان شهر",
      seoDescription: "بازار محلی " + "توضیح ".repeat(20),
      bodyText: "بازار محلی بهبهان ".repeat(160),
      focusKeywords: ["بازار محلی"],
      hasImage: true,
    });

    expect(result.checks.every((check) => check.status === "pass")).toBe(true);
    expect(result.score).toBe(100);
    expect(result.tone).toBe("good");
  });

  it("reports missing keyword and weak content without crashing", () => {
    const result = analyzeSeo({
      title: "کوتاه",
      bodyText: "",
      focusKeywords: [],
      hasImage: false,
    });

    const byId = Object.fromEntries(result.checks.map((check) => [check.id, check.status]));
    expect(byId.focus_keyword).toBe("fail");
    expect(byId.keyword_in_title).toBeUndefined();
    expect(byId.title_length).toBe("warn");
    expect(byId.description_length).toBe("fail");
    expect(byId.content_length).toBe("fail");
    expect(byId.has_image).toBe("warn");
    expect(result.tone).toBe("bad");

    const limited = analyzeSeo({
      title: "خبر",
      summary: "چکیده",
      bodyText: "متن",
      seoDescription: "کوتاه",
      focusKeywords: ["خبر"],
      hasImage: true,
    });
    const description = limited.checks.find((check) => check.id === "description_length");
    expect(description?.status).toBe("warn");
    expect(description?.hint).toContain(String(SEO_LIMITS.descriptionMin));
  });
});
