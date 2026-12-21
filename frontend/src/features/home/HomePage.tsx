import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { SvgIcon } from "@/components/ui/svg-icon";
import { SearchIcon, TablerIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { errorMessage } from "@/lib/api";
import { useApi } from "@/lib/query";
import { DEFAULT_DESCRIPTION, absoluteUrl, useSeo } from "@/lib/seo";
import { BusinessCard } from "@/features/business/BusinessCard";
import type { BusinessListItem, Category } from "@/types";

interface AdItem {
  id: string;
  title: string;
  body?: string | null;
  image_url?: string | null;
  target_url?: string | null;
}

function BannerAd({ ad }: { ad?: AdItem }) {
  if (ad?.image_url) {
    return (
      <a
        href={ad.target_url || "#"}
        className="block overflow-hidden rounded-2xl border border-slate-200 bg-white"
      >
        <img src={ad.image_url} alt={ad.title} className="h-28 w-full object-cover sm:h-36" />
      </a>
    );
  }
  return (
    <div className="flex h-24 items-center justify-between gap-4 rounded-2xl border border-dashed border-brand-200 bg-gradient-to-l from-brand-50 to-white px-5 sm:h-28">
      <div>
        <p className="text-xs font-bold text-brand-700">{ad?.title || "جایگاه بنر تبلیغاتی"}</p>
        <p className="mt-1 text-[11px] text-slate-400">
          {ad?.body || "این فضا برای بنر تبلیغاتی کسب‌وکارها رزرو شده است."}
        </p>
      </div>
      <span className="shrink-0 rounded-full bg-white px-3 py-1 text-[10px] font-bold text-brand-600 shadow-xs">
        تبلیغ
      </span>
    </div>
  );
}

function BusinessCarousel({
  title,
  href,
  items,
  loading,
  empty,
}: {
  title: string;
  href: string;
  items: BusinessListItem[];
  loading: boolean;
  empty: string;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-black text-slate-900">{title}</h2>
        <Link
          to={href}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-600"
        >
          مشاهده همه
          <TablerIcon name="arrow-left" className="h-3 w-3" />
        </Link>
      </div>
      {loading ? (
        <div className="flex gap-3 overflow-hidden">
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-36 w-72 shrink-0 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
          {empty}
        </p>
      ) : (
        <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto ps-4 pb-2 [scroll-padding-inline-start:1rem] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.map((business) => (
            <BusinessCard key={business.id} business={business} variant="featured" />
          ))}
        </div>
      )}
    </section>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");

  const categoriesQuery = useApi<{ items: Category[] }>(["categories"], "/categories");
  const trendingQuery = useApi<{ items: string[] }>(["search", "trending"], "/search/trending");
  const newestQuery = useApi<{ items: BusinessListItem[] }>(
    ["businesses", "newest"],
    "/businesses?sort=newest&limit=10",
  );
  const visitedQuery = useApi<{ items: BusinessListItem[] }>(
    ["businesses", "visited"],
    "/businesses?sort=visited&limit=10",
  );
  const adsQuery = useApi<{ items: AdItem[] }>(["ads"], "/ads");

  const categories = categoriesQuery.data?.items ?? [];
  const ads = adsQuery.data?.items ?? [];
  const homeBanner = ads[0];

  const siteUrl = absoluteUrl("/");
  useSeo({
    title: "نومکس | بازار کسب‌وکارها و خدمات محلی بهبهان",
    description: DEFAULT_DESCRIPTION,
    path: "/",
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "@id": `${siteUrl}#website`,
        name: "نومکس",
        url: siteUrl,
        inLanguage: "fa-IR",
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${siteUrl}search?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@context": "https://schema.org",
        "@type": "Organization",
        "@id": `${siteUrl}#organization`,
        name: "نومکس",
        url: siteUrl,
        logo: absoluteUrl("/favicon.svg"),
        areaServed: { "@type": "City", name: "بهبهان" },
      },
    ],
  });

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const term = searchTerm.trim();
    navigate(term ? `/search?q=${encodeURIComponent(term)}&focus=1` : "/search?focus=1");
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-10 pt-4 sm:pt-6">
      <h1 className="sr-only">نومکس | بازار کسب‌وکارها و خدمات محلی بهبهان</h1>
      <section className="space-y-2">
        <form
          onSubmit={submitSearch}
          className="flex h-12 items-center gap-2.5 rounded-2xl border border-slate-100 bg-white px-4 shadow-soft transition focus-within:border-brand-600/40"
        >
          <SearchIcon className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="جستجوی هوشمند خدمات، کافه یا تعمیرکار..."
            aria-label="جستجوی هوشمند"
            enterKeyHint="search"
            className="h-full w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              className="shrink-0 px-1.5 text-xs text-slate-400 hover:text-slate-700"
              aria-label="پاک کردن جستجو"
            >
              <TablerIcon name="x" className="h-4 w-4" />
            </button>
          )}
        </form>

        {(trendingQuery.data?.items.length ?? 0) > 0 && (
          <div className="rounded-2xl border border-slate-100 bg-white p-2.5 shadow-soft">
            <p className="px-1 text-[10px] font-bold text-slate-400">
              جستجوهای پیشنهادی بهبهان
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1.5">
              {(trendingQuery.data?.items ?? []).slice(0, 6).map((term) => (
                <Link
                  key={term}
                  to={`/search?q=${encodeURIComponent(term)}&focus=1`}
                  className="rounded-xl bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-800 transition-colors hover:bg-brand-50 hover:text-brand-700"
                >
                  {term}
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="mt-4">
        <BannerAd ad={homeBanner} />
      </div>

      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-black text-slate-900">دسته‌بندی‌ها</h2>
          <Link
            to="/categories"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-600"
          >
            مشاهده همه
            <TablerIcon name="arrow-left" className="h-3 w-3" />
          </Link>
        </div>

        {categoriesQuery.isLoading ? (
          <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-5">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((index) => (
              <div key={index} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
            ))}
          </div>
        ) : categoriesQuery.error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
            <p>{errorMessage(categoriesQuery.error)}</p>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={() => void categoriesQuery.refetch()}
            >
              تلاش دوباره
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-5">
            {categories.slice(0, 10).map((category, index) => (
              <Link
                key={category.id}
                to={`/search?cat=${category.slug}`}
                className={cn(
                  "min-h-24 flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-2 py-3 text-center transition-colors hover:border-brand-300 hover:bg-brand-50/40",
                  index === 9 ? "hidden lg:flex" : "flex",
                )}
              >
                <SvgIcon icon={category.icon} className="h-7 w-7 text-slate-700" />
                <span className="line-clamp-1 text-xs font-bold text-slate-800">
                  {category.name}
                </span>
              </Link>
            ))}
          </div>
        )}

        <Link to="/categories" className="mt-3 block">
          <Button variant="outline" className="w-full">
            مشاهده همه دسته‌بندی‌ها
          </Button>
        </Link>
      </section>

      <div className="mt-6">
        <BannerAd ad={ads.find((ad) => ad.id !== homeBanner?.id)} />
      </div>

      <div className="mt-6 space-y-6">
        <BusinessCarousel
          title="کسب‌وکارهای تازه"
          href="/search?sort=newest"
          items={newestQuery.data?.items ?? []}
          loading={newestQuery.isLoading}
          empty="هنوز کسب‌وکار تازه‌ای ثبت نشده است."
        />
        <BusinessCarousel
          title="پربازدیدترین کسب‌وکارها"
          href="/search?sort=visited"
          items={visitedQuery.data?.items ?? []}
          loading={visitedQuery.isLoading}
          empty="هنوز بازدیدی ثبت نشده است."
        />
      </div>

      <div className="mt-6">
        <BannerAd />
      </div>
    </main>
  );
}
