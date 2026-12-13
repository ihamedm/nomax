import { describe, expect, it } from "vitest";

import { goldAmount, goldInputText } from "../gold";

describe("goldInputText", () => {
  it("groups digits as they are typed", () => {
    expect(goldInputText("1")).toBe("1");
    expect(goldInputText("1234")).toBe("1,234");
    expect(goldInputText("25753600")).toBe("25,753,600");
  });

  it("normalizes Persian digits and drops separators", () => {
    expect(goldInputText("۲۵٬۷۵۳٬۶۰۰")).toBe("25,753,600");
    expect(goldInputText("25,753,600")).toBe("25,753,600");
  });

  it("keeps an empty field empty", () => {
    expect(goldInputText("")).toBe("");
    expect(goldInputText("abc")).toBe("");
  });
});

describe("goldAmount", () => {
  it("parses grouped and Persian input", () => {
    expect(goldAmount("25,753,600")).toBe(25_753_600);
    expect(goldAmount("۲۵٬۷۵۳٬۶۰۰")).toBe(25_753_600);
  });

  it("treats junk as zero so the form rejects it", () => {
    expect(goldAmount("")).toBe(0);
    expect(goldAmount(",")).toBe(0);
  });
});
