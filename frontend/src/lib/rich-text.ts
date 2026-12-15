import DOMPurify from "dompurify";

/** Bodies written before the rich-text editor are plain text with newlines. */
export function isHtmlBody(text: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(text);
}

export function sanitizeHtml(html: string): string {
  // Inline styles are dropped so pasted/editor-generated font sizes and colors
  // cannot leak the admin dashboard's denser typography into public posts.
  return DOMPurify.sanitize(html, { FORBID_ATTR: ["style"] });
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
