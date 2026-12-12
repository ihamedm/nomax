import type { PostItem, PostType } from "@/types";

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
