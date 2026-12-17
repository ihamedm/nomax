import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { DataTable, type DataColumn } from "@/features/admin/data-table";
import { api, errorMessage, type ApiError } from "@/lib/api";
import { fa } from "@/lib/format";
import { formatRelative } from "@/lib/jalali";
import { useApi } from "@/lib/query";
import { cn } from "@/lib/cn";
import type { PostCategory } from "@/types";

type CrawlerStatus = "running" | "success" | "failed";

interface CrawlerRun {
  id: string;
  trigger: "cron" | "manual";
  status: CrawlerStatus;
  started_at: string;
  finished_at: string | null;
  fetched: number;
  matched: number;
  created: number;
  skipped: number;
  failed: number;
  error: string | null;
}

interface CrawlerSettings {
  enabled: boolean;
  keywords: string[];
  interval_minutes: number;
  category_id: number | null;
  max_posts: number;
  site: { name: string; url: string; feed_url: string };
}

interface CrawlerReport {
  latest: CrawlerRun | null;
  runs: CrawlerRun[];
  settings: CrawlerSettings;
}

const STATUS: Record<CrawlerStatus, { label: string; className: string }> = {
  running: { label: "در حال اجرا", className: "bg-amber-50 text-amber-700" },
  success: { label: "موفق", className: "bg-emerald-50 text-emerald-700" },
  failed: { label: "ناموفق", className: "bg-rose-50 text-rose-700" },
};

const TRIGGER: Record<CrawlerRun["trigger"], string> = {
  cron: "زمان‌بندی خودکار",
  manual: "اجرای دستی",
};

function duration(run: CrawlerRun): string {
  if (!run.finished_at) return "—";
  const seconds = Math.max(
    0,
    Math.round(
      (new Date(run.finished_at).getTime() - new Date(run.started_at).getTime()) / 1000,
    ),
  );
  return seconds < 60 ? `${fa(seconds)} ثانیه` : `${fa(Math.round(seconds / 60))} دقیقه`;
}

const METRICS: Array<{ key: keyof CrawlerRun; label: string }> = [
  { key: "fetched", label: "خبر دریافتی" },
  { key: "matched", label: "تطبیق کلیدواژه" },
  { key: "created", label: "پیش‌نویس ساخته‌شده" },
  { key: "skipped", label: "تکراری" },
  { key: "failed", label: "خطا" },
];

