import DOMPurify from "dompurify";

/** Bodies written before the rich-text editor are plain text with newlines. */
export function isHtmlBody(text: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(text);
}

const TEXT_ALIGN_STYLE =
  /(?:^|;)\s*text-align\s*:\s*(left|right|center|justify)\s*(?:;|$)/i;

export function sanitizeHtml(html: string): string {
  // Allow only the rich-text editor's text-align style; drop any other inline
  // CSS so pasted/editor font sizes and colors cannot leak into public posts.
  const clean = DOMPurify.sanitize(html);
  const doc = new DOMParser().parseFromString(clean, "text/html");
  for (const element of doc.body.querySelectorAll("[style]")) {
    const align = TEXT_ALIGN_STYLE.exec(element.getAttribute("style") ?? "");
    if (align) element.setAttribute("style", `text-align: ${align[1].toLowerCase()}`);
    else element.removeAttribute("style");
  }
  return doc.body.innerHTML;
}

/** Icon markup → safe inline SVG (no scripts, no foreign objects). */
export function sanitizeSvg(markup: string): string {
  return DOMPurify.sanitize(markup, { USE_PROFILES: { svg: true, svgFilters: true } });
}

/** Plain-text body → HTML so legacy posts keep their line breaks in the editor. */
export function plainTextToHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br>");
}

/** Body as plain text, for meta descriptions and SEO fields. */
export function bodyText(text: string): string {
  if (!isHtmlBody(text)) return text;
  const el = document.createElement("div");
  // Block boundaries become spaces so list items don't run together.
  el.innerHTML = sanitizeHtml(text).replace(
    /<(?:br|\/p|\/div|\/li|\/ul|\/ol|\/h[1-6])\s*\/?>/gi,
    (tag) => `${tag} `,
  );
  return (el.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Sanitized HTML, or "" when the editor only holds empty markup. */
export function cleanBodyHtml(html: string): string {
  const clean = sanitizeHtml(html);
  return bodyText(clean) ? clean : "";
}

const SOURCE_LINK =
  '<a href="https://eitaa.com/behbahanema" target="_blank" rel="noopener noreferrer"' +
  ' class="font-bold text-amber-700 hover:underline dark:text-amber-400">بهبهان ما</a> - ';

/** Inlines the «بهبهان ما» source line before the first words of a post body. */
export function withSource(html: string): string {
  if (!html.trim()) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  // Prefer the first paragraph so the link is not swallowed by a heading.
  const target =
    doc.body.querySelector("p") ??
    doc.body.querySelector("li, blockquote, h2, h3") ??
    doc.body.firstElementChild;
  if (!target) return html;
  target.insertAdjacentHTML("afterbegin", SOURCE_LINK);
  return doc.body.innerHTML;
}
