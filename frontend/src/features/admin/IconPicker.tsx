import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { TablerIcon } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { SvgIcon } from "@/components/ui/svg-icon";
import { useToast } from "@/components/ui/toast";
import { AdminModal } from "@/features/admin/AdminModal";
import { api, errorMessage, type ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useApi } from "@/lib/query";

/** Tabler's own glyph defaults, so a bare path still renders as a line icon. */
const TABLER_WRAPPER =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"' +
  ' stroke-linecap="round" stroke-linejoin="round">';

/** Enough results to browse without mounting five thousand nodes. */
const MAX_RESULTS = 120;

type Catalog = Record<string, string>;

interface CustomIcon {
  id: number;
  name: string;
  svg: string;
}

function tablerSvg(body: string): string {
  return `${TABLER_WRAPPER}${body}</svg>`;
}

interface IconPickerProps {
  value: string;
  onChange: (svg: string) => void;
  label?: string;
}

/** Form field: preview of the current icon plus the library modal. */
export function IconPicker({ value, onChange, label = "آیکن" }: IconPickerProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-1 text-xs text-slate-500">
      {label}
      <div className="flex items-center gap-2">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700">
          <SvgIcon icon={value} className="h-6 w-6" fallbackIcon="question-mark" />
        </span>
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          انتخاب آیکن
        </Button>
      </div>
      {open && (
        <IconLibraryModal
          value={value}
          onPick={(svg) => {
            onChange(svg);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function IconLibraryModal({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (svg: string) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: custom } = useApi<{ items: CustomIcon[] }>(["admin", "icons"], "/admin/icons");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [markup, setMarkup] = useState("");

  useEffect(() => {
    let alive = true;
    void import("@/features/admin/tabler-icons.json").then((module) => {
      if (alive) setCatalog(module.default as Catalog);
    });
    return () => {
      alive = false;
    };
  }, []);

  const results = useMemo(() => {
    if (!catalog) return [];
    const query = search.trim().toLowerCase();
    const names = Object.keys(catalog);
    return (query ? names.filter((item) => item.includes(query)) : names).slice(0, MAX_RESULTS);
  }, [catalog, search]);

  const createIcon = useMutation({
    mutationFn: () =>
      api<CustomIcon>("/admin/icons", {
        method: "POST",
        body: JSON.stringify({ name, svg: markup }),
      }),
    onSuccess: (icon) => {
      toast("آیکن سفارشی ذخیره شد.");
      setAdding(false);
      setName("");
      setMarkup("");
      void queryClient.invalidateQueries({ queryKey: ["admin", "icons"] });
      onPick(icon.svg);
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const deleteIcon = useMutation({
    mutationFn: (id: number) => api(`/admin/icons/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast("آیکن سفارشی حذف شد.");
      void queryClient.invalidateQueries({ queryKey: ["admin", "icons"] });
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const customIcons = custom?.items ?? [];

  return (
    <AdminModal title="انتخاب آیکن" onClose={onClose}>
      <div
        className="space-y-4"
        onKeyDown={(event) => {
          // The picker sits inside the category form; Enter here must not submit it.
          if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
            event.preventDefault();
          }
        }}
      >
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-700">آیکن‌های سفارشی</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setAdding((current) => !current)}
            >
              {adding ? "بستن" : "افزودن آیکن"}
            </Button>
          </div>

          {customIcons.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {customIcons.map((icon) => (
                <div key={icon.id} className="relative">
                  <button
                    type="button"
                    title={icon.name}
                    onClick={() => onPick(icon.svg)}
                    className={cn(
                      "flex h-11 w-11 items-center justify-center rounded-xl border bg-white text-slate-700 transition-colors hover:border-brand-300 hover:bg-brand-50/40",
                      value === icon.svg ? "border-brand-500" : "border-slate-200",
                    )}
                  >
                    <SvgIcon icon={icon.svg} className="h-6 w-6" />
                  </button>
                  <button
                    type="button"
                    aria-label={`حذف ${icon.name}`}
                    title="حذف"
                    disabled={deleteIcon.isPending}
                    onClick={() => deleteIcon.mutate(icon.id)}
                    className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-[10px] text-slate-500 hover:border-rose-300 hover:text-rose-600"
                  >
                    <TablerIcon name="x" className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            !adding && <p className="text-[11px] text-slate-400">آیکن سفارشی ثبت نشده است.</p>
          )}

          {adding && (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
              <Input
                required
                placeholder="نام آیکن"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <textarea
                required
                dir="ltr"
                placeholder='<svg viewBox="0 0 24 24">…</svg>'
                className="min-h-28 w-full rounded-xl border border-slate-200 p-3 font-mono text-[11px] text-slate-700 outline-none focus:border-brand-400"
                value={markup}
                onChange={(event) => setMarkup(event.target.value)}
              />
              <Button
                type="button"
                size="sm"
                loading={createIcon.isPending}
                onClick={() => createIcon.mutate()}
              >
                ذخیره آیکن
              </Button>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <p className="text-xs font-bold text-slate-700">کتابخانه آیکن‌ها</p>
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="جستجوی نام انگلیسی آیکن…"
            aria-label="جستجوی آیکن"
          />
          {!catalog ? (
            <p className="py-6 text-center text-[11px] text-slate-400">در حال بارگذاری…</p>
          ) : results.length === 0 ? (
            <p className="py-6 text-center text-[11px] text-slate-400">آیکنی پیدا نشد.</p>
          ) : (
            <div className="grid max-h-[45dvh] grid-cols-6 gap-2 overflow-y-auto sm:grid-cols-10">
              {results.map((item) => {
                const svg = tablerSvg(catalog[item]);
                return (
                  <button
                    key={item}
                    type="button"
                    title={item}
                    onClick={() => onPick(svg)}
                    className={cn(
                      "flex h-11 w-full items-center justify-center rounded-xl border bg-white text-slate-700 transition-colors hover:border-brand-300 hover:bg-brand-50/40",
                      value === svg ? "border-brand-500" : "border-slate-200",
                    )}
                  >
                    <SvgIcon icon={svg} className="h-6 w-6" />
                  </button>
                );
              })}
            </div>
          )}
          <p className="text-[11px] text-slate-400">
            {catalog ? `${Object.keys(catalog).length.toLocaleString("fa-IR")} آیکن Tabler` : ""}
            {catalog && results.length === MAX_RESULTS ? " — برای دیدن بقیه جستجو کنید." : ""}
          </p>
        </section>
      </div>
    </AdminModal>
  );
}
