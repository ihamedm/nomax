import { useEffect, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Spinner } from "@/components/ui/button";
import { TablerIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { errorMessage } from "@/lib/api";
import { fa } from "@/lib/format";
import { formatRelative } from "@/lib/jalali";
import { useApi, useApiInfinite } from "@/lib/query";
import { useSeo } from "@/lib/seo";
import type { PostCategory, PostItem, PostType } from "@/types";
import { BehbahanWeatherTile } from "./BehbahanWeatherTile";
import { GoldPriceTile } from "./GoldPriceTile";
import {
  POST_CARD_SPAN,
  POST_TYPE_LABEL,
  postCoverImage,
  postPromoLabel,
} from "./post";

const PAGE_SIZE = 12;
const POST_TYPES: PostType[] = ["news", "image", "video", "promo"];

export function PostTile({ post }: { post: PostItem }) {
  const image = postCoverImage(post);
  // Tall cards (2 rows) get a larger headline; the rest stay compact.
  const tall = post.card_size.startsWith("2");
  return (
    <Link
      to={`/explore/${post.slug}`}
      className={cn(
        "group relative overflow-hidden rounded-2xl bg-slate-900 shadow-sm",
        POST_CARD_SPAN[post.card_size],
      )}
    >
      {image ? (
        <img
          src={image}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-brand-700 via-slate-900 to-slate-800" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/10" />

      <div className="absolute inset-x-3 top-3 space-y-1.5 sm:inset-x-4 sm:top-4">
        {post.pinned_at && (
          <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-amber-300 px-2 py-0.5 text-[9px] font-black text-amber-950 sm:text-[10px]">
            <TablerIcon name="pin" className="h-3 w-3" />
            سنجاق
          </span>
        )}
        {post.type === "promo" && (
          <span className="block w-fit max-w-full truncate rounded-full bg-emerald-500 px-2 py-0.5 text-[9px] font-black text-white sm:text-[10px]">
            {postPromoLabel(post)}
          </span>
        )}
      </div>

      <div className="absolute inset-x-3 bottom-3 text-white sm:inset-x-4 sm:bottom-4">
        <h2
          className={cn(
            "line-clamp-2 font-black leading-5 drop-shadow sm:leading-6",
            tall ? "text-base sm:text-lg" : "text-xs sm:text-sm",
          )}
        >
          {post.title}
        </h2>
        {post.type === "promo" && post.business && (
          <p className="mt-1 line-clamp-1 text-[9px] text-white/70 sm:text-[10px]">
            {post.business.name}
          </p>
        )}
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[9.5px] text-white/75 sm:text-[11px]">
          <span>{formatRelative(post.published_at ?? post.created_at)}</span>
          <span className="inline-flex items-center gap-1">
            <TablerIcon name="eye" className="h-3 w-3" />
            {fa(post.view_count)}
          </span>
        </div>
      </div>
    </Link>
  );
}

export function ExplorePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTag = searchParams.get("tag");
  const rawType = searchParams.get("type");
  const activeType = POST_TYPES.includes(rawType as PostType)
    ? (rawType as PostType)
    : null;

  const feed = useApiInfinite<PostItem>(
    ["posts", "feed", activeType],
    activeType ? `/posts?type=${activeType}` : "/posts",
    { pageSize: PAGE_SIZE },
  );
  const categoriesQuery = useApi<{ items: PostCategory[] }>(
    ["post-categories"],
    "/posts/categories",
  );
  const postCategories = categoriesQuery.data?.items ?? [];

  const posts = useMemo(() => {
    const items = feed.data?.pages.flatMap((page) => page.data.items) ?? [];
    // shortcut: the tag filter only sees loaded pages; the feed is small, so
    // scrolling keeps loading the rest. Move it to the API if the feed grows.
    return activeTag
      ? items.filter((post) => post.tags.includes(activeTag))
      : items;
  }, [feed.data, activeTag]);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasNextPage || isFetchingNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void fetchNextPage();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  function setTag(tag: string | null) {
    const next = new URLSearchParams(searchParams);
    if (tag) next.set("tag", tag);
    else next.delete("tag");
    setSearchParams(next, { replace: true });
  }

  function setType(type: PostType | null) {
    const next = new URLSearchParams(searchParams);
    if (type) next.set("type", type);
    else next.delete("type");
    setSearchParams(next, { replace: true });
  }

  const filtered = Boolean(activeTag || activeType);

  useSeo({
    title: "اکسپلور بهبهان | اخبار، عکس و ویدئوی شهر | نومکس",
    description:
      "اکسپلور بهبهان؛ تازه‌ترین خبرهای شهری، عکس و ویدئوهای شهروندان و پیشنهادهای ویژه کسب‌وکارهای محلی.",
    path: "/explore",
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "اکسپلور بهبهان",
        inLanguage: "fa-IR",
      },
    ],
  });

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:pt-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
            اکسپلور بهبهان
          </h1>
          <p className="mt-1 text-xs leading-6 text-slate-500 sm:text-sm">
            تازه‌ترین خبرهای شهر، عکس‌ها، ویدئوها و پیشنهادهای ویژه کسب‌وکارهای محلی
          </p>
        </div>
      </div>

      <div className="-mx-4 mb-3 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
        <button
          type="button"
          onClick={() => setType(null)}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors",
            activeType === null
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900",
          )}
        >
          همه
        </button>
        {POST_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setType(type)}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors",
              activeType === type
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900",
            )}
          >
            {POST_TYPE_LABEL[type]}
          </button>
        ))}
        {activeTag && (
          <button
            type="button"
            onClick={() => setTag(null)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-brand-600 px-3 py-1.5 text-xs font-bold text-white"
          >
            <span dir="rtl">#{activeTag}</span>
            <TablerIcon name="x" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {postCategories.length > 0 && (
        <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <span className="shrink-0 text-[11px] font-bold text-slate-400">دسته‌بندی‌ها:</span>
          {postCategories.map((category) => (
            <Link
              key={category.id}
              to={`/explore/category/${category.slug}`}
              className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-brand-300 hover:text-brand-700"
            >
              {category.name}
            </Link>
          ))}
        </div>
      )}

      <div className="grid auto-rows-[10rem] grid-flow-row-dense grid-cols-2 gap-3 sm:auto-rows-[12rem] sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
        <BehbahanWeatherTile />
        <GoldPriceTile />
        {feed.isLoading
          ? [0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
              <div key={index} className="animate-pulse rounded-2xl bg-slate-100" />
            ))
          : posts.map((post) => <PostTile key={post.id} post={post} />)}
      </div>

      <div ref={sentinelRef} className="flex justify-center py-4">
        {isFetchingNextPage && <Spinner />}
      </div>

      {feed.error && (
        <p className="mt-4 rounded-2xl border border-dashed border-rose-200 bg-rose-50 p-6 text-center text-xs text-rose-600">
          {errorMessage(feed.error)}
        </p>
      )}
      {!feed.isLoading && !feed.error && posts.length === 0 && !hasNextPage && (
        <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <TablerIcon name="news" className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-bold text-slate-700">
            {filtered ? "پستی با این فیلتر پیدا نشد." : "هنوز محتوایی منتشر نشده است."}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {filtered
              ? "فیلتر را پاک کنید یا گزینه دیگری را امتحان کنید."
              : "به‌زودی خبرهای شهر و پیشنهادها اینجا می‌آیند."}
          </p>
        </div>
      )}
    </main>
  );
}
