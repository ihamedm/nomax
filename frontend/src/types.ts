import type { WorkingHours } from "@/features/business/hours/hours";

export type Role = "customer" | "owner" | "goldsmith" | "admin" | "superadmin";

export interface User {
  id: string;
  phone: string;
  national_id?: string | null;
  full_name?: string | null;
  role: Role;
  permissions: string[];
  is_verified: boolean;
  is_phone_verified: boolean;
  is_national_id_verified: boolean;
  last_login_at?: string | null;
  created_at?: string | null;
}

export interface AdminUser {
  id: string;
  phone: string;
  national_id?: string | null;
  full_name?: string | null;
  role: Role;
  permissions: string[];
  is_verified: boolean;
  is_phone_verified: boolean;
  is_national_id_verified: boolean;
  last_login_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  deleted_at?: string | null;
}

export interface PermissionItem {
  code: string;
  label: string;
  group: string;
}

export interface DevOtp {
  phone: string;
  otp: string;
  ttl_seconds: number;
  expires_at?: string | null;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  icon: string;
  sort_order: number;
  subcategory_count: number;
}

export interface Subcategory {
  id: number;
  category_id: number;
  slug: string;
  name: string;
  icon: string;
  sort_order: number;
  standard_tags: string[];
  /** Subset shown in the wizard; null/undefined falls back to the first few. */
  visible_tags?: string[] | null;
}

export interface LoginResult {
  access: string;
  refresh: string;
  user: User;
}

export interface BusinessCategory {
  id: number;
  slug: string;
  name: string;
  icon: string;
}

export interface BusinessGeo {
  lat: number;
  lng: number;
}

export type BusinessSort = "nearest" | "top" | "newest" | "urgent" | "visited";

export type BusinessStatus = "pending" | "approved" | "rejected" | "archived";

export interface BusinessListItem {
  id: string;
  slug: string;
  name: string;
  short_description: string;
  address: string;
  phone_business?: string | null;
  category: BusinessCategory | null;
  subcategory: BusinessCategory | null;
  subcategories?: BusinessCategory[];
  geo: BusinessGeo | null;
  distance_m: number | null;
  rating_avg: number;
  rating_count: number;
  like_count: number;
  view_count?: number;
  is_24h: boolean;
  has_hours?: boolean;
  hours_summary?: string;
  is_open_now?: boolean;
  working_hours?: WorkingHours | null;
  is_verified: boolean;
  is_license_verified: boolean;
  status?: BusinessStatus;
  rejection_reason?: string | null;
  profile_image_url?: string | null;
  avatar_url?: string | null;
  /** Only present on `/me/bookmarks` and the saved business's own detail. */
  bookmark_note?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface BusinessReview {
  id: string;
  rating: number;
  text?: string | null;
  author_name?: string | null;
  reply?: string | null;
  replied_at?: string | null;
  created_at?: string | null;
}

export interface MyReviewSummary {
  id: string;
  status: string;
  is_private: boolean;
}

export interface BusinessImage {
  id?: string | null;
  url: string;
  is_main: boolean;
  sort_order: number;
}

export interface BusinessOwner {
  name?: string | null;
  phone?: string | null;
  is_verified?: boolean;
}

export interface BusinessDetail extends BusinessListItem {
  description?: string | null;
  instagram?: string | null;
  owner?: BusinessOwner | null;
  is_saved?: boolean;
  is_liked?: boolean;
  is_owner?: boolean;
  images?: BusinessImage[];
  reviews: BusinessReview[];
  my_review?: MyReviewSummary | null;
}

export interface SearchMeta {
  has_more: boolean;
  next_cursor: string | null;
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export type PostType = "news" | "image" | "video" | "promo";

export interface PostBusinessRef {
  id: string;
  slug: string;
  name: string;
  profile_image_url: string | null;
  avatar_url: string | null;
  address: string;
  category: { name: string; icon: string } | null;
}

export type PostCardSize = "1x1" | "1x2" | "2x1" | "2x2";

export type PostSchemaType =
  | "auto"
  | "article"
  | "news_article"
  | "video_object"
  | "none";

export interface PostCategory {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  image_url: string | null;
}

export interface PostItem {
  id: string;
  type: PostType;
  slug: string;
  /** Database-assigned number used in `/?p=<n>` share links. */
  short_id: number;
  title: string;
  summary: string | null;
  body: string | null;
  tags: string[];
  media_url: string | null;
  cover_url: string | null;
  promo_label: string | null;
  card_size: PostCardSize;
  view_count: number;
  like_count: number;
  is_published: boolean;
  published_at: string | null;
  pinned_at: string | null;
  seo_title: string | null;
  seo_description: string | null;
  focus_keywords: string[];
  canonical_url: string | null;
  robots_index: boolean;
  robots_follow: boolean;
  og_title: string | null;
  og_description: string | null;
  og_image_url: string | null;
  schema_type: PostSchemaType;
  created_at: string;
  business: PostBusinessRef | null;
  category: PostCategory | null;
  is_liked?: boolean;
}

export type CategorySuggestionQuality = "high" | "medium" | "low";

export interface CategorySuggestion {
  category: Category;
  subcategory: Subcategory | null;
  category_confidence: number;
  subcategory_confidence: number | null;
  confidence: number;
  quality: CategorySuggestionQuality;
  category_source: "rules" | "laya";
  subcategory_source: "rules" | "laya" | null;
}

export interface CategorySuggestionResult {
  status: "ok" | "disabled" | "unavailable" | "no_match";
  enabled: boolean;
  model: string;
  elapsed_ms: number;
  suggestions: CategorySuggestion[];
}