/** Crawler tab of the news module: last run report plus a live manual fetch. */
export function NewsCrawlerPanel() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useApi<CrawlerReport>(
    ["admin", "posts", "crawler"],
    "/admin/posts/crawler",
    { refetchInterval: 10_000 },
  );
  const categoriesQuery = useApi<{ items: PostCategory[] }>(
    ["admin", "post-categories"],
    "/admin/posts/categories",
  );
  const [keywordsText, setKeywordsText] = useState<string | null>(null);
  const [intervalText, setIntervalText] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const settings = data?.settings;
  const keywordsValue = keywordsText ?? (settings?.keywords ?? []).join("، ");
  const intervalValue = intervalText ?? (settings ? String(settings.interval_minutes) : "");
  const categoryValue =
    categoryId ?? (settings?.category_id != null ? String(settings.category_id) : "");

  const saveSettings = useMutation({
    mutationFn: () =>
      api<CrawlerSettings>("/admin/posts/crawler/settings", {
        method: "PATCH",
        body: JSON.stringify({
          keywords: keywordsValue,
          interval_minutes: intervalValue,
          category_id: categoryValue ? Number(categoryValue) : null,
        }),
      }),
    onSuccess: (result) => {
      setKeywordsText(result.keywords.join("، "));
      setIntervalText(String(result.interval_minutes));
      setCategoryId(result.category_id != null ? String(result.category_id) : "");
      toast("تنظیمات کراولر ذخیره شد.");
      void queryClient.invalidateQueries({ queryKey: ["admin", "posts", "crawler"] });
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const run = useMutation({
    mutationFn: () =>
      api<CrawlerRun>("/admin/posts/crawler/run", { method: "POST" }),
    onSuccess: (result) => {
      toast(
        result.status === "success"
          ? `کراول انجام شد؛ ${fa(result.created)} پیش‌نویس تازه برای بررسی.`
          : "کراول اجرا شد اما با خطا تمام شد.",
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "posts"] });
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const latest = data?.latest ?? null;
  const columns: DataColumn<CrawlerRun>[] = [
    {
      key: "started",
      header: "شروع",
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-800">{formatRelative(row.started_at)}</p>
          <p className="text-[10px] text-slate-400">{TRIGGER[row.trigger]}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "وضعیت",
      cell: (row) => (
        <span className={cn("rounded-full px-2 py-0.5 text-[11px]", STATUS[row.status].className)}>
          {STATUS[row.status].label}
        </span>
      ),
    },
    ...METRICS.map((metric) => ({
      key: metric.key,
      header: metric.label,
      cell: (row: CrawlerRun) => <span className="text-xs text-slate-600">{fa(row[metric.key] as number)}</span>,
    })),
    {
      key: "duration",
      header: "مدت",
      cell: (row) => <span className="text-xs text-slate-500">{duration(row)}</span>,
    },
    {
      key: "error",
      header: "خطا",
      cell: (row) => (
        <span className="block max-w-56 truncate text-[11px] text-rose-600" title={row.error ?? ""}>
          {row.error ?? "—"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-black text-slate-900">
              کراولر خبر «{(settings?.keywords ?? []).join("، ")}»
            </p>
            <p className="mt-1 text-xs text-slate-500">
              هر {fa(settings?.interval_minutes ?? 10)} دقیقه خوراک خبرخوان بررسی می‌شود و هر خبر تازه
              به‌صورت پیش‌نویس در همین صفحه ثبت می‌شود.
            </p>
            {settings?.site && (
              <p className="mt-1 text-[11px] text-slate-500">
                منبع کراول:{" "}
                <a
                  href={settings.site.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  dir="ltr"
                  className="font-bold text-brand-700 hover:underline"
                >
                  {settings.site.name}
                </a>
                <span className="mt-0.5 block truncate text-[10px] text-slate-400" dir="ltr">
                  {settings.site.feed_url}
                </span>
              </p>
            )}
          </div>
          <Button loading={run.isPending} onClick={() => run.mutate()}>
            دریافت تازه
          </Button>
        </div>

        <form
          className="mt-4 grid gap-2 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-[1fr_140px_200px_auto] lg:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            saveSettings.mutate();
          }}
        >
          <label className="space-y-1 text-xs text-slate-500">
            کلیدواژه‌ها (با ویرگول جدا کنید)
            <Input
              value={keywordsValue}
              onChange={(event) => setKeywordsText(event.target.value)}
              placeholder="بهبهان، خبر"
              disabled={!settings}
            />
          </label>
          <label className="space-y-1 text-xs text-slate-500">
            فاصله زمانی (دقیقه)
            <Input
              type="number"
              min={1}
              max={1440}
              value={intervalValue}
              onChange={(event) => setIntervalText(event.target.value)}
              disabled={!settings}
            />
          </label>
          <label className="space-y-1 text-xs text-slate-500">
            دسته پیش‌فرض پیش‌نویس‌ها
            <select
              value={categoryValue}
              onChange={(event) => setCategoryId(event.target.value)}
              disabled={!settings}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 disabled:opacity-60"
            >
              <option value="">بدون دسته</option>
              {(categoriesQuery.data?.items ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline" loading={saveSettings.isPending}>
            ذخیره تنظیمات
          </Button>
        </form>

        {latest ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className={cn("rounded-full px-2 py-0.5", STATUS[latest.status].className)}>
                {STATUS[latest.status].label}
              </span>
              <span>آخرین اجرا {formatRelative(latest.started_at)}</span>
              <span>· {TRIGGER[latest.trigger]}</span>
              <span>· {duration(latest)}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {METRICS.map((metric) => (
                <div key={metric.key} className="rounded-xl bg-slate-50 px-3 py-2">
                  <p className="text-[10px] text-slate-400">{metric.label}</p>
                  <p className="text-lg font-black text-slate-800">
                    {fa(latest[metric.key] as number)}
                  </p>
                </div>
              ))}
            </div>
            {latest.error && (
              <p dir="ltr" className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                {latest.error}
              </p>
            )}
          </div>
        ) : (
          <p className="mt-4 text-xs text-slate-500">
            {isLoading ? "در حال بارگذاری…" : "هنوز اجرایی ثبت نشده است."}
          </p>
        )}
        {!data?.settings.enabled && (
          <p className="mt-3 text-[11px] text-amber-700">
            زمان‌بندی خودکار خاموش است؛ فقط اجرای دستی انجام می‌شود.
          </p>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={data?.runs ?? []}
        rowKey={(row) => row.id}
        loading={isLoading}
        error={error ? errorMessage(error) : null}
        empty="هنوز اجرایی ثبت نشده است."
        minWidthClassName="min-w-[880px]"
      />
    </div>
  );
}
