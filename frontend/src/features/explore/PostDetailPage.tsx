import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";

import { Button, Spinner } from "@/components/ui/button";
import { TablerIcon } from "@/components/ui/icons";
import { SvgIcon } from "@/components/ui/svg-icon";
import { useToast } from "@/components/ui/toast";
import { LoginRequiredSheet } from "@/features/auth/LoginRequiredSheet";
import { api, errorMessage, type ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { fa } from "@/lib/format";
import { formatJalaliDateTime, formatRelative } from "@/lib/jalali";
import { useApi } from "@/lib/query";
import { bodyText, isHtmlBody, sanitizeHtml, withSource } from "@/lib/rich-text";
import { absoluteUrl, useSeo } from "@/lib/seo";
import { effectiveSeoDescription, effectiveSeoTitle } from "@/lib/seo-analysis";
import { useAuth } from "@/stores/auth";
import type { PostItem } from "@/types";
import { POST_TYPE_LABEL, postCoverImage } from "./post";

const GENERIC_DESCRIPTION =
  "خبر، عکس و ویدئوی شهر بهبهان و پیشنهادهای ویژه کسب‌وکارهای محلی.";

/** JSON-LD graph for the post, honouring the per-post schema override. */
function postJsonLd(post: PostItem): Record<string, unknown> | null {
  const selected = post.schema_type ?? "auto";
  if (selected === "none") return null;
  const resolved =
    selected === "auto"
      ? post.type === "video" && post.media_url
        ? "video_object"
        : "news_article"
      : selected;
  const description =
    post.seo_description || post.summary || bodyText(post.body ?? "") || post.title;
  const image = post.og_image_url || postCoverImage(post) || undefined;

  if (resolved === "video_object") {
    if (!post.media_url) return null;
    return {
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: post.title,
      description,
      thumbnailUrl: image ? [image] : undefined,
      uploadDate: post.published_at || post.created_at,
      contentUrl: post.media_url,
    };
  }
  return {
    "@context": "https://schema.org",
    "@type": resolved === "article" ? "Article" : "NewsArticle",
    headline: post.title,
    description,
    image,
    datePublished: post.published_at || post.created_at,
    inLanguage: "fa-IR",
  };
}

function PostMedia({ post }: { post: PostItem }) {
  if (post.type === "video" && post.media_url) {
    return (
      <video
        controls
        playsInline
        preload="metadata"
        poster={post.cover_url ?? undefined}
        src={post.media_url}
        className="mx-auto aspect-video max-h-[70vh] w-full max-w-3xl rounded-2xl bg-black object-contain"
      />
    );
  }
  const image = postCoverImage(post);
  if (image) {
    return (
      <div className="relative w-full overflow-hidden bg-slate-900">
        <img
          src={image}
          alt=""
          aria-hidden
          className="absolute inset-0 h-full w-full scale-105 object-cover blur-md"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/50 via-slate-900/10 to-transparent" />
        <img
          src={image}
          alt={post.title}
          className="relative mx-auto block max-h-[30vh] w-auto max-w-full object-contain sm:max-h-[55vh]"
        />
      </div>
    );
  }
  return (
    <div className="flex aspect-[16/9] items-center justify-center rounded-2xl bg-gradient-to-br from-brand-700 via-slate-900 to-slate-800 text-white/80">
      <TablerIcon
        name={post.type === "video" ? "player-play" : "news"}
        className="h-10 w-10"
      />
    </div>
  );
}

export function PostDetailPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const toast = useToast();
  const queryClient = useQueryClient();
  const user = useAuth((state) => state.user);
  const [loginOpen, setLoginOpen] = useState(false);

  const { data: post, isLoading, error } = useApi<PostItem>(
    ["post", slug],
    `/posts/${encodeURIComponent(slug)}`,
    { enabled: Boolean(slug) },
  );
  const { data: feed } = useApi<{ items: PostItem[] }>(
    ["posts", "feed"],
    "/posts?limit=60",
  );
  // Short share URL (`/?p=110`); falls back to the canonical link if absent.
  const shareUrl = post
    ? absoluteUrl(post.short_id ? `/?p=${post.short_id}` : `/explore/${post.slug}`)
    : "";

  const related = useMemo(() => {
    if (!post || post.tags.length === 0) return [];
    return (feed?.items ?? [])
      .filter(
        (item) =>
          item.id !== post.id && item.tags.some((tag) => post.tags.includes(tag)),
      )
      .slice(0, 4);
  }, [feed, post]);

  const like = useMutation({
    mutationFn: () =>
      api(`/posts/${encodeURIComponent(slug)}/like`, {
        method: post?.is_liked ? "DELETE" : "POST",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["post", slug] });
    },
    onError: (err: ApiError) => toast(errorMessage(err)),
  });

  const jsonLd = post ? [postJsonLd(post)].filter(Boolean) : [];
  useSeo({
    title: post ? effectiveSeoTitle(post.title, post.seo_title) : "اکسپلور نومکس",
    description: post
      ? effectiveSeoDescription(
          post.seo_description,
          post.summary,
          bodyText(post.body ?? ""),
        ) || GENERIC_DESCRIPTION
      : GENERIC_DESCRIPTION,
    path: `/explore/${slug}`,
    canonical: post?.canonical_url || null,
    image: post ? post.og_image_url || postCoverImage(post) : null,
    noindex: post ? !post.robots_index : false,
    nofollow: post ? !post.robots_follow : false,
    ogTitle: post?.og_title || null,
    ogDescription: post?.og_description || null,
    jsonLd: jsonLd as Record<string, unknown>[],
  });

  function handleLike() {
    if (!user) {
      setLoginOpen(true);
      return;
    }
    like.mutate();
  }

  async function share() {
    if (!post) return;
    const abstract =
      post.summary?.trim() || bodyText(post.body ?? "").trim().slice(0, 200);
    const text = [
      post.title,
      abstract,
      "جزییات بیشتر در لینک زیر",
      "https://eitaa.com/behbahanema",
    ]
      .filter(Boolean)
      .join("\n");
    if (navigator.share) {
      try {
        await navigator.share({ title: post.title, text });
        return;
      } catch {
        // The user cancelled the native share sheet.
      }
    }
    await navigator.clipboard.writeText(text);
    toast("متن پست کپی شد.");
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[50dvh] items-center justify-center text-brand-600">
        <Spinner />
      </div>
    );
  }

  if (error || !post) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 text-center">
        <TablerIcon name="news" className="mx-auto h-10 w-10 text-slate-300" />
        <h1 className="mt-3 text-lg font-black text-slate-900">این پست پیدا نشد</h1>
        <p className="mt-2 text-sm text-slate-500">
          {error ? errorMessage(error) : "ممکن است حذف شده یا هنوز منتشر نشده باشد."}
        </p>
        <Link to="/explore" className="mt-5 inline-block">
          <Button variant="outline">بازگشت به اکسپلور</Button>
        </Link>
      </main>
    );
  }

  return (
    <main className="w-full pb-10">
      <article>
        <PostMedia post={post} />

        <div className="mx-auto w-full max-w-3xl space-y-4 px-4 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "rounded-full px-2.5 py-1 text-[10px] font-black",
                post.type === "promo"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-brand-50 text-brand-700",
              )}
            >
              {POST_TYPE_LABEL[post.type]}
            </span>
            {post.category && (
              <Link
                to={`/explore/category/${post.category.slug}`}
                className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600 hover:bg-brand-50 hover:text-brand-700"
              >
                {post.category.name}
              </Link>
            )}
          </div>
          <span className="text-[10px] text-slate-400">
            <time
              dateTime={post.published_at ?? post.created_at}
              title={formatJalaliDateTime(post.published_at ?? post.created_at)}
            >
              {formatRelative(post.published_at ?? post.created_at)}
            </time>
            {" · "}
            {fa(post.view_count)} بازدید
          </span>
        </div>

        <h1 className="text-xl font-black leading-8 text-slate-900 sm:text-2xl sm:leading-10 lg:text-3xl lg:leading-[2.75rem]">
          {post.title}
        </h1>

        {post.summary && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-justify text-[13px] leading-6 text-amber-950 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-100">
            {post.summary}
          </p>
        )}

        {post.body &&
          (isHtmlBody(post.body) ? (
            <div
              className="rich-text text-sm leading-7 text-slate-600 sm:text-[15px] sm:leading-8"
              dangerouslySetInnerHTML={{
                __html: withSource(sanitizeHtml(post.body)),
              }}
            />
          ) : (
            <p className="whitespace-pre-wrap text-sm leading-7 text-slate-600 sm:text-[15px] sm:leading-8">
              <a
                href="https://eitaa.com/behbahanema"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-amber-700 hover:underline dark:text-amber-400"
              >
                بهبهان ما
              </a>
              {" - "}
              {post.body}
            </p>
          ))}

        {post.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {post.tags.map((tag) => (
              <Link
                key={tag}
                to={`/explore?tag=${encodeURIComponent(tag)}`}
                className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600 hover:bg-brand-50 hover:text-brand-700"
              >
                #{tag}
              </Link>
            ))}
          </div>
        )}

        {related.length > 0 && (
          <section className="space-y-2 border-t border-slate-100 pt-4">
            <h2 className="text-sm font-black text-slate-900">بیشتر بخوانید</h2>
            <ul className="list-disc space-y-1.5 ps-5 marker:text-slate-400">
              {related.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/explore/${item.slug}`}
                    className="text-xs font-bold text-brand-700 hover:text-brand-800 hover:underline sm:text-sm"
                  >
                    {item.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {post.type === "promo" && post.business && (
          <Link
            to={`/businesses/${post.business.slug}`}
            className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50/70 p-3 transition-colors hover:border-brand-300"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
              {post.business.avatar_url || post.business.profile_image_url ? (
                <img
                  src={post.business.avatar_url || post.business.profile_image_url || ""}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <span aria-hidden className="text-xl">
                  <SvgIcon
                    icon={post.business.category?.icon}
                    fallbackIcon="building-store"
                    className="h-6 w-6"
                  />
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[9px] font-bold text-brand-700">صفحه کسب‌وکار در نومکس</p>
              <p className="truncate text-sm font-black text-slate-900">
                {post.business.name}
              </p>
              <p className="truncate text-[10px] text-slate-500">{post.business.address}</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-brand-700">
              مشاهده
              <TablerIcon name="arrow-left" className="h-3 w-3" />
            </span>
          </Link>
        )}

        <div className="flex items-center gap-2 border-t border-slate-100 pt-4">
          <Button
            variant={post.is_liked ? "danger" : "outline"}
            onClick={handleLike}
            loading={like.isPending}
            className="flex-1"
          >
            <TablerIcon name="heart" filled={post.is_liked} className="h-4 w-4" />
            {fa(post.like_count)} لایک
          </Button>
          <Button variant="outline" onClick={() => void share()}>
            اشتراک‌گذاری
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[10px]">
          <span className="shrink-0 text-slate-400">لینک کوتاه این پست</span>
          <a
            href={shareUrl}
            dir="ltr"
            className="truncate text-left font-bold text-brand-700 hover:underline [unicode-bidi:isolate]"
          >
            {shareUrl.replace(/^https?:\/\//, "")}
          </a>
        </div>
        </div>
      </article>


      <LoginRequiredSheet
        open={loginOpen}
        title="برای پسندیدن وارد شوید"
        description="با ورود به نومکس می‌توانید پست‌های اکسپلور را بپسندید و بعداً دوباره پیدایشان کنید."
        next={`/explore/${slug}`}
        onClose={() => setLoginOpen(false)}
      />
    </main>
  );
}
