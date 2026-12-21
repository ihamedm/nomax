import { useEffect, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";

import { Button, Spinner } from "@/components/ui/button";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { RoleBadge } from "@/components/ui/badge";
import { MoonIcon, SunIcon, TablerIcon, type TablerIconName } from "@/components/ui/icons";
import { LocationPermissionSheet } from "@/features/location/LocationPermissionSheet";
import { loginPath, returnPath } from "@/lib/auth-redirect";
import { cn } from "@/lib/cn";
import { fa, formatPhone, ROLE_LABELS } from "@/lib/format";
import { useApi } from "@/lib/query";
import { canUseDashboard, isAdmin, useAuth } from "@/stores/auth";
import { useTheme } from "@/stores/theme";

const NAV: Array<{
  to: string;
  label: string;
  icon: TablerIconName;
  end: boolean;
  superadminOnly: boolean;
  permission: string | null;
}> = [
  { to: "/admin", label: "داشبورد", icon: "layout-dashboard", end: true, superadminOnly: false, permission: null },
  { to: "/admin/analytics", label: "تحلیل و آمار", icon: "chart-pie", end: false, superadminOnly: false, permission: "stats.read" },
  { to: "/admin/businesses", label: "کسب‌وکارها", icon: "building-store", end: false, superadminOnly: false, permission: "business.read" },
  { to: "/admin/reviews", label: "نظرات", icon: "star", end: false, superadminOnly: false, permission: "review.read" },
  { to: "/admin/quotes", label: "استعلام‌ها", icon: "clipboard-list", end: false, superadminOnly: false, permission: "quote.read" },
  { to: "/admin/notifications", label: "پیام‌ها و اطلاعیه‌ها", icon: "mail", end: false, superadminOnly: false, permission: "notification.manage" },
  { to: "/admin/categories", label: "دسته‌بندی‌ها", icon: "category", end: false, superadminOnly: false, permission: "category.read" },
  { to: "/admin/tags", label: "برچسب‌ها", icon: "tag", end: false, superadminOnly: false, permission: "category.read" },
  { to: "/admin/ads", label: "بنرها و تبلیغات", icon: "ad-2", end: false, superadminOnly: false, permission: "ad.manage" },
  { to: "/admin/posts", label: "اکسپلور و اخبار", icon: "news", end: false, superadminOnly: false, permission: "post.read" },
  { to: "/admin/gold-prices", label: "قیمت طلا", icon: "diamond", end: false, superadminOnly: false, permission: "post.read" },
  { to: "/admin/settings", label: "تنظیمات", icon: "settings", end: false, superadminOnly: false, permission: "admin.settings.manage" },
  { to: "/admin/files", label: "مدیریت فایل‌ها", icon: "folder", end: false, superadminOnly: false, permission: "storage.manage" },
  { to: "/admin/data", label: "مدل‌های داده", icon: "database", end: false, superadminOnly: true, permission: null },
  { to: "/admin/backups", label: "پشتیبان‌گیری", icon: "archive", end: false, superadminOnly: true, permission: null },
  { to: "/admin/cache", label: "کش‌ها", icon: "bolt", end: false, superadminOnly: false, permission: "admin.settings.manage" },
  { to: "/admin/users", label: "کاربران و دسترسی‌ها", icon: "users", end: false, superadminOnly: true, permission: null },
  { to: "/admin/security", label: "امنیت و محدودیت‌ها", icon: "shield-lock", end: false, superadminOnly: true, permission: null },
];

export function AdminLayout() {
  const user = useAuth((state) => state.user);
  const ready = useAuth((state) => state.ready);
  const logout = useAuth((state) => state.logout);
  const theme = useTheme((state) => state.theme);
  const toggleTheme = useTheme((state) => state.toggleTheme);
  const navigate = useNavigate();
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [attentionOpen, setAttentionOpen] = useState(false);
  const attention = useApi<{
    businesses: number;
    reviews: number;
    quotes: number;
    total: number;
  }>(["admin", "attention"], "/admin/attention", {
    enabled: ready && Boolean(user) && isAdmin(user),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const attentionCount = attention.data?.total ?? 0;
  const pendingBusinesses = attention.data?.businesses ?? 0;
  const pendingReviews = attention.data?.reviews ?? 0;
  const activeQuotes = attention.data?.quotes ?? 0;

  useEffect(() => {
    setNavOpen(false);
    setAttentionOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  useEffect(() => {
    if (!attentionOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAttentionOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attentionOpen]);

  if (!ready) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center text-brand-600">
        <Spinner />
      </div>
    );
  }
  if (!user) return <Navigate to={loginPath(returnPath(location))} replace />;
  if (!canUseDashboard(user)) return <Navigate to="/" replace />;

  // Goldsmiths get a stripped-down shell with one page and no sidebar.
  const minimal = user.role === "goldsmith";
  if (minimal && location.pathname !== "/admin/gold-prices") {
    return <Navigate to="/admin/gold-prices" replace />;
  }

  const navItems = NAV.filter((item) => {
    if (item.superadminOnly && user.role !== "superadmin") return false;
    if (item.permission && user.role !== "superadmin" && !user.permissions.includes(item.permission)) {
      return false;
    }
    return true;
  });
  const current =
    navItems.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    ) ?? navItems[0];
  const title = minimal ? "قیمت طلا" : current?.label;

  return (
    <div className="admin-shell flex h-[100dvh] w-full overflow-hidden bg-slate-100">
      {!minimal && navOpen && (
        <button
          type="button"
          aria-label="بستن منو"
          onClick={() => setNavOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {!minimal && (
      <aside
        id="admin-nav"
        className={cn(
          "fixed inset-y-0 right-0 z-40 flex w-72 max-w-[85vw] flex-col border-l border-slate-200 bg-white transition-transform duration-200",
          navOpen ? "translate-x-0" : "translate-x-full",
          "lg:static lg:z-auto lg:w-60 lg:max-w-none lg:shrink-0 lg:translate-x-0",
        )}
      >
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-slate-100 px-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-600 text-xs font-black text-white">
            N
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-black text-slate-900">پنل مدیریت نومکس</p>
            <p className="text-[11px] text-slate-400">مدیریت بازار محلی</p>
          </div>
          <button
            type="button"
            onClick={() => setNavOpen(false)}
            aria-label="بستن منو"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-50 lg:hidden"
          >
            <TablerIcon name="x" className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
          {navItems.map((item) => {
            const pending =
              item.to === "/admin/businesses"
                ? pendingBusinesses
                : item.to === "/admin/reviews"
                  ? pendingReviews
                  : 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setNavOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] transition-colors",
                    isActive
                      ? "bg-brand-50 font-bold text-brand-700"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                  )
                }
              >
                <TablerIcon name={item.icon} className="h-4 w-4 shrink-0" />
                {item.label}
                {pending > 0 && (
                  <span className="ms-auto rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                    {pending > 99 ? "۹۹+" : fa(pending)}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
      </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-4 lg:gap-3 lg:px-5">
          <div className="flex min-w-0 items-center gap-2">
            {!minimal && (
              <button
                type="button"
                onClick={() => setNavOpen(true)}
                aria-label="باز کردن منو"
                aria-expanded={navOpen}
                aria-controls="admin-nav"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 lg:hidden"
              >
                <TablerIcon name="menu-2" className="h-5 w-5" />
              </button>
            )}
            <div className="min-w-0">
              <p className="text-[10px] text-slate-400">
                {minimal ? "پنل نومکس" : "مدیریت"}
              </p>
              <h1 className="truncate text-sm font-black text-slate-900">{title}</h1>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              to="/"
              className="inline-flex h-9 items-center rounded-xl border border-slate-200 px-2 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 sm:px-3 sm:text-xs"
            >
              مشاهده سایت
            </Link>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setLogoutOpen(true)}
            >
              خروج
            </Button>
            {!minimal && (
              <>
            <span className="mx-1 hidden h-6 w-px bg-slate-200 lg:block" aria-hidden />
            <div className="relative">
              <button
                type="button"
                onClick={() => setAttentionOpen((open) => !open)}
                aria-expanded={attentionOpen}
                aria-haspopup="menu"
                title={
                  attentionCount > 0
                    ? `${fa(attentionCount)} کار در انتظار بررسی`
                    : "کارهای در انتظار بررسی"
                }
                aria-label={
                  attentionCount > 0
                    ? `${fa(attentionCount)} کار در انتظار بررسی`
                    : "کارهای در انتظار بررسی"
                }
                className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
              >
                <TablerIcon name="user" className="h-4 w-4" />
                {attentionCount > 0 && (
                  <span className="absolute -left-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold leading-none text-white">
                    {attentionCount > 99 ? "۹۹+" : fa(attentionCount)}
                  </span>
                )}
              </button>

              {attentionOpen && (
                <>
                  <button
                    type="button"
                    aria-label="بستن فهرست کارها"
                    tabIndex={-1}
                    onClick={() => setAttentionOpen(false)}
                    className="fixed inset-0 z-40 cursor-default"
                  />
                  <div
                    role="menu"
                    className="absolute left-0 top-11 z-50 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
                  >
                    <p className="border-b border-slate-100 px-3 py-2 text-[11px] font-medium text-slate-400">
                      کارهای در انتظار بررسی
                    </p>
                    <Link
                      to="/admin/businesses?status=pending"
                      role="menuitem"
                      onClick={() => setAttentionOpen(false)}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <span>کسب‌وکارها</span>
                      <span
                        className={cn(
                          "min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold leading-none",
                          pendingBusinesses > 0
                            ? "bg-rose-600 text-white"
                            : "bg-slate-100 text-slate-500",
                        )}
                      >
                        {fa(pendingBusinesses)}
                      </span>
                    </Link>
                    <Link
                      to="/admin/reviews?status=pending"
                      role="menuitem"
                      onClick={() => setAttentionOpen(false)}
                      className="flex items-center justify-between gap-3 border-t border-slate-100 px-3 py-2.5 text-xs text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <span>نظرات</span>
                      <span
                        className={cn(
                          "min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold leading-none",
                          pendingReviews > 0
                            ? "bg-rose-600 text-white"
                            : "bg-slate-100 text-slate-500",
                        )}
                      >
                        {fa(pendingReviews)}
                      </span>
                    </Link>
                    <Link
                      to="/admin/quotes?status=active"
                      role="menuitem"
                      onClick={() => setAttentionOpen(false)}
                      className="flex items-center justify-between gap-3 border-t border-slate-100 px-3 py-2.5 text-xs text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <span>استعلام‌های فعال</span>
                      <span
                        className={cn(
                          "min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold leading-none",
                          activeQuotes > 0
                            ? "bg-rose-600 text-white"
                            : "bg-slate-100 text-slate-500",
                        )}
                      >
                        {fa(activeQuotes)}
                      </span>
                    </Link>
                  </div>
                </>
              )}
            </div>
              </>
            )}
            <div className="min-w-0 text-xs font-bold text-slate-800">
              <p className="max-w-24 truncate sm:max-w-40">{user.full_name || formatPhone(user.phone)}</p>
            </div>
            <span className="hidden sm:inline-flex">
              <RoleBadge role={user.role} label={ROLE_LABELS[user.role]} />
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "تغییر به حالت روشن" : "تغییر به حالت تاریک"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              {theme === "dark" ? (
                <SunIcon className="h-4 w-4 text-amber-500" />
              ) : (
                <MoonIcon className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6">
          <div className={minimal ? "mx-auto w-full max-w-2xl" : undefined}>
            <Outlet />
          </div>
        </main>
      </div>

      <LocationPermissionSheet />

      <ConfirmSheet
        open={logoutOpen}
        title="خروج از حساب"
        description="آیا از حساب خود خارج می‌شوید؟ برای استفاده دوباره باید وارد شوید."
        confirmLabel="خروج"
        tone="rose"
        onClose={() => setLogoutOpen(false)}
        onConfirm={async () => {
          setLogoutOpen(false);
          await logout();
          navigate("/login", { replace: true });
        }}
      />
    </div>
  );
}
