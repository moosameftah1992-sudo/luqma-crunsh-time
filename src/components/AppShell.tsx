"use client";
import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LuqmaLogo } from "./LuqmaLogo";
import { useLocale } from "./LocaleProvider";
import { CurrencyCode } from "@/lib/currency";
import { LayoutDashboard, Building2, CreditCard, BarChart3, PlugZap, ChefHat, Smartphone, Globe, ShieldCheck, RefreshCw, LogOut } from "lucide-react";

interface RestaurantOption {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  crNumber?: string;
  logoUrl?: string | null;
}

interface ActiveUser {
  username: string;
  role: string;
  isProtectedSuperAdmin: boolean;
  restaurantId?: number | null;
  activeRestaurantId?: number | null;
  schemaName?: string;
  restaurantNameAr?: string;
  restaurantNameEn?: string;
  restaurantCrNumber?: string;
  restaurantLogoUrl?: string | null;
  branchNameAr?: string;
  branchNameEn?: string;
  allRestaurants?: RestaurantOption[];
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { locale, toggleLocale, currency, setCurrency, t, isAr } = useLocale();
  const [syncing, setSyncing] = useState(false);
  const [lastSyncText, setLastSyncText] = useState("15m Auto");
  const [activeUser, setActiveUser] = useState<ActiveUser | null>(null);
  const [switchingRest, setSwitchingRest] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  const loadMe = useCallback(() => {
    fetch("/api/auth/me")
      .then(async (r) => {
        if (r.status === 401) {
          await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
          router.push("/login");
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then((d) => { if (d?.user) setActiveUser(d.user); })
      .catch(() => {});
  }, [router]);

  useEffect(() => {
    loadMe();
    const handler = () => loadMe();
    window.addEventListener("luqma:restaurant-updated", handler);
    return () => window.removeEventListener("luqma:restaurant-updated", handler);
  }, [loadMe]);

  const isSuper = Boolean(activeUser && (activeUser.role === "SUPER_ADMIN" || activeUser.isProtectedSuperAdmin));
  const hasActiveRest = Boolean(activeUser?.activeRestaurantId);

  const navItems = [
    { href: "/", label: t.opsPortal, icon: LayoutDashboard },
    { href: "/enterprise", label: t.enterprisePortal, icon: Building2 },
    ...(activeUser?.role === "SUPER_ADMIN" || activeUser?.role === "CORPORATE_ADMIN"
      ? [{ href: "/billing", label: t.billingPortal, icon: CreditCard }]
      : []),
    { href: "/pos", label: t.posPortal, icon: PlugZap },
    { href: "/insights", label: t.insightsPortal, icon: BarChart3 },
    { href: "/kds", label: t.kdsPortal, icon: ChefHat },
    { href: "/mobile", label: t.mobilePortal, icon: Smartphone },
  ];

  async function handleSwitchRestaurant(nextRestId: number) {
    if (!nextRestId) return;
    setSwitchingRest(true);
    try {
      const res = await fetch("/api/auth/switch-restaurant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: nextRestId }),
      });
      if (res.ok) {
        window.location.reload();
      }
    } finally {
      setSwitchingRest(false);
    }
  }

  async function handleManualPosSync() {
    setSyncing(true);
    try {
      await fetch("/api/pos/sync/1", { method: "POST" });
      setLastSyncText(isAr ? "تمت المزامنة الآن" : "Synced just now");
    } finally {
      setTimeout(() => setSyncing(false), 450);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <Link href="/">
            <LuqmaLogo
              variant="header"
              customLogoUrl={hasActiveRest ? activeUser?.restaurantLogoUrl : undefined}
              customTitleAr={hasActiveRest ? activeUser?.restaurantNameAr : undefined}
              customTitleEn={hasActiveRest ? activeUser?.restaurantNameEn : undefined}
              customSubtitleAr={
                hasActiveRest
                  ? activeUser?.restaurantCrNumber
                    ? `سجل تجاري: ${activeUser.restaurantCrNumber}`
                    : "بيئة المطعم المعزولة"
                  : undefined
              }
              customSubtitleEn={
                hasActiveRest
                  ? activeUser?.restaurantCrNumber
                    ? `CR: ${activeUser.restaurantCrNumber}`
                    : "Isolated Restaurant Tenant"
                  : undefined
              }
            />
          </Link>

          {activeUser && (
            <span className="hidden xl:inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-[#091E36] text-white">
              <ShieldCheck className="w-3.5 h-3.5 text-[#F59500]" />
              {activeUser.username} · {isAr ? activeUser.restaurantNameAr : activeUser.restaurantNameEn}
            </span>
          )}

          {isSuper && activeUser?.allRestaurants && activeUser.allRestaurants.length > 0 && (
            <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-1 text-xs">
              <Building2 className="w-3.5 h-3.5 text-amber-800 shrink-0" />
              <span className="font-bold text-amber-900 hidden sm:inline">
                {isAr ? "المطعم النشط:" : "Active Tenant:"}
              </span>
              <select
                disabled={switchingRest}
                value={activeUser.activeRestaurantId || ""}
                onChange={(e) => handleSwitchRestaurant(Number(e.target.value))}
                className="bg-transparent font-extrabold text-[#091E36] outline-none cursor-pointer"
              >
                {activeUser.allRestaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {isAr ? r.nameAr : r.nameEn} {r.crNumber ? `(${r.crNumber})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <select value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)} className="text-xs font-bold border border-slate-200 rounded-lg px-2 py-1.5 bg-slate-50 text-[#091E36]">
            <option value="BHD">BHD (0.000)</option><option value="SAR">SAR (0.00)</option><option value="AED">AED (0.00)</option>
            <option value="QAR">QAR (0.00)</option><option value="KWD">KWD (0.000)</option><option value="USD">USD (0.00)</option>
          </select>

          <button onClick={handleManualPosSync} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#009B4D] text-white hover:bg-emerald-700 transition">
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            {t.syncPosNow} <span className="opacity-80 text-[10px]">({lastSyncText})</span>
          </button>

          <button onClick={toggleLocale} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#091E36] hover:bg-slate-50">
            <Globe className="w-3.5 h-3.5 text-[#F59500]" />
            {locale === "ar" ? "English" : "العربية"}
          </button>

          <button onClick={handleLogout} className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600" title="Sign Out">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex flex-1">
        <aside className="no-print w-64 hidden lg:flex flex-col bg-[#091E36] text-slate-200 p-4 gap-1.5 shrink-0">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link key={item.href} href={item.href} className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition ${active ? "bg-[#009B4D] text-white shadow-sm" : "hover:bg-white/10 text-slate-300"}`}>
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          {activeUser && (
            <div className="mt-auto p-3 rounded-xl bg-white/5 border border-white/10 text-xs space-y-2">
              {hasActiveRest && activeUser.restaurantLogoUrl && (
                <img
                  src={activeUser.restaurantLogoUrl}
                  alt={activeUser.restaurantNameAr || "Restaurant Logo"}
                  className="w-12 h-12 rounded-lg object-contain bg-white p-1"
                />
              )}
              <div className="font-bold text-white">
                {isAr ? activeUser.restaurantNameAr : activeUser.restaurantNameEn}
              </div>
              {activeUser.restaurantCrNumber && (
                <div className="text-amber-300 text-[11px] font-semibold">
                  {isAr ? `س.ت: ${activeUser.restaurantCrNumber}` : `CR: ${activeUser.restaurantCrNumber}`}
                </div>
              )}
              <div className="text-slate-300">
                {isAr ? activeUser.branchNameAr : activeUser.branchNameEn}
              </div>
              {activeUser.schemaName && (
                <div className="text-emerald-300 text-[10px] font-mono truncate" title={activeUser.schemaName}>
                  DB: {activeUser.schemaName}
                </div>
              )}
            </div>
          )}
        </aside>
        <main className="flex-1 p-4 lg:p-6 overflow-x-hidden">{children}</main>
      </div>
    </div>
  );
}
