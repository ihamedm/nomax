import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Spinner } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { errorMessage } from "@/lib/api";
import { fa } from "@/lib/format";
import { formatRelative } from "@/lib/jalali";
import { useApiInfinite } from "@/lib/query";
import { useSeo } from "@/lib/seo";
import type { PostItem, PostType } from "@/types";
import { BehbahanWeatherTile } from "./BehbahanWeatherTile";
import { GoldPriceTile } from "./GoldPriceTile";
import {
  POST_CARD_SPAN,
  POST_TYPE_LABEL,
  POST_TYPE_STYLE,
  postCoverImage,
  postPromoLabel,
} from "./post";

const PAGE_SIZE = 12;

const FILTERS: { id: "all" | PostType; label: string }[] = [
  { id: "all", label: "همه" },
  { id: "news", label: "خبرها" },
  { id: "image", label: "عکس" },
  { id: "video", label: "ویدئو" },
  { id: "promo", label: "پیشنهادها" },
];

function PostTile({ post }: { post: PostItem }) {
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
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/10" />

      <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[9px] font-black backdrop-blur",
              POST_TYPE_STYLE[post.type],
            )}
          >
            {POST_TYPE_LABEL[post.type]}
          </span>
          {post.pinned_at && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-300 px-2 py-0.5 text-[9px] font-black text-amber-950">
              <span aria-hidden>📌</span>
              سنجاق
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {post.type === "video" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[9px] font-bold text-white backdrop-blur">
              <span aria-hidden>▶</span>
              ویدئو
            </span>
          )}
          {post.type === "promo" && (
            <span className="max-w-[70%] truncate rounded-full bg-emerald-500 px-2 py-0.5 text-[9px] font-black text-white">
              {postPromoLabel(post)}
            </span>
          )}
        </div>
      </div>

      <div className="absolute inset-x-3 bottom-3 text-white">
        <h2
          className={cn(
            "line-clamp-2 font-black leading-6 drop-shadow",
            tall ? "text-base" : "text-xs",
          )}
        >
          {post.title}
        </h2>
        {post.type === "promo" && post.business && (
          <p className="mt-1 line-clamp-1 text-[9px] text-white/70">{post.business.name}</p>
        )}
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[9.5px] text-white/75">
          <span>{formatRelative(post.published_at ?? post.created_at)}</span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden>👁</span>
            {fa(post.view_count)}
          </span>
        </div>
      </div>
    </Link>
  );
}

export function ExplorePage() {
  const [filter, setFilter] = useState<"all" | PostType>("all");
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTag = searchParams.get("tag");
  const feed = useApiInfinite<PostItem>(
    ["posts", "feed", filter],
    filter === "all" ? "/posts" : `/posts?type=${filter}`,
    { pageSize: PAGE_SIZE },
  );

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
    <main className="mx-auto w-full max-w-5xl px-4 pb-10 pt-4">
      <h1 className="sr-only">اکسپلور بهبهان</h1>
      <div className="mb-4 flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-[11px] font-bold transition-colors",
              filter === item.id
                ? "bg-slate-900 text-white"
                : "bg-white text-slate-500 shadow-sm hover:text-slate-800",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {activeTag && (
        <button
          type="button"
          onClick={() => setTag(null)}
          className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3 py-1.5 text-[11px] font-bold text-white"
        >
          <span dir="rtl">#{activeTag}</span>
          <span aria-hidden>✕</span>
        </button>
      )}

      <div className="grid auto-rows-[10rem] grid-flow-row-dense grid-cols-2 gap-3 sm:auto-rows-[12rem] sm:grid-cols-3">
        <BehbahanWeatherTile />
        <GoldPriceTile />
        {feed.isLoading
          ? [0, 1, 2, 3, 4, 5].map((index) => (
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
          <span aria-hidden className="text-3xl">
            📰
          </span>
          <p className="mt-3 text-sm font-bold text-slate-700">
            {activeTag ? "پستی با این هشتگ پیدا نشد." : "هنوز محتوایی منتشر نشده است."}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {activeTag
              ? "هشتگ را پاک کنید یا فیلتر دیگری را امتحان کنید."
              : "به‌زودی خبرهای شهر و پیشنهادها اینجا می‌آیند."}
          </p>
        </div>
      )}
    </main>
  );
}
