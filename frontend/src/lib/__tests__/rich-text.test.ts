import { describe, expect, it } from "vitest";

import {
  bodyText,
  cleanBodyHtml,
  isHtmlBody,
  plainTextToHtml,
  sanitizeHtml,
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
});
