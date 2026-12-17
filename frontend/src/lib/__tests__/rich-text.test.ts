import { describe, expect, it } from "vitest";

import {
  bodyText,
  cleanBodyHtml,
  isHtmlBody,
  plainTextToHtml,
  sanitizeHtml,
  sanitizeSvg,
  withSource,
} from "@/lib/rich-text";

describe("rich text", () => {
  it("detects html bodies", () => {
    expect(isHtmlBody("<p>سلام</p>")).toBe(true);
    expect(isHtmlBody("قیمت طلا ۵ میلیون")).toBe(false);
    expect(isHtmlBody("کمتر از 5 > 3")).toBe(false);
  });

  it("escapes legacy plain text and keeps its line breaks", () => {
    expect(plainTextToHtml("خط اول\n<b>خط دوم</b>")).toBe(
      "خط اول<br>&lt;b&gt;خط دوم&lt;/b&gt;",
    );
  });

  it("strips scripts, inline handlers and styles", () => {
    const clean = sanitizeHtml(
      '<p onclick="steal()" style="font-size:9px">متن</p><script>alert(1)</script>',
    );
    expect(clean).toBe("<p>متن</p>");
  });

  it("keeps only text alignment styles from the editor", () => {
    expect(sanitizeHtml('<p style="text-align: center">متن</p>')).toBe(
      '<p style="text-align: center">متن</p>',
    );
    expect(
      sanitizeHtml('<h2 style="color:red; text-align: justify">تیتر</h2>'),
    ).toBe('<h2 style="text-align: justify">تیتر</h2>');
  });

  it("reads the body as plain text for descriptions", () => {
    expect(bodyText("<p>سلام <b>دنیا</b></p>")).toBe("سلام دنیا");
    expect(bodyText("<ul><li>اول</li><li>دوم</li></ul>")).toBe("اول دوم");
    expect(bodyText("متن ساده")).toBe("متن ساده");
  });

  it("drops empty editor markup", () => {
    expect(cleanBodyHtml("")).toBe("");
    expect(cleanBodyHtml("<div><br></div>")).toBe("");
    expect(cleanBodyHtml("<p>متن</p>")).toBe("<p>متن</p>");
  });

  it("keeps icon markup but drops scripts from pasted SVG", () => {
    const clean = sanitizeSvg(
      '<svg viewBox="0 0 24 24"><script>alert(1)</script><path d="M0 0h24v24H0z"/></svg>',
    );
    expect(clean).not.toContain("script");
    expect(clean).toContain('<path d="M0 0h24v24H0z"');
  });

  it("inlines the «بهبهان ما» source link before the first words", () => {
    const el = document.createElement("div");
    el.innerHTML = withSource("<h2>تیتر</h2><p>متن خبر</p>");
    const first = el.querySelector("p");
    expect(el.querySelector("h2")?.textContent).toBe("تیتر");
    expect(first?.textContent).toBe("بهبهان ما - متن خبر");
    expect(first?.querySelector("a")?.getAttribute("href")).toBe(
      "https://eitaa.com/behbahanema",
    );
    expect(withSource("")).toBe("");
  });
});
