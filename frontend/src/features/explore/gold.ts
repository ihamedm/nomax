import { normalizeDigits } from "@/lib/digits";

/** The gold indexes shown on the explorer price board, in display order. */
export const GOLD_ITEMS = [
  { key: "gold18", label: "طلای ۱۸ عیار (گرم)" },
  { key: "mithqal", label: "مثقال طلا" },
  { key: "coin_full", label: "سکه تمام بهار آزادی" },
  { key: "coin_half", label: "نیم سکه" },
  { key: "coin_quarter", label: "ربع سکه" },
  { key: "coin_gram", label: "سکه گرمی" },
] as const;

export type GoldKey = (typeof GOLD_ITEMS)[number]["key"];

export interface GoldPoint {
  date: string;
  price: number;
}

export interface GoldItemData {
  key: GoldKey;
  label: string;
  price: number | null;
  previous_price: number | null;
  change: number | null;
  change_percent: number | null;
  direction: "up" | "down" | "flat" | null;
  recorded_at: string | null;
  history: GoldPoint[];
}

export interface GoldBoard {
  updated_at: string | null;
  items: GoldItemData[];
}

export function goldLabel(key: string): string {
  return GOLD_ITEMS.find((item) => item.key === key)?.label ?? key;
}

/** 25_600_000 -> «۲۵٬۶۰۰٬۰۰۰» */
export function goldPrice(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("fa-IR").format(Math.round(value));
}

/** «25,753,600»: grouped while typing into a price field. */
export function goldInputText(value: string): string {
  return normalizeDigits(value)
    .replace(/[^\d]/g, "")
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** «25,753,600» or «۲۵٬۷۵۳٬۶۰۰» -> 25753600 */
export function goldAmount(value: string): number {
  return Number(normalizeDigits(value).replace(/[^\d]/g, "") || 0);
}
