import type { Category, Coordinates, Subcategory } from "@/types";

import type { HoursState } from "../hours/hours";

/** A gallery item while it is being edited in the wizard. */
export interface WizardPhoto {
  url: string;
  isMain: boolean;
}

/** Shared state for the six-step "add business" wizard. */
export interface WizardData {
  title: string;
  description: string;
  category: Category | null;
  subcategories: Subcategory[];
  address: string;
  is24h: boolean;
  geo: Coordinates | null;
  photos: WizardPhoto[];
  avatar: string;
  intro: string;
  shopPhone: string;
  instagram: string;
  licenseEnabled: boolean;
  licenseNumber: string;
  licenseImage: string;
  standardTags: string[];
  customTags: string[];
  workingHours: HoursState;
}

export const STEP_LABELS = [
  "کسب‌وکار",
  "راه ارتباطی و آدرس",
  "ساعات کاری",
  "اطلاعات تکمیلی",
  "خدمات",
  "پیش‌نمایش نهایی",
] as const;

export const TOTAL_STEPS = STEP_LABELS.length;

export const MAX_INTRO = 120;
export const MAX_CUSTOM_TAGS = 4;
export const MAX_TAG_LENGTH = 30;
export const MAX_PHOTOS = 6;
/** The wizard shows at most this many subcategory tags; the rest stay search-only. */
export const MAX_VISIBLE_TAGS = 6;

/** Tags the wizard offers for the chosen subcategories. */
export function visibleStandardTags(subcategories: Subcategory[]): string[] {
  return Array.from(
    new Set(
      subcategories.flatMap((item) =>
        item.visible_tags ?? item.standard_tags.slice(0, MAX_VISIBLE_TAGS),
      ),
    ),
  );
}

export function mainPhotoUrl(photos: WizardPhoto[]): string {
  return photos.find((photo) => photo.isMain)?.url ?? photos[0]?.url ?? "";
}

export const BEHBAHAN_CENTER: Coordinates = { lat: 30.5959, lng: 50.2417 };

export const IRAN_PHONE = /^0\d{10}$/;

/** Keeps only the Instagram id, accepting a bare id, an @handle or a profile URL. */
export function instagramId(value: string): string {
  return value
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^(www\.)?instagram\.com/i, "")
    .replace(/^\/+/, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .replace(/^@/, "")
    .replace(/[^A-Za-z0-9._]/g, "");
}

export function categoryPath(
  category: Category | null,
  subcategories: Subcategory[],
): string {
  if (!category) return "";
  const names = subcategories.map((subcategory) => subcategory.name).join(" · ");
  return names ? `${category.name} > ${names}` : category.name;
}

/** Returns a Persian error message for the step, or null when it can advance. */
export function validateStep(step: number, data: WizardData, acceptedRules: boolean): string | null {
  if (step === 0) {
    if (data.title.trim().length < 3) return "نام کسب‌وکار را وارد کنید (حداقل ۳ حرف).";
    if (data.description.trim().length < 10) return "توضیح کوتاهی درباره کسب‌وکار بنویسید.";
    if (!data.category) return "دسته‌بندی کسب‌وکار را انتخاب کنید.";
  }
  if (step === 1 && data.address.trim().length < 5) {
    return "آدرس کسب‌وکار را وارد کنید.";
  }
  if (step === 3) {
    if (data.intro.length > MAX_INTRO) return `معرفی کوتاه حداکثر ${MAX_INTRO} نویسه است.`;
    if (data.shopPhone.trim() && !IRAN_PHONE.test(data.shopPhone.trim())) {
      return "شماره تماس فروشگاه باید ۱۱ رقم و با ۰ شروع شود.";
    }
    if (data.licenseEnabled && !data.licenseNumber.trim()) {
      return "شماره یا شناسه پروانه کسب را وارد کنید.";
    }
    if (data.licenseEnabled && !data.licenseImage) {
      return "تصویر پروانه کسب را بارگذاری کنید.";
    }
  }
  if (step === 5 && !acceptedRules) {
    return "برای ثبت، پذیرش قوانین نومکس الزامی است.";
  }
  return null;
}
