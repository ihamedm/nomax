import { SvgIcon } from "@/components/ui/svg-icon";
import { Link } from "react-router-dom";

import { fa, formatDistance, formatRating } from "@/lib/format";
import type { BusinessListItem } from "@/types";

function LicenseTick() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5 shrink-0 text-sky-500"
      role="img"
      aria-label="مجوز تأیید شده"
    >
      <path
        fill="currentColor"
        d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.1 14.3-3.6-3.6 1.4-1.4 2.2 2.2 4.8-4.8 1.4 1.4-6.2 6.2Z"
      />
    </svg>
  );
}

export function BusinessCard({
  business,
  variant = "row",
}: {
  business: BusinessListItem;
  variant?: "row" | "featured";
}) {
  const photo = business.avatar_url || business.profile_image_url;
  const categoryName = business.category?.name ?? "کسب‌وکار";
  const hasRating = business.rating_count > 0;
  const showLiveBadge = business.is_24h;

  if (variant === "featured") {
    return (
      <Link
        to={`/businesses/${business.slug}`}
        className="group flex w-[41vw] max-w-[210px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl bg-white shadow-soft transition-colors hover:bg-slate-50/60 sm:w-[210px]"
      >
        <div className="relative h-24 w-full overflow-hidden bg-gradient-to-bl from-brand-700 via-brand-600 to-brand-500 sm:h-28">
          {photo ? (
            <img
              src={photo}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
            />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-3xl text-white/90">
              <SvgIcon icon={business.category?.icon} fallback="🏪" className="h-10 w-10" />
            </span>
          )}
          <span className="absolute right-2 top-2 max-w-[65%] truncate rounded-full bg-white/90 px-2 py-0.5 text-[9px] font-bold text-slate-900 backdrop-blur">
            {categoryName}
          </span>
          {business.distance_m !== null && (
            <span className="absolute bottom-2 left-2 rounded-full bg-slate-900/70 px-1.5 py-0.5 text-[9px] font-semibold tabular-nums text-white backdrop-blur">
              {formatDistance(business.distance_m)}
            </span>
          )}
        </div>

        <div className="px-3 pb-2 pt-3">
          <div className="flex items-center justify-between gap-1">
            <h3 className="flex min-w-0 items-center gap-0.5 text-[12px] font-extrabold text-slate-900">
              <span className="truncate">{business.name}</span>
              {business.is_license_verified && <LicenseTick />}
            </h3>
            {hasRating && (
              <span className="shrink-0 text-[10px] font-bold tabular-nums text-slate-900">
                <span className="text-amber-500">★</span> {formatRating(business.rating_avg)}
              </span>
            )}
          </div>

          <p className="mt-0.5 truncate text-[10px] text-slate-500">{business.address}</p>

          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[10px]">
            <span
              className={
                showLiveBadge
                  ? "font-bold tabular-nums text-brand-700"
                  : "font-semibold text-slate-400"
              }
            >
              {showLiveBadge
                ? "● ۲۴ ساعته"
                : business.is_verified
                  ? "✓ تایید شده"
                  : business.category?.name ?? ""}
            </span>
            <span
              aria-hidden
              className="shrink-0 text-xs font-semibold text-slate-500 transition-colors group-hover:text-brand-700"
            >
              ←
            </span>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Link
      to={`/businesses/${business.slug}`}
      className="flex items-center gap-3.5 rounded-3xl bg-white p-3.5 shadow-soft transition-colors hover:bg-slate-50/60 active:bg-brand-50/40"
    >
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-brand-50 text-2xl">
        {photo ? (
          <img src={photo} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <SvgIcon icon={business.category?.icon} fallback="🏪" className="h-9 w-9" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="max-w-[55%] truncate rounded-md bg-brand-50 px-2 py-0.5 font-bold text-brand-700">
            {categoryName}
          </span>
          {hasRating && (
            <span className="shrink-0 font-bold tabular-nums text-slate-900">
              ★ {formatRating(business.rating_avg)} ({fa(business.rating_count)})
            </span>
          )}
        </div>

        <h3 className="mt-1 flex items-center gap-1 truncate text-[13px] font-extrabold text-slate-900">
          <span className="truncate">{business.name}</span>
          {business.is_license_verified && <LicenseTick />}
        </h3>

        <p className="mt-0.5 truncate text-[11px] text-slate-500">{business.address}</p>

        {business.bookmark_note && (
          <p className="mt-1 line-clamp-2 break-words rounded-lg bg-amber-50 px-2 py-1 text-[11px] leading-5 text-amber-800">
            📝 {business.bookmark_note}
          </p>
        )}

        <div className="mt-2 flex items-center justify-between gap-2 text-[10px] tabular-nums">
          <span
            className={
              showLiveBadge ? "font-bold text-brand-700" : "font-semibold text-slate-400"
            }
          >
            {showLiveBadge ? "● ۲۴ ساعته" : business.is_verified ? "✓ تایید شده" : ""}
          </span>
          {business.distance_m !== null ? (
            <span className="text-slate-400">{formatDistance(business.distance_m)}</span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
