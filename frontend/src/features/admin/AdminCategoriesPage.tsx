import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { tablerIconSvg } from "@/components/ui/icons";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { SvgIcon } from "@/components/ui/svg-icon";
import { api, errorMessage, type ApiError } from "@/lib/api";
import { useApi } from "@/lib/query";
import { AdminModal } from "@/features/admin/AdminModal";
import { IconPicker } from "@/features/admin/IconPicker";
import { LayaDiagnosticsModal } from "@/features/admin/LayaDiagnosticsModal";
import { DataTable, type DataColumn } from "@/features/admin/data-table";

interface SubcategoryRow {
  id: number;
  category_id: number;
  name: string;
  slug: string;
  icon: string;
  sort_order: number;
  standard_tags: string[];
  visible_tags: string[] | null;
}

interface CategoryRow {
  id: number;
  name: string;
  slug: string;
  icon: string;
  sort_order: number;
  is_active: boolean;
  subcategories: SubcategoryRow[];
}

const EMPTY_CATEGORY = {
  name: "",
  slug: "",
  icon: tablerIconSvg("question-mark"),
  sort_order: 0,
  is_active: true,
};

export default function AdminCategoriesPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useApi<{ items: CategoryRow[] }>(
    ["admin", "categories"],
    "/admin/categories",
  );
  const [search, setSearch] = useState("");
  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [form, setForm] = useState(EMPTY_CATEGORY);
  const [deleting, setDeleting] = useState<CategoryRow | null>(null);
  const [layaOpen, setLayaOpen] = useState(false);

  const items = data?.items ?? [];
  const filtered = items.filter(
    (item) =>
      !search.trim() ||
      item.name.includes(search.trim()) ||
      item.slug.includes(search.trim()),
  );

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["admin", "categories"] });
    void queryClient.invalidateQueries({ queryKey: ["categories"] });
  }

  const saveCategory = useMutation({
    mutationFn: () =>
      formMode === "create"
        ? api("/admin/categories", { method: "POST", body: JSON.stringify(form) })
        : api(`/admin/categories/${editing?.id}`, {
            method: "PATCH",
            body: JSON.stringify(form),
          }),
    onSuccess: () => {
      toast(formMode === "create" ? "دسته ساخته شد." : "دسته ذخیره شد.");
      setFormMode(null);
      setEditing(null);
      invalidate();
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const deleteCategory = useMutation({
    mutationFn: (id: number) => api(`/admin/categories/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast("دسته حذف شد.");
      setDeleting(null);
      invalidate();
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  function openCreate() {
    setForm(EMPTY_CATEGORY);
    setEditing(null);
    setFormMode("create");
  }

  function openEdit(category: CategoryRow) {
    setForm({
      name: category.name,
      slug: category.slug,
      icon: category.icon,
      sort_order: category.sort_order,
      is_active: category.is_active,
    });
    setEditing(category);
    setFormMode("edit");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    saveCategory.mutate();
  }

  const columns: DataColumn<CategoryRow>[] = [
    {
      key: "name",
      header: "دسته‌بندی",
      cell: (row) => (
        <div>
          <p className="font-bold text-slate-900">
            <SvgIcon icon={row.icon} className="ml-1 h-4 w-4 align-middle" />
            {row.name}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400" dir="ltr">
            {row.slug}
          </p>
        </div>
      ),
    },
    {
      key: "subs",
      header: "زیردسته‌ها",
      cell: (row) => <span className="text-xs text-slate-600">{row.subcategories.length}</span>,
    },
    {
      key: "sort",
      header: "ترتیب",
      cell: (row) => <span className="text-xs text-slate-500">{row.sort_order}</span>,
    },
    {
      key: "active",
      header: "وضعیت",
      cell: (row) => (
        <span
          className={
            row.is_active
              ? "rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700"
              : "rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500"
          }
        >
          {row.is_active ? "فعال" : "غیرفعال"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "عملیات",
      className: "text-left",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          <Link
            to={`/admin/categories/${row.id}/subcategories`}
            className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 transition-colors hover:bg-slate-50"
          >
            زیردسته‌ها
          </Link>
          <Button size="sm" onClick={() => openEdit(row)}>
            ویرایش
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={deleteCategory.isPending}
            onClick={() => setDeleting(row)}
          >
            حذف
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black text-slate-900">دسته‌بندی‌ها</h1>
          <p className="mt-1 text-xs text-slate-500">مدیریت دسته‌ها و زیردسته‌های خدمات</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setLayaOpen(true)}>
            تست پیشنهاد دسته
          </Button>
          <Button onClick={openCreate}>افزودن دسته</Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(row) => row.id}
        loading={isLoading}
        error={error ? errorMessage(error) : null}
        empty="دسته‌ای پیدا نشد."
        minWidthClassName="min-w-[820px]"
        toolbar={
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="جستجوی دسته…"
            aria-label="جستجوی دسته"
          />
        }
      />

      {formMode && (
        <AdminModal
          title={formMode === "create" ? "افزودن دسته" : "ویرایش دسته"}
          onClose={() => setFormMode(null)}
        >
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-slate-500">
              نام
              <Input
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </label>
            <label className="space-y-1 text-xs text-slate-500">
              شناسه (slug)
              <Input
                required
                dir="ltr"
                className="text-left"
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                title="فقط حروف انگلیسی کوچک، عدد و خط تیره"
                placeholder="restaurant"
                value={form.slug}
                onChange={(event) => setForm({ ...form, slug: event.target.value.toLowerCase() })}
              />
            </label>
            <IconPicker
              value={form.icon}
              onChange={(icon) => setForm({ ...form, icon })}
            />
            <label className="space-y-1 text-xs text-slate-500">
              ترتیب
              <Input
                type="number"
                value={form.sort_order}
                onChange={(event) =>
                  setForm({ ...form, sort_order: Number(event.target.value) })
                }
              />
            </label>
            <label className="flex items-center gap-2 self-end text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(event) => setForm({ ...form, is_active: event.target.checked })}
              />
              فعال
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" loading={saveCategory.isPending}>
                ذخیره
              </Button>
              <Button type="button" variant="ghost" onClick={() => setFormMode(null)}>
                انصراف
              </Button>
            </div>
          </form>
        </AdminModal>
      )}

      <ConfirmSheet
        open={deleting !== null}
        title="حذف دسته"
        description={
          deleting
            ? `دسته «${deleting.name}» و زیردسته‌هایش حذف شوند؟`
            : ""
        }
        confirmLabel="حذف"
        tone="rose"
        loading={deleteCategory.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) deleteCategory.mutate(deleting.id);
        }}
      />

      {layaOpen && <LayaDiagnosticsModal onClose={() => setLayaOpen(false)} />}
    </div>
  );
}
