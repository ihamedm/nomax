import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { AdminModal } from "@/features/admin/AdminModal";
import { DataTable, type DataColumn } from "@/features/admin/data-table";
import { api, errorMessage, type ApiError } from "@/lib/api";
import { useApi } from "@/lib/query";
import type { PostCategory } from "@/types";

interface CategoryForm {
  name: string;
  slug: string;
  description: string;
  image_url: string;
}

const EMPTY: CategoryForm = {
  name: "",
  slug: "",
  description: "",
  image_url: "",
};

export function PostCategoriesPanel() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useApi<{ items: PostCategory[] }>(
    ["admin", "post-categories"],
    "/admin/posts/categories",
  );
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [editing, setEditing] = useState<PostCategory | null>(null);
  const [form, setForm] = useState<CategoryForm>(EMPTY);

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["admin", "post-categories"] });
    void queryClient.invalidateQueries({ queryKey: ["post-categories"] });
    void queryClient.invalidateQueries({ queryKey: ["posts", "feed"] });
    void queryClient.invalidateQueries({ queryKey: ["post"] });
  }

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name,
        slug: form.slug,
        description: form.description || null,
        image_url: form.image_url || null,
      };
      return mode === "create"
        ? api("/admin/posts/categories", {
            method: "POST",
            body: JSON.stringify(payload),
          })
        : api(`/admin/posts/categories/${editing?.id}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          });
    },
    onSuccess: () => {
      toast(mode === "create" ? "دسته ساخته شد." : "دسته ذخیره شد.");
      setMode(null);
      setEditing(null);
      invalidate();
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append("file", file);
      return api<{ url: string }>("/admin/posts/upload", {
        method: "POST",
        body,
      });
    },
    onSuccess: (result) => {
      setForm((current) => ({ ...current, image_url: result.url }));
      toast("تصویر بارگذاری شد.");
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: (id: number) =>
      api(`/admin/posts/categories/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast("دسته حذف شد.");
      invalidate();
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  function pickImage() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) upload.mutate(file);
    };
    input.click();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  const columns: DataColumn<PostCategory>[] = [
    {
      key: "name",
      header: "دسته‌بندی",
      cell: (row) => (
        <div className="flex items-center gap-2">
          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-100">
            {row.image_url && (
              <img
                src={row.image_url}
                alt=""
                className="h-full w-full object-cover"
              />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate font-bold text-slate-900">{row.name}</p>
            <p className="mt-0.5 truncate text-[11px] text-slate-400" dir="ltr">
              /explore/category/{row.slug}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "description",
      header: "توضیح",
      cell: (row) => (
        <span className="line-clamp-2 text-xs text-slate-600">
          {row.description || "—"}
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
            onClick={() => {
              setEditing(row);
              setForm({
                name: row.name,
                slug: row.slug,
                description: row.description ?? "",
                image_url: row.image_url ?? "",
              });
              setMode("edit");
            }}
          >
            ویرایش
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              if (!window.confirm(`دسته «${row.name}» حذف شود؟`)) return;
              remove.mutate(row.id);
            }}
          >
            حذف
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          دسته‌بندی‌ها در فیلتر اکسپلور و صفحه آرشیو پست‌ها نمایش داده می‌شوند.
        </p>
        <Button
          onClick={() => {
            setForm(EMPTY);
            setEditing(null);
            setMode("create");
          }}
        >
          افزودن دسته
        </Button>
      </div>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        rowKey={(row) => row.id}
        loading={isLoading}
        error={error ? errorMessage(error) : null}
        empty="دسته‌ای ثبت نشده است."
        minWidthClassName="min-w-[720px]"
      />

      {mode && (
        <AdminModal
          title={mode === "create" ? "افزودن دسته" : "ویرایش دسته"}
          onClose={() => setMode(null)}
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
                placeholder="events"
                value={form.slug}
                onChange={(event) =>
                  setForm({ ...form, slug: event.target.value.toLowerCase() })
                }
              />
            </label>
            <label className="space-y-1 text-xs text-slate-500 sm:col-span-2">
              توضیح (اختیاری)
              <textarea
                value={form.description}
                rows={2}
                maxLength={1000}
                onChange={(event) =>
                  setForm({ ...form, description: event.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm leading-6 outline-hidden focus:border-brand-400"
                placeholder="توضیح کوتاه که در صفحه آرشیو دسته نمایش داده می‌شود."
              />
            </label>
            <div className="space-y-1 text-xs text-slate-500 sm:col-span-2">
              تصویر کاور (اختیاری)
              <div className="flex gap-1.5">
                <Input
                  dir="ltr"
                  value={form.image_url}
                  onChange={(event) =>
                    setForm({ ...form, image_url: event.target.value })
                  }
                  placeholder="https://…"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={upload.isPending}
                  onClick={pickImage}
                >
                  بارگذاری
                </Button>
              </div>
            </div>
            {form.image_url && (
              <img
                src={form.image_url}
                alt=""
                className="max-h-48 w-full rounded-xl object-cover sm:col-span-2"
              />
            )}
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
    </div>
  );
}
