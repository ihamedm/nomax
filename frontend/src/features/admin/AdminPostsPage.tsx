import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { TablerIcon } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { useToast } from "@/components/ui/toast";
import { AdminModal } from "@/features/admin/AdminModal";
import { NewsCrawlerPanel } from "@/features/admin/NewsCrawlerPanel";
import { PostCategoriesPanel } from "@/features/admin/PostCategoriesPanel";
import {
  EMPTY_POST_SEO,
  PostSeoPanel,
  type PostSeoForm,
} from "@/features/admin/PostSeoPanel";
import { DataTable, type DataColumn, type PageMeta } from "@/features/admin/data-table";
import {
  POST_CARD_SIZES,
  POST_CARD_SIZE_HINT,
  POST_CARD_SIZE_LABEL,
  POST_TYPE_LABEL,
  postCoverImage,
} from "@/features/explore/post";
import { api, errorMessage, type ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { fa } from "@/lib/format";
import { formatJalaliDateTime } from "@/lib/jalali";
import { useApi, useApiWithMeta } from "@/lib/query";
import { cleanBodyHtml, isHtmlBody, plainTextToHtml } from "@/lib/rich-text";
import type { PostCardSize, PostCategory, PostItem, PostType } from "@/types";

interface BusinessOption {
  id: string;
  name: string;
  slug: string;
}

interface PostForm extends PostSeoForm {
  type: PostType;
  card_size: PostCardSize;
  title: string;
  summary: string;
  body: string;
  tags: string;
  media_url: string;
  cover_url: string;
  promo_label: string;
  business_id: string;
  category_id: string;
  is_published: boolean;
}

const CARD_SIZE_CELLS: Record<PostCardSize, number[]> = {
  "1x1": [0],
  "1x2": [0, 1],
  "2x1": [0, 2],
  "2x2": [0, 1, 2, 3],
};

const EMPTY: PostForm = {
  ...EMPTY_POST_SEO,
  type: "news",
  card_size: "1x1",
  title: "",
  summary: "",
  body: "",
  tags: "",
  media_url: "",
  cover_url: "",
  promo_label: "",
  business_id: "",
  category_id: "",
  is_published: true,
};

export default function AdminPostsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();

  const qParam = params.get("q") ?? "";
  const statusParam = params.get("status") ?? "";
  const dateFrom = params.get("date_from") ?? "";
  const dateTo = params.get("date_to") ?? "";
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
  const [search, setSearch] = useState(qParam);

  useEffect(() => setSearch(qParam), [qParam]);

  const query = new URLSearchParams({ page: String(page), per_page: "20" });
  if (qParam) query.set("q", qParam);
  if (statusParam) query.set("status", statusParam);
  if (dateFrom) query.set("date_from", dateFrom);
  if (dateTo) query.set("date_to", dateTo);

  const { data, isLoading, error } = useApiWithMeta<{ items: PostItem[] }, PageMeta>(
    ["admin", "posts", qParam, statusParam, dateFrom, dateTo, page],
    `/admin/posts?${query.toString()}`,
  );
  const posts = data?.data.items ?? [];
  const meta = data?.meta;
  const categoriesQuery = useApi<{ items: PostCategory[] }>(
    ["admin", "post-categories"],
    "/admin/posts/categories",
  );

  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  }
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [tab, setTab] = useState<"posts" | "categories" | "crawler">("posts");
  const [editing, setEditing] = useState<PostItem | null>(null);
  const [form, setForm] = useState<PostForm>(EMPTY);
  const [bizQuery, setBizQuery] = useState("");
  const [bizOpen, setBizOpen] = useState(false);
  const [bizDebounced, setBizDebounced] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setBizDebounced(bizQuery.trim()), 250);
    return () => clearTimeout(t);
  }, [bizQuery]);

  const bizSearch = useApi<{ items: BusinessOption[] }>(
    ["admin", "businesses", "pick", bizDebounced],
    `/admin/businesses?status=approved&per_page=20${bizDebounced ? `&q=${encodeURIComponent(bizDebounced)}` : ""}`,
    { enabled: mode !== null && form.type === "promo" },
  );

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["admin", "posts"] });
    void queryClient.invalidateQueries({ queryKey: ["posts", "feed"] });
    void queryClient.invalidateQueries({ queryKey: ["post"] });
  }

  const upload = useMutation({
    mutationFn: ({ file, field }: { file: File; field: "media_url" | "cover_url" }) => {
      const body = new FormData();
      body.append("file", file);
      return api<{ url: string; type: "image" | "video" }>("/admin/posts/upload", {
        method: "POST",
        body,
      }).then((result) => ({ ...result, field }));
    },
    onSuccess: (result) => {
      setForm((current) => ({
        ...current,
        [result.field]: result.url,
        type:
          result.field === "media_url" && result.type === "video" ? "video" : current.type,
      }));
      toast("فایل بارگذاری شد.");
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        type: form.type,
        card_size: form.card_size,
        title: form.title,
        summary: form.summary,
        body: cleanBodyHtml(form.body),
        tags: form.tags,
        media_url: form.media_url || null,
        cover_url: form.cover_url || null,
        promo_label: form.type === "promo" ? form.promo_label : null,
        business_id: form.type === "promo" ? form.business_id : null,
        category_id: form.category_id ? Number(form.category_id) : null,
        is_published: form.is_published,
        seo_title: form.seo_title,
        seo_description: form.seo_description,
        focus_keywords: form.focus_keywords,
        canonical_url: form.canonical_url,
        robots_index: form.robots_index,
        robots_follow: form.robots_follow,
        og_title: form.og_title,
        og_description: form.og_description,
        og_image_url: form.og_image_url,
        schema_type: form.schema_type,
      };
      return mode === "create"
        ? api("/admin/posts", { method: "POST", body: JSON.stringify(payload) })
        : api(`/admin/posts/${editing?.id}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          });
    },
    onSuccess: () => {
      toast(mode === "create" ? "پست ساخته شد." : "پست ذخیره شد.");
      setMode(null);
      setEditing(null);
      invalidate();
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/posts/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast("پست حذف شد.");
      invalidate();
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const pin = useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) =>
      api(`/admin/posts/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ pinned }),
      }),
    onSuccess: (_data, variables) => {
      toast(variables.pinned ? "پست در ابتدای اکسپلور سنجاق شد." : "سنجاق برداشته شد.");
      invalidate();
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (form.type === "promo" && !form.business_id) {
      toast("یک کسب‌وکار را از فهرست انتخاب کنید.");
      return;
    }
    save.mutate();
  }

  function pickFile(field: "media_url" | "cover_url") {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = field === "cover_url" ? "image/*" : "image/*,video/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) upload.mutate({ file, field });
    };
    input.click();
  }

  const columns: DataColumn<PostItem>[] = [
    {
      key: "title",
      header: "پست",
      cell: (row) => (
        <div className="flex items-center gap-2">
          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-100">
            {postCoverImage(row) && (
              <img
                src={postCoverImage(row) as string}
                alt=""
                className="h-full w-full object-cover"
              />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate font-bold text-slate-900">
              {row.pinned_at && (
                <TablerIcon name="pin" className="me-1 inline h-3.5 w-3.5 align-[-2px] text-slate-400" />
              )}
              {row.title}
            </p>
            <Link
              to={`/explore/${row.slug}`}
              target="_blank"
              className="mt-0.5 block truncate text-[11px] text-brand-600 hover:underline"
            >
              /explore/{row.slug}
            </Link>
          </div>
        </div>
      ),
    },
    {
      key: "type",
      header: "نوع",
      cell: (row) => (
        <span className="text-xs text-slate-600">{POST_TYPE_LABEL[row.type]}</span>
      ),
    },
    {
      key: "category",
      header: "دسته‌بندی",
      cell: (row) => (
        <span className="text-xs text-slate-600">{row.category?.name ?? "—"}</span>
      ),
    },
    {
      key: "status",
      header: "وضعیت",
      cell: (row) => (
        <span
          className={
            row.is_published
              ? "rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700"
              : "rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500"
          }
        >
          {row.is_published ? "منتشر شده" : "پیش‌نویس"}
        </span>
      ),
    },
    {
      key: "stats",
      header: "بازدید / پسند",
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {fa(row.view_count)} / {fa(row.like_count)}
        </span>
      ),
    },
    {
      key: "date",
      header: "تاریخ انتشار",
      cell: (row) => (
        <span className="text-xs text-slate-500">
          {formatJalaliDateTime(row.published_at ?? row.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "عملیات",
      className: "text-left",
      cell: (row) => (
        <div className="flex justify-end gap-1">
          <Button
            size="sm"
            variant="outline"
            loading={pin.isPending && pin.variables?.id === row.id}
            onClick={() => pin.mutate({ id: row.id, pinned: !row.pinned_at })}
          >
            {row.pinned_at ? "برداشتن سنجاق" : "سنجاق"}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditing(row);
              setForm({
                type: row.type,
                card_size: row.card_size,
                title: row.title,
                summary: row.summary ?? "",
                body: row.body
                  ? isHtmlBody(row.body)
                    ? row.body
                    : plainTextToHtml(row.body)
                  : "",
                tags: row.tags.join("، "),
                media_url: row.media_url ?? "",
                cover_url: row.cover_url ?? "",
                promo_label: row.promo_label ?? "",
                business_id: row.business?.id ?? "",
                category_id: row.category ? String(row.category.id) : "",
                is_published: row.is_published,
                seo_title: row.seo_title ?? "",
                seo_description: row.seo_description ?? "",
                focus_keywords: row.focus_keywords.join("، "),
                canonical_url: row.canonical_url ?? "",
                robots_index: row.robots_index,
                robots_follow: row.robots_follow,
                og_title: row.og_title ?? "",
                og_description: row.og_description ?? "",
                og_image_url: row.og_image_url ?? "",
                schema_type: row.schema_type ?? "auto",
              });
              setBizQuery(row.business?.name ?? "");
              setBizDebounced(row.business?.name ?? "");
              setBizOpen(false);
              setMode("edit");
            }}
          >
            ویرایش
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              if (!window.confirm(`پست «${row.title}» حذف شود؟`)) return;
              remove.mutate(row.id);
            }}
          >
            حذف
          </Button>
        </div>
      ),
    },
  ];

  const mediaRequired = form.type === "image" || form.type === "video";
  const bizItems = bizSearch.data?.items ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black text-slate-900">اکسپلور و اخبار</h1>
          <p className="mt-1 text-xs text-slate-500">
            خبر، عکس، ویدئو و پیشنهاد ویژه کسب‌وکارها برای صفحه اکسپلور
          </p>
        </div>
        {tab === "posts" && (
          <Button
            onClick={() => {
              setForm(EMPTY);
              setEditing(null);
              setBizQuery("");
              setBizDebounced("");
              setBizOpen(false);
              setMode("create");
            }}
          >
            افزودن پست
          </Button>
        )}
      </div>

      <div role="tablist" className="flex w-fit gap-1 rounded-xl bg-slate-100 p-1">
        {(
          [
            ["posts", "پست‌ها"],
            ["categories", "دسته‌بندی‌ها"],
            ["crawler", "کراولر خبر"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={
              tab === key
                ? "rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-slate-900 shadow-sm"
                : "rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:text-slate-800"
            }
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "crawler" ? (
        <NewsCrawlerPanel />
      ) : tab === "categories" ? (
        <PostCategoriesPanel />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={posts}
            rowKey={(row) => row.id}
            loading={isLoading}
            error={error ? errorMessage(error) : null}
            empty="پستی با این فیلترها پیدا نشد."
            minWidthClassName="min-w-[1080px]"
            meta={meta ? { page: meta.page, pages: meta.pages, total: meta.total } : undefined}
            onPageChange={(next) => updateParams({ page: String(next) })}
            toolbar={
              <div className="flex flex-wrap items-center gap-3">
                <form
                  className="flex min-w-64 flex-1 items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    updateParams({ q: search.trim() || null, page: null });
                  }}
                >
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="جستجوی عنوان پست…"
                    aria-label="جستجوی عنوان پست"
                  />
                  <Button size="sm" type="submit" variant="outline">
                    جستجو
                  </Button>
                </form>
                <select
                  value={statusParam}
                  onChange={(event) =>
                    updateParams({ status: event.target.value || null, page: null })
                  }
                  aria-label="فیلتر وضعیت انتشار"
                  className="h-11 w-40 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20"
                >
                  <option value="">همه وضعیت‌ها</option>
                  <option value="published">منتشر شده</option>
                  <option value="draft">پیش‌نویس</option>
                </select>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(event) =>
                    updateParams({ date_from: event.target.value || null, page: null })
                  }
                  aria-label="از تاریخ"
                  title="از تاریخ"
                  className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20"
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(event) =>
                    updateParams({ date_to: event.target.value || null, page: null })
                  }
                  aria-label="تا تاریخ"
                  title="تا تاریخ"
                  className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20"
                />
              </div>
            }
          />

          {mode && (
        <AdminModal
          title={mode === "create" ? "افزودن پست" : "ویرایش پست"}
          onClose={() => setMode(null)}
        >
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-slate-500">
              نوع پست
              <select
                value={form.type}
                onChange={(event) =>
                  setForm({ ...form, type: event.target.value as PostType })
                }
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                {(["news", "image", "video", "promo"] as PostType[]).map((type) => (
                  <option key={type} value={type}>
                    {POST_TYPE_LABEL[type]}
                  </option>
                ))}
              </select>
            </label>
            <div className="space-y-1 text-xs text-slate-500">
              اندازه کارت در اکسپلور
              <div
                role="radiogroup"
                aria-label="اندازه کارت در اکسپلور"
                className="flex items-center gap-3 py-1"
              >
                {POST_CARD_SIZES.map((size) => {
                  const active = form.card_size === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={POST_CARD_SIZE_LABEL[size]}
                      title={POST_CARD_SIZE_LABEL[size]}
                      onClick={() => setForm({ ...form, card_size: size })}
                      className={cn(
                        "shrink-0 rounded-md p-0 transition-colors",
                        active
                          ? "text-brand-600"
                          : "text-slate-400 hover:text-slate-500",
                      )}
                    >
                      <span
                        aria-hidden
                        className="grid h-7 w-7 grid-cols-2 grid-rows-2 gap-0.5"
                      >
                        {[0, 1, 2, 3].map((cell) => (
                          <span
                            key={cell}
                            className={cn(
                              "rounded-[2px]",
                              CARD_SIZE_CELLS[size].includes(cell)
                                ? "bg-current"
                                : "border border-dashed border-slate-300",
                            )}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
              <span className="block text-[10px] text-slate-400">
                {POST_CARD_SIZE_HINT[form.card_size]}
              </span>
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(event) =>
                  setForm({ ...form, is_published: event.target.checked })
                }
              />
              منتشر شود
            </label>

            <label className="space-y-1 text-xs text-slate-500 sm:col-span-2">
              عنوان
              <Input
                required={form.type !== "promo"}
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder={form.type === "promo" ? "خالی بماند، نام کسب‌وکار می‌آید" : ""}
              />
            </label>

            <label className="space-y-1 text-xs text-slate-500 sm:col-span-2">
              چکیده خبر (اختیاری)
              <textarea
                value={form.summary}
                rows={2}
                maxLength={500}
                onChange={(event) => setForm({ ...form, summary: event.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm leading-6 outline-hidden focus:border-brand-400"
                placeholder="خلاصه کوتاه خبر که زیر عنوان در صفحه پست نمایش داده می‌شود."
              />
            </label>

            <div className="space-y-1 text-xs text-slate-500 sm:col-span-2">
              متن
              <RichTextEditor
                value={form.body}
                onChange={(body) => setForm({ ...form, body })}
                placeholder="متن پست…"
              />
            </div>

            <label className="space-y-1 text-xs text-slate-500 sm:col-span-2">
              دسته‌بندی
              <select
                value={form.category_id}
                onChange={(event) =>
                  setForm({ ...form, category_id: event.target.value })
                }
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                <option value="">بدون دسته‌بندی</option>
                {(categoriesQuery.data?.items ?? []).map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs text-slate-500 sm:col-span-2">
              هشتگ‌ها
              <Input
                value={form.tags}
                onChange={(event) => setForm({ ...form, tags: event.target.value })}
                placeholder="مثلاً: بازار، نوروز، گردشگری"
              />
              <span className="block text-[10px] text-slate-400">
                با ویرگول جدا کنید؛ برای پیشنهاد پست‌های مشابه استفاده می‌شود.
              </span>
            </label>

            {form.type === "promo" && (
              <>
                <label className="space-y-1 text-xs text-slate-500 sm:col-span-2">
                  برچسب پیشنهاد
                  <Input
                    value={form.promo_label}
                    onChange={(event) =>
                      setForm({ ...form, promo_label: event.target.value })
                    }
                    placeholder="مثلاً: ۳۰ درصد تخفیف (خالی = تبلیغ)"
                  />
                  <span className="block text-[10px] text-slate-400">
                    متن کوتاهی که روی کارت پست نمایش داده می‌شود.
                  </span>
                </label>

                <label className="space-y-1 text-xs text-slate-500 sm:col-span-2">
                  کسب‌وکار
                  <div
                    onBlur={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setBizOpen(false);
                    }}
                  >
                    <Input
                      value={bizQuery}
                      onFocus={() => setBizOpen(true)}
                      onChange={(event) => {
                        setBizQuery(event.target.value);
                        setForm({ ...form, business_id: "" });
                        setBizOpen(true);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Escape" && bizOpen) {
                          event.stopPropagation();
                          setBizOpen(false);
                        }
                      }}
                      placeholder="جست‌وجوی نام کسب‌وکار…"
                      autoComplete="off"
                    />
                    {bizOpen && (
                      <div className="mt-1 max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                        {bizItems.map((business) => (
                          <button
                            key={business.id}
                            type="button"
                            onMouseDown={(event) => {
                              event.preventDefault();
                              setForm((current) => ({ ...current, business_id: business.id }));
                              setBizQuery(business.name);
                              setBizOpen(false);
                            }}
                            className={`block w-full px-3 py-2 text-right text-sm hover:bg-slate-50 ${
                              form.business_id === business.id
                                ? "bg-brand-50 font-semibold text-brand-700"
                                : "text-slate-700"
                            }`}
                          >
                            {business.name}
                          </button>
                        ))}
                        {bizSearch.isLoading && (
                          <div className="px-3 py-2 text-sm text-slate-400">در حال جست‌وجو…</div>
                        )}
                        {!bizSearch.isLoading && bizItems.length === 0 && (
                          <div className="px-3 py-2 text-sm text-slate-400">موردی پیدا نشد.</div>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="block text-[10px] text-slate-400">
                    اگر عکس یا عنوان پست خالی باشد، اطلاعات کسب‌وکار نمایش داده می‌شود.
                  </span>
                </label>
              </>
            )}

            <div className="space-y-1 text-xs text-slate-500">
              {form.type === "video" ? "ویدئو" : "تصویر"}
              <div className="flex gap-1.5">
                <Input
                  dir="ltr"
                  required={mediaRequired}
                  value={form.media_url}
                  onChange={(event) => setForm({ ...form, media_url: event.target.value })}
                  placeholder="https://…"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={upload.isPending}
                  onClick={() => pickFile("media_url")}
                >
                  بارگذاری
                </Button>
              </div>
            </div>

            <div className="space-y-1 text-xs text-slate-500">
              تصویر کاور (اختیاری)
              <div className="flex gap-1.5">
                <Input
                  dir="ltr"
                  value={form.cover_url}
                  onChange={(event) => setForm({ ...form, cover_url: event.target.value })}
                  placeholder="https://…"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={upload.isPending}
                  onClick={() => pickFile("cover_url")}
                >
                  بارگذاری
                </Button>
              </div>
            </div>

            {(form.media_url || form.cover_url) && (
              <div className="sm:col-span-2">
                {form.type === "video" && form.media_url ? (
                  <video
                    src={form.media_url}
                    poster={form.cover_url || undefined}
                    controls
                    className="max-h-56 w-full rounded-xl bg-black"
                  />
                ) : (
                  <img
                    src={form.cover_url || form.media_url}
                    alt=""
                    className="max-h-56 w-full rounded-xl object-cover"
                  />
                )}
              </div>
            )}

            <PostSeoPanel
              values={form}
              onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
              title={form.title}
              slug={editing?.slug ?? ""}
              summary={form.summary}
              body={form.body}
              coverImage={
                (form.type === "video"
                  ? form.cover_url
                  : form.media_url || form.cover_url) || null
              }
            />

            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" loading={save.isPending}>
                ذخیره
              </Button>
              <Button type="button" variant="ghost" onClick={() => setMode(null)}>
                انصراف
              </Button>
            </div>
          </form>
        </AdminModal>
          )}
        </>
      )}
    </div>
  );
}
