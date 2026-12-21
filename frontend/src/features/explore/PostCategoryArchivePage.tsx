import { Link, useParams } from "react-router-dom";

import { Spinner } from "@/components/ui/button";
import { TablerIcon } from "@/components/ui/icons";
import { errorMessage } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useSeo } from "@/lib/seo";
import type { PostCategory, PostItem } from "@/types";
import { PostTile } from "./ExplorePage";

export function PostCategoryArchivePage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const category = useApi<PostCategory>(
    ["post-categories", slug],
    `/posts/categories/${slug}`,
    { enabled: Boolean(slug) },
  );
  const feed = useApi<{ items: PostItem[] }>(
    ["posts", "category", slug],
    `/posts?category=${encodeURIComponent(slug)}&limit=60`,
    { enabled: Boolean(slug) },
  );

  useSeo({
    title: category.data
      ? `${category.data.name} | اکسپلور نومکس`
      : "آرشیو دسته‌بندی | اکسپلور نومکس",
    description:
      category.data?.description ||
      "آرشیو پست‌های اکسپلور بهبهان بر اساس دسته‌بندی.",
    path: `/explore/category/${slug}`,
    image: category.data?.image_url ?? null,
  });

  if (category.isLoading) {
    return (
      <div className="flex min-h-[50dvh] items-center justify-center text-brand-600">
        <Spinner />
      </div>
    );
  }

  if (category.error || !category.data) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 text-center">
        <TablerIcon name="folder" className="mx-auto h-10 w-10 text-slate-300" />
        <h1 className="mt-3 text-lg font-black text-slate-900">دسته پیدا نشد</h1>
        <p className="mt-2 text-sm text-slate-500">
          {category.error ? errorMessage(category.error) : "این دسته وجود ندارد."}
        </p>
        <Link to="/explore" className="mt-5 inline-block text-sm font-bold text-brand-700">
          بازگشت به اکسپلور
        </Link>
      </main>
    );
  }

  const data = category.data;
  const posts = feed.data?.items ?? [];

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:pt-6">
      <section className="relative mb-4 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-slate-900 to-slate-800 p-5 text-white sm:p-6">
        {data.image_url && (
          <img
            src={data.image_url}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        {data.image_url && (
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/20" />
        )}
        <div className="relative">
          <p className="text-[10px] font-bold text-white/70 sm:text-xs">آرشیو دسته‌بندی</p>
          <h1 className="mt-1 text-xl font-black sm:text-2xl">{data.name}</h1>
          {data.description && (
            <p className="mt-2 max-w-2xl text-xs leading-6 text-white/85 sm:text-sm">
              {data.description}
            </p>
          )}
        </div>
      </section>

      <div className="mb-3 flex items-center justify-end">
        <span className="text-[11px] text-slate-400">{posts.length} پست</span>
      </div>

      {feed.isLoading ? (
        <div className="flex justify-center py-12 text-brand-600">
          <Spinner />
        </div>
      ) : feed.error ? (
        <p className="rounded-2xl border border-dashed border-rose-200 bg-rose-50 p-6 text-center text-xs text-rose-600">
          {errorMessage(feed.error)}
        </p>
      ) : posts.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          هنوز پستی در این دسته منتشر نشده است.
        </p>
      ) : (
        <div className="grid auto-rows-[10rem] grid-flow-row-dense grid-cols-2 gap-3 sm:auto-rows-[12rem] sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
          {posts.map((post) => (
            <PostTile key={post.id} post={post} />
          ))}
        </div>
      )}
    </main>
  );
}
