/**
 * Lightweight RankMath-style content analysis for the post SEO panel.
 *
 * The rules are computed client-side from the form fields, so editors get
 * instant feedback before saving; nothing here is persisted.
 */
export const SEO_TITLE_SUFFIX = " | اکسپلور نومکس";
export const SEO_LIMITS = {
  titleMin: 30,
  titleMax: 60,
  descriptionMin: 120,
  descriptionMax: 160,
  contentMinWords: 300,
  contentWarnWords: 100,
  maxKeywords: 5,
};

export type SeoCheckStatus = "pass" | "warn" | "fail";
export type SeoTone = "good" | "ok" | "bad";

export interface SeoCheck {
  id: string;
  label: string;
  status: SeoCheckStatus;
  weight: number;
  hint?: string;
}

export interface SeoAnalysis {
  score: number;
  tone: SeoTone;
  checks: SeoCheck[];
}

export interface SeoAnalysisInput {
  title: string;
  summary?: string | null;
  bodyText: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  focusKeywords: string[];
  hasImage: boolean;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function charCount(value: string): number {
  return [...value].length;
}

/** `"بازار، نوروز, بازار"` → deduped keyword list, matching the backend rules. */
export function parseKeywords(raw: string): string[] {
  const keywords: string[] = [];
  for (const item of raw.replace(/،/g, ",").replace(/\n/g, ",").split(",")) {
    const keyword = item.trim().toLowerCase().replace(/\s+/g, " ");
    if (keyword && !keywords.includes(keyword)) keywords.push(keyword);
  }
  return keywords;
}

export function effectiveSeoTitle(title: string, seoTitle?: string | null): string {
  const custom = (seoTitle ?? "").trim();
  if (custom) return custom;
  const fallback = title.trim();
  return fallback ? `${fallback}${SEO_TITLE_SUFFIX}` : "";
}

export function effectiveSeoDescription(
  description?: string | null,
  summary?: string | null,
  bodyText?: string | null,
): string {
  const custom = (description ?? "").trim();
  if (custom) return custom;
  const lead = (summary ?? "").trim();
  if (lead) return lead;
  return (bodyText ?? "").trim().slice(0, SEO_LIMITS.descriptionMax);
}

export function analyzeSeo(input: SeoAnalysisInput): SeoAnalysis {
  const title = effectiveSeoTitle(input.title, input.seoTitle);
  const description = effectiveSeoDescription(
    input.seoDescription,
    input.summary,
    input.bodyText,
  );
  const primary = normalize(input.focusKeywords[0] ?? "");
  const content = normalize(input.bodyText);
  const checks: SeoCheck[] = [];

  if (!primary) {
    checks.push({
      id: "focus_keyword",
      label: "کلمه کلیدی تمرکز تعیین شده",
      status: "fail",
      weight: 2,
      hint: "حداقل یک کلمه کلیدی وارد کنید.",
    });
  } else {
    checks.push({
      id: "focus_keyword",
      label: "کلمه کلیدی تمرکز تعیین شده",
      status: "pass",
      weight: 1,
    });
    const inTitle = normalize(title).includes(primary);
    checks.push({
      id: "keyword_in_title",
      label: "کلمه کلیدی در عنوان سئو آمده",
      status: inTitle ? "pass" : "fail",
      weight: 2,
      hint: inTitle ? undefined : "کلمه کلیدی اصلی را در عنوان سئو قرار دهید.",
    });
    const inDescription = normalize(description).includes(primary);
    checks.push({
      id: "keyword_in_description",
      label: "کلمه کلیدی در توضیح متا آمده",
      status: inDescription ? "pass" : "fail",
      weight: 2,
      hint: inDescription ? undefined : "کلمه کلیدی اصلی را در توضیح متا بیاورید.",
    });
    const inContent = content.includes(primary);
    checks.push({
      id: "keyword_in_content",
      label: "کلمه کلیدی در متن پست آمده",
      status: inContent ? "pass" : "fail",
      weight: 2,
      hint: inContent ? undefined : "کلمه کلیدی اصلی را در متن پست استفاده کنید.",
    });
  }

  const titleLength = charCount(title);
  if (!titleLength) {
    checks.push({
      id: "title_length",
      label: "طول عنوان سئو مناسب است",
      status: "fail",
      weight: 1,
      hint: "عنوان سئو خالی است.",
    });
  } else if (
    titleLength < SEO_LIMITS.titleMin ||
    titleLength > SEO_LIMITS.titleMax
  ) {
    checks.push({
      id: "title_length",
      label: "طول عنوان سئو مناسب است",
      status: "warn",
      weight: 1,
      hint: `طول پیشنهادی ${SEO_LIMITS.titleMin} تا ${SEO_LIMITS.titleMax} نویسه است (اکنون ${titleLength}).`,
    });
  } else {
    checks.push({
      id: "title_length",
      label: "طول عنوان سئو مناسب است",
      status: "pass",
      weight: 1,
    });
  }

  const descriptionLength = charCount(description);
  if (!descriptionLength) {
    checks.push({
      id: "description_length",
      label: "طول توضیح متا مناسب است",
      status: "fail",
      weight: 1,
      hint: "توضیح متا خالی است؛ چکیده یا توضیح متا بنویسید.",
    });
  } else if (
    descriptionLength < SEO_LIMITS.descriptionMin ||
    descriptionLength > SEO_LIMITS.descriptionMax
  ) {
    checks.push({
      id: "description_length",
      label: "طول توضیح متا مناسب است",
      status: "warn",
      weight: 1,
      hint: `طول پیشنهادی ${SEO_LIMITS.descriptionMin} تا ${SEO_LIMITS.descriptionMax} نویسه است (اکنون ${descriptionLength}).`,
    });
  } else {
    checks.push({
      id: "description_length",
      label: "طول توضیح متا مناسب است",
      status: "pass",
      weight: 1,
    });
  }

  const words = input.bodyText.trim() ? input.bodyText.trim().split(/\s+/).length : 0;
  if (words < SEO_LIMITS.contentWarnWords) {
    checks.push({
      id: "content_length",
      label: "متن پست به اندازه کافی کامل است",
      status: "fail",
      weight: 2,
      hint: `متن دست‌کم ${SEO_LIMITS.contentMinWords} واژه پیشنهاد می‌شود (اکنون ${words}).`,
    });
  } else if (words < SEO_LIMITS.contentMinWords) {
    checks.push({
      id: "content_length",
      label: "متن پست به اندازه کافی کامل است",
      status: "warn",
      weight: 2,
      hint: `متن دست‌کم ${SEO_LIMITS.contentMinWords} واژه پیشنهاد می‌شود (اکنون ${words}).`,
    });
  } else {
    checks.push({
      id: "content_length",
      label: "متن پست به اندازه کافی کامل است",
      status: "pass",
      weight: 2,
    });
  }

  checks.push({
    id: "has_image",
    label: "پست تصویر شاخص دارد",
    status: input.hasImage ? "pass" : "warn",
    weight: 1,
    hint: input.hasImage ? undefined : "یک تصویر یا کاور برای پست انتخاب کنید.",
  });

  const total = checks.reduce((sum, check) => sum + check.weight, 0);
  const earned = checks.reduce(
    (sum, check) =>
      sum + (check.status === "pass" ? check.weight : check.status === "warn" ? check.weight / 2 : 0),
    0,
  );
  const score = total ? Math.round((earned / total) * 100) : 0;
  return { score, tone: score >= 80 ? "good" : score >= 50 ? "ok" : "bad", checks };
}
