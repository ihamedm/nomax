import { useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import { TablerIcon, type TablerIconName } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { bodyText } from "@/lib/rich-text";
import {
  SEO_LIMITS,
  analyzeSeo,
  effectiveSeoDescription,
  effectiveSeoTitle,
  parseKeywords,
  type SeoCheckStatus,
  type SeoTone,
} from "@/lib/seo-analysis";
import type { PostSchemaType } from "@/types";

export interface PostSeoForm {
  seo_title: string;
  seo_description: string;
  focus_keywords: string;
  canonical_url: string;
  robots_index: boolean;
  robots_follow: boolean;
  og_title: string;
  og_description: string;
  og_image_url: string;
  schema_type: PostSchemaType;
}

export const EMPTY_POST_SEO: PostSeoForm = {
  seo_title: "",
  seo_description: "",
  focus_keywords: "",
  canonical_url: "",
  robots_index: true,
  robots_follow: true,
  og_title: "",
  og_description: "",
  og_image_url: "",
  schema_type: "auto",
};

const SCHEMA_OPTIONS: { value: PostSchemaType; label: string }[] = [
  { value: "auto", label: "خودکار (بر اساس نوع پست)" },
  { value: "article", label: "Article — مقاله" },
  { value: "news_article", label: "NewsArticle — خبر" },
  { value: "video_object", label: "VideoObject — ویدئو" },
  { value: "none", label: "بدون داده ساختاریافته" },
];

interface PostSeoPanelProps {
  values: PostSeoForm;
  onChange: (patch: Partial<PostSeoForm>) => void;
  title: string;
  slug: string;
  summary: string;
  body: string;
  coverImage: string | null;
}

function lengthTone(length: number, min: number, max: number): string {
  if (!length) return "text-slate-400";
  return length >= min && length <= max ? "text-emerald-600" : "text-amber-600";
}

const TONE_BADGE: Record<SeoTone, string> = {
  good: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ok: "bg-amber-50 text-amber-700 border-amber-200",
  bad: "bg-rose-50 text-rose-700 border-rose-200",
};

const CHECK_STYLE: Record<SeoCheckStatus, string> = {
  pass: "bg-emerald-100 text-emerald-700",
  warn: "bg-amber-100 text-amber-700",
  fail: "bg-rose-100 text-rose-700",
};

const CHECK_ICON: Record<SeoCheckStatus, TablerIconName> = {
  pass: "check",
  warn: "alert-triangle",
  fail: "x",
};

export function PostSeoPanel({
  values,
  onChange,
  title,
  slug,
  summary,
  body,
  coverImage,
}: PostSeoPanelProps) {
  const [tab, setTab] = useState<"general" | "social" | "advanced">("general");
  const plainBody = useMemo(() => bodyText(body), [body]);
  const keywords = useMemo(() => parseKeywords(values.focus_keywords), [values.focus_keywords]);
  const previewTitle = effectiveSeoTitle(title, values.seo_title);
  const previewDescription = effectiveSeoDescription(
    values.seo_description,
    summary,
    plainBody,
  );
  const previewImage = values.og_image_url.trim() || coverImage;
  const analysis = useMemo(
    () =>
      analyzeSeo({
        title,
        summary,
        bodyText: plainBody,
        seoTitle: values.seo_title,
        seoDescription: values.seo_description,
        focusKeywords: keywords,
        hasImage: Boolean(previewImage),
      }),
    [title, summary, plainBody, values.seo_title, values.seo_description, keywords, previewImage],
  );
  const titleLength = [...previewTitle].length;
  const descriptionLength = [...previewDescription].length;
  const path = `/explore/${slug || "…"}`;

  return (
    <section
      aria-label="تنظیمات سئو"
      className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-3 sm:col-span-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-black text-slate-900">سئوی پست</h3>
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 text-[11px] font-bold",
              TONE_BADGE[analysis.tone],
            )}
          >
            امتیاز {analysis.score} از ۱۰۰
          </span>
        </div>
        <div role="tablist" className="flex gap-1 rounded-xl bg-slate-200/70 p-1">
          {(
            [
              ["general", "عمومی"],
              ["social", "شبکه اجتماعی"],
              ["advanced", "پیشرفته"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors",
                tab === key
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "general" && (
        <div className="space-y-3">
          {/* Google search result preview */}
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-[10px] font-black text-white">
                ن
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800">نومکس</p>
                <p dir="ltr" className="truncate text-left text-[11px] text-slate-500">
                  nomax.ir{path}
                </p>
              </div>
            </div>
            <p className="mt-2 line-clamp-2 text-sm font-medium text-blue-700">
              {previewTitle || "عنوان سئو را وارد کنید"}
            </p>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">
              {previewDescription || "توضیح متا هنوز نوشته نشده است."}
            </p>
          </div>

          <label className="block space-y-1 text-xs text-slate-500">
            <span className="flex items-center justify-between gap-2">
              <span>عنوان سئو (اختیاری)</span>
              <span dir="ltr" className={lengthTone(titleLength, SEO_LIMITS.titleMin, SEO_LIMITS.titleMax)}>
                {titleLength}/{SEO_LIMITS.titleMax}
              </span>
            </span>
            <Input
              value={values.seo_title}
              onChange={(event) => onChange({ seo_title: event.target.value })}
              placeholder={title ? `${title} | اکسپلور نومکس` : "اگر خالی بماند، از عنوان پست استفاده می‌شود"}
              className="h-11 text-sm"
            />
          </label>

          <label className="block space-y-1 text-xs text-slate-500">
            <span className="flex items-center justify-between gap-2">
              <span>توضیح متا (اختیاری)</span>
              <span
                dir="ltr"
                className={lengthTone(
                  descriptionLength,
                  SEO_LIMITS.descriptionMin,
                  SEO_LIMITS.descriptionMax,
                )}
              >
                {descriptionLength}/{SEO_LIMITS.descriptionMax}
              </span>
            </span>
            <textarea
              value={values.seo_description}
              rows={3}
              onChange={(event) => onChange({ seo_description: event.target.value })}
              placeholder="اگر خالی بماند، چکیده یا ابتدای متن پست استفاده می‌شود."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm leading-6 text-slate-900 outline-hidden placeholder:text-slate-400 focus:border-brand-400"
            />
          </label>

          <label className="block space-y-1 text-xs text-slate-500">
            <span>کلمه‌های کلیدی تمرکز</span>
            <Input
              value={values.focus_keywords}
              onChange={(event) => onChange({ focus_keywords: event.target.value })}
              placeholder="مثلاً: بازار محلی، نوروز"
              className="h-11 text-sm"
            />
            <span className="block text-[10px] text-slate-400">
              با ویرگول جدا کنید؛ حداکثر {SEO_LIMITS.maxKeywords} مورد و مورد اول کلمه کلیدی اصلی است.
            </span>
          </label>
          {keywords.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {keywords.map((keyword, index) => (
                <span
                  key={keyword}
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-bold",
                    index === 0
                      ? "bg-brand-50 text-brand-700"
                      : "bg-slate-100 text-slate-600",
                  )}
                >
                  {index === 0 && (
                    <TablerIcon
                      name="star"
                      filled
                      className="me-0.5 inline h-3 w-3 align-[-2px]"
                    />
                  )}
                  {keyword}
                </span>
              ))}
            </div>
          )}
          {keywords.length > SEO_LIMITS.maxKeywords && (
            <p className="text-[11px] text-rose-600">
              تعداد کلمه‌های کلیدی بیشتر از {SEO_LIMITS.maxKeywords} مورد است.
            </p>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-black text-slate-800">تحلیل محتوا</p>
            <ul className="space-y-2">
              {analysis.checks.map((check) => (
                <li key={check.id} className="flex items-start gap-2">
                  <span
                    aria-hidden
                    className={cn(
                      "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-black",
                      CHECK_STYLE[check.status],
                    )}
                  >
                    {CHECK_ICON[check.status] && (
                      <TablerIcon name={CHECK_ICON[check.status]} className="h-3 w-3" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-700">{check.label}</p>
                    {check.hint && (
                      <p className="text-[10px] leading-4 text-slate-400">{check.hint}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === "social" && (
        <div className="space-y-3">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {previewImage ? (
              <img src={previewImage} alt="" className="h-36 w-full object-cover" />
            ) : (
              <div className="flex h-24 items-center justify-center bg-gradient-to-br from-brand-700 to-slate-800 text-[11px] text-white/70">
                تصویر اشتراک‌گذاری
              </div>
            )}
            <div className="space-y-1 p-3">
              <p dir="ltr" className="text-left text-[10px] uppercase text-slate-400">
                nomax.ir
              </p>
              <p className="line-clamp-2 text-sm font-bold text-slate-900">
                {values.og_title.trim() || previewTitle || "عنوان پست"}
              </p>
              <p className="line-clamp-2 text-xs leading-5 text-slate-500">
                {values.og_description.trim() || previewDescription || "توضیح پست"}
              </p>
            </div>
          </div>

          <label className="block space-y-1 text-xs text-slate-500">
            <span>عنوان اشتراک‌گذاری (og:title)</span>
            <Input
              value={values.og_title}
              onChange={(event) => onChange({ og_title: event.target.value })}
              placeholder={previewTitle || "خالی = عنوان سئو"}
              className="h-11 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs text-slate-500">
            <span>توضیح اشتراک‌گذاری (og:description)</span>
            <textarea
              value={values.og_description}
              rows={2}
              onChange={(event) => onChange({ og_description: event.target.value })}
              placeholder="خالی = توضیح متا"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm leading-6 text-slate-900 outline-hidden placeholder:text-slate-400 focus:border-brand-400"
            />
          </label>
          <div className="space-y-1 text-xs text-slate-500">
            <span>تصویر اشتراک‌گذاری (og:image)</span>
            <div className="flex gap-1.5">
              <Input
                dir="ltr"
                value={values.og_image_url}
                onChange={(event) => onChange({ og_image_url: event.target.value })}
                placeholder="https://…"
                className="h-11 text-sm"
              />
              {coverImage && (
                <button
                  type="button"
                  onClick={() => onChange({ og_image_url: coverImage })}
                  className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  استفاده از کاور
                </button>
              )}
            </div>
            <span className="block text-[10px] text-slate-400">
              خالی = تصویر کاور یا مدیای پست.
            </span>
          </div>
        </div>
      )}

      {tab === "advanced" && (
        <div className="space-y-3">
          <label className="block space-y-1 text-xs text-slate-500">
            <span>آدرس کانونیکال (canonical)</span>
            <Input
              dir="ltr"
              value={values.canonical_url}
              onChange={(event) => onChange({ canonical_url: event.target.value })}
              placeholder={path}
              className="h-11 text-sm"
            />
            <span className="block text-[10px] text-slate-400">
              خالی یعنی آدرس اصلی پست (/explore/…) استفاده شود.
            </span>
          </label>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs font-black text-slate-800">موتورهای جستجو (robots)</p>
            <label className="flex items-start gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={values.robots_index}
                onChange={(event) => onChange({ robots_index: event.target.checked })}
                className="mt-0.5"
              />
              <span>
                ایندکس شدن این پست (index)
                <span className="block text-[10px] text-slate-400">
                  با خاموش کردن، پست از sitemap هم حذف می‌شود.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={values.robots_follow}
                onChange={(event) => onChange({ robots_follow: event.target.checked })}
                className="mt-0.5"
              />
              <span>
                دنبال کردن لینک‌های این پست (follow)
              </span>
            </label>
          </div>

          <label className="block space-y-1 text-xs text-slate-500">
            <span>نوع داده ساختاریافته (Schema)</span>
            <select
              value={values.schema_type}
              onChange={(event) =>
                onChange({ schema_type: event.target.value as PostSchemaType })
              }
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"
            >
              {SCHEMA_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className="block text-[10px] text-slate-400">
              حالت خودکار برای ویدئوها VideoObject و برای بقیه NewsArticle تولید می‌کند.
            </span>
          </label>
        </div>
      )}
    </section>
  );
}
