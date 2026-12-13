import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  GOLD_ITEMS,
  goldAmount,
  goldInputText,
  goldPrice,
  type GoldBoard,
} from "@/features/explore/gold";
import { AdminModal } from "@/features/admin/AdminModal";
import { DataTable, type DataColumn, type PageMeta } from "@/features/admin/data-table";
import { api, errorMessage, type ApiError } from "@/lib/api";
import { formatJalaliDateTime, formatRelative } from "@/lib/jalali";
import { useApi, useApiWithMeta } from "@/lib/query";
import { useAuth } from "@/stores/auth";

interface GoldRow {
  id: number;
  item: string;
  label: string;
  price: number;
  recorded_at: string;
}

export default function AdminGoldPricesPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const user = useAuth((state) => state.user);
  const canDelete = user?.role === "admin" || user?.role === "superadmin";
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);

  // Inputs start from the latest board prices; edits live in `draft` until saved.
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<GoldRow | null>(null);
  const [editPrice, setEditPrice] = useState("");
  const [deleting, setDeleting] = useState<GoldRow | null>(null);

  const prices = useApiWithMeta<{ items: GoldRow[] }, PageMeta>(
    ["admin", "gold-prices", page],
    `/admin/gold-prices?page=${page}&per_page=20`,
  );
  const board = useApi<GoldBoard>(["behbahan", "gold-prices"], "/gold-prices/behbahan", {
    staleTime: 60_000,
  });
  const latest = board.data?.items ?? [];

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["admin", "gold-prices"] });
    void queryClient.invalidateQueries({ queryKey: ["behbahan", "gold-prices"] });
  }

  const create = useMutation({
    mutationFn: (entries: Record<string, number>) =>
      api("/admin/gold-prices", {
        method: "POST",
        body: JSON.stringify({ prices: entries }),
      }),
    onSuccess: () => {
      toast("قیمت‌های امروز ثبت شد.");
      setDraft({});
      invalidate();
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const update = useMutation({
    mutationFn: () =>
      api(`/admin/gold-prices/${editing?.id}`, {
        method: "PATCH",
        body: JSON.stringify({ price: goldAmount(editPrice) }),
      }),
    onSuccess: () => {
      toast("قیمت ویرایش شد.");
      setEditing(null);
      invalidate();
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api(`/admin/gold-prices/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast("قیمت حذف شد.");
      setDeleting(null);
      invalidate();
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  function value(item: string): string {
    if (item in draft) return draft[item];
    return String(latest.find((entry) => entry.key === item)?.price ?? "");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const entries: Record<string, number> = {};
    for (const item of GOLD_ITEMS) {
      const raw = value(item.key).trim();
      if (!raw) continue;
      const price = goldAmount(raw);
      if (!price) {
        toast(`قیمت «${item.label}» معتبر نیست.`);
        return;
      }
      entries[item.key] = price;
    }
    if (!Object.keys(entries).length) {
      toast("حداقل قیمت یک شاخص را وارد کنید.");
      return;
    }
    create.mutate(entries);
  }

  function startEdit(row: GoldRow) {
    setEditing(row);
    setEditPrice(String(row.price));
  }

  const columns: DataColumn<GoldRow>[] = [
    {
      key: "item",
      header: "شاخص",
      cell: (row) => <span className="font-bold text-slate-900">{row.label}</span>,
    },
    {
      key: "price",
      header: "قیمت (تومان)",
      cell: (row) => (
        <span className="text-xs font-bold text-slate-700 tabular-nums">
          {goldPrice(row.price)}
        </span>
      ),
    },
    {
      key: "recorded_at",
      header: "زمان ثبت",
      cell: (row) => (
        <span className="text-xs text-slate-500">
          {formatJalaliDateTime(row.recorded_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "عملیات",
      className: "text-left",
      cell: (row) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="outline" onClick={() => startEdit(row)}>
            ویرایش
          </Button>
          {canDelete && (
            <Button size="sm" variant="danger" onClick={() => setDeleting(row)}>
              حذف
            </Button>
          )}
        </div>
      ),
    },
  ];

  const items = prices.data?.data.items ?? [];
  const meta = prices.data?.meta;
  const updated = board.data?.updated_at ? formatRelative(board.data.updated_at) : null;

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-lg font-black text-slate-900">قیمت طلای بهبهان</h1>
        <p className="mt-1 text-xs text-slate-500">
          قیمت‌های امروز همهٔ شاخص‌ها را یک‌جا ثبت کنید؛ همین قیمت‌ها در کارت صفحه
          اکسپلور نمایش داده می‌شود.
        </p>
      </div>

      <form
        onSubmit={submit}
        className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4"
      >
        <div className="flex items-center justify-between gap-2 pb-2">
          <p className="text-sm font-black text-slate-900">آخرین قیمت</p>
          {updated && <span className="text-[10px] text-slate-400">{updated}</span>}
        </div>

        <div className="divide-y divide-slate-100 border-y border-slate-100">
          {GOLD_ITEMS.map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between gap-3 py-2 text-xs text-slate-600"
            >
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              <input
                type="tel"
                dir="ltr"
                inputMode="numeric"
                autoComplete="off"
                aria-label={`${item.label} (تومان)`}
                value={goldInputText(value(item.key))}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, [item.key]: event.target.value }))
                }
                className="h-11 w-32 shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-left text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20 sm:w-44"
              />
            </label>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="submit" loading={create.isPending} className="flex-1 sm:flex-none">
            ثبت قیمت‌های امروز
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={!Object.keys(draft).length}
            onClick={() => setDraft({})}
          >
            بازگردانی به آخرین قیمت‌ها
          </Button>
        </div>
        <p className="mt-2 text-[10px] leading-5 text-slate-400">
          فیلدها با آخرین قیمت‌های ثبت‌شده پر شده‌اند؛ فقط مقادیر تغییرکرده را اصلاح
          کنید. همهٔ شاخص‌ها با یک زمان ثبت می‌شوند و اگر فیلدی خالی بماند ثبت نمی‌شود.
        </p>
      </form>

      <DataTable
        columns={columns}
        rows={items}
        rowKey={(row) => row.id}
        loading={prices.isLoading}
        error={prices.error ? errorMessage(prices.error) : null}
        empty="قیمتی ثبت نشده است."
        minWidthClassName="min-w-[640px]"
        meta={meta ? { page: meta.page, pages: meta.pages, total: meta.total } : undefined}
        onPageChange={(nextPage) => {
          const next = new URLSearchParams(params);
          next.set("page", String(nextPage));
          setParams(next);
        }}
      />

      {editing && (
        <AdminModal title="ویرایش قیمت طلا" onClose={() => setEditing(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const price = goldAmount(editPrice);
              if (!price) {
                toast("قیمت را به تومان و بزرگ‌تر از صفر وارد کنید.");
                return;
              }
              update.mutate();
            }}
            className="space-y-3"
          >
            <p className="text-sm text-slate-600">
              شاخص: <span className="font-bold text-slate-900">{editing.label}</span>
            </p>
            <label className="space-y-1 text-xs text-slate-500">
              قیمت (تومان)
              <Input
                required
                type="tel"
                dir="ltr"
                inputMode="numeric"
                autoComplete="off"
                value={goldInputText(editPrice)}
                onChange={(event) => setEditPrice(event.target.value)}
              />
            </label>
            <div className="flex gap-2">
              <Button type="submit" loading={update.isPending}>
                ذخیره
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
                انصراف
              </Button>
            </div>
          </form>
        </AdminModal>
      )}

      <ConfirmSheet
        open={deleting !== null}
        title="حذف قیمت"
        description={
          deleting
            ? `قیمت «${deleting.label}» با مبلغ ${goldPrice(deleting.price)} تومان حذف شود؟`
            : ""
        }
        confirmLabel="حذف"
        tone="rose"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id);
        }}
      />
    </div>
  );
}
