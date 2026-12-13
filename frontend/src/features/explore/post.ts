import type { PostCardSize, PostItem, PostType } from "@/types";

export const POST_TYPE_LABEL: Record<PostType, string> = {
  news: "خبر شهری",
  image: "عکس",
  video: "ویدئو",
  promo: "پیشنهاد ویژه",
};

export const POST_TYPE_STYLE: Record<PostType, string> = {
  news: "bg-white/95 text-slate-900",
  image: "bg-white/95 text-slate-900",
  video: "bg-slate-900/80 text-white",
  promo: "bg-amber-400 text-slate-900",
};

/** Card sizes are rows x columns; `1x1` is the default half-width tile. */
export const POST_CARD_SIZES: PostCardSize[] = ["1x1", "1x2", "2x1", "2x2"];

export const POST_CARD_SIZE_LABEL: Record<PostCardSize, string> = {
  "1x1": "معمولی (۱×۱)",
  "1x2": "عریض (۱×۲)",
  "2x1": "بلند (۲×۱)",
  "2x2": "بزرگ (۲×۲)",
};

export const POST_CARD_SIZE_HINT: Record<PostCardSize, string> = {
  "1x1": "یک خانه؛ کنار کارت دیگر",
  "1x2": "یک ردیف، تمام عرض",
  "2x1": "دو ردیف، نیم‌عرض",
  "2x2": "دو ردیف، تمام عرض",
};

/** Grid classes for a feed tile's chosen size (static so Tailwind emits them). */
export const POST_CARD_SPAN: Record<PostCardSize, string> = {
  "1x1": "col-span-1 row-span-1",
  "1x2": "col-span-2 row-span-1",
  "2x1": "col-span-1 row-span-2",
  "2x2": "col-span-2 row-span-2",
};

/** Badge text for a promo tile: the offer-specific label, or a generic fallback. */
export function postPromoLabel(post: PostItem): string {
  return post.promo_label?.trim() || "تبلیغ";
}

/** The image used for a card or a share preview. */
export function postCoverImage(post: PostItem): string | null {
  if (post.type === "video") {
    return (
      post.cover_url ||
      post.business?.profile_image_url ||
      post.business?.avatar_url ||
      null
    );
  }
  return (
    post.media_url ||
    post.cover_url ||
    post.business?.profile_image_url ||
    post.business?.avatar_url ||
    null
  );
}
