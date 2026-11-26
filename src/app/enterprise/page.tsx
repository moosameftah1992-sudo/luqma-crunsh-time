"use client";
import React, { useState, useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { useLocale } from "@/components/LocaleProvider";
import { formatCurrency } from "@/lib/currency";
import { computeIngredientLineCostBhd } from "@/lib/units";
import * as XLSX from "xlsx";
import { ShieldCheck, Lock, Plus, Building2, Package, Utensils, Users, ScrollText, SlidersHorizontal, KeyRound, X, BookOpen, Upload, Download } from "lucide-react";
import { ReportExportBar } from "@/components/ReportExportBar";
import { exportToExcel, exportToPdfReport } from "@/lib/export-reports";

type PermissionsMap = {
  canViewUnitCost: boolean; canViewBookQtyInCount: boolean; canApprovePO: boolean;
  canPostPeriod: boolean; canBulkPost: boolean; canOverrideAlerts: boolean;
  canManageUsers: boolean; canManageRestaurants: boolean; canManageBilling: boolean; canManagePOS: boolean;
};

const DEFAULT_PERMS: PermissionsMap = {
  canViewUnitCost: true, canViewBookQtyInCount: false, canApprovePO: true,
  canPostPeriod: false, canBulkPost: false, canOverrideAlerts: false,
  canManageUsers: false, canManageRestaurants: false, canManageBilling: false, canManagePOS: true,
};

const PERMISSION_LABELS: { key: keyof PermissionsMap; ar: string; en: string }[] = [
  { key: "canViewUnitCost", ar: "عرض تكلفة الوحدة", en: "View Unit Cost" },
  { key: "canViewBookQtyInCount", ar: "عرض الرصيد الدفتري بالجرد", en: "View Book Qty" },
  { key: "canApprovePO", ar: "اعتماد أوامر الشراء", en: "Approve POs" },
  { key: "canPostPeriod", ar: "إغلاق الفترة (Post-Up)", en: "Post Period" },
  { key: "canBulkPost", ar: "الإغلاق الجماعي", en: "Bulk Post-Up" },
  { key: "canOverrideAlerts", ar: "تجاوز تحذيرات الإغلاق", en: "Override Alerts" },
  { key: "canManageUsers", ar: "إدارة المستخدمين", en: "Manage Users" },
  { key: "canManageRestaurants", ar: "إدارة المطاعم والفروع", en: "Manage Restaurants" },
  { key: "canManageBilling", ar: "إدارة الاشتراكات والفوترة", en: "Manage Billing" },
  { key: "canManagePOS", ar: "إدارة ربط نقاط البيع", en: "Manage POS" },
];

interface UserRow { id: number; username: string; role: string; restaurantId: number | null; isProtectedSuperAdmin: boolean; permissions?: PermissionsMap }

export default function LuqmaCentralManagementPage() {
  const { isAr, currency } = useLocale();
  const [tab, setTab] = useState<"hierarchy" | "raw" | "menu" | "recipes" | "rbac" | "audit">("menu");
  const [statusMsg, setStatusMsg] = useState("");
  const [guardError, setGuardError] = useState("");
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [canBranchEditDelete, setCanBranchEditDelete] = useState(false);

  const [data, setData] = useState<{
    restaurants: { id: number; code: string; nameAr: string; nameEn: string; crNumber?: string; logoUrl?: string | null; status: string }[];
    branches: { id: number; restaurantId?: number; nameAr: string; nameEn?: string; governorate: string }[];
    products: { id: number; sku: string; nameAr: string; nameEn: string; inventoryUnit: string; unitCostBhd: string; parLevel: string; storageZone: string }[];
    recipes: { id: number; code: string; nameAr: string; nameEn: string; isSubRecipe: boolean; portionCostBhd: string; sellingPriceBhd: string }[];
    auditLogs: { id: number; actorUsername: string; actionType: string; summaryAr: string; summaryEn: string; createdAt?: string }[];
  }>({ restaurants: [], branches: [], products: [], recipes: [], auditLogs: [] });
  const [recipeIngs, setRecipeIngs] = useState<{ id: number; recipeId: number; productId: number; quantity: string; unit: string }[]>([]);
  const [usersList, setUsersList] = useState<UserRow[]>([]);

  const [restForm, setRestForm] = useState({ nameAr: "", nameEn: "", crNumber: "" });
  const [rawForm, setRawForm] = useState({ nameAr: "", nameEn: "", sku: "", inventoryUnit: "KG", unitCostBhd: "1.500", parLevel: "20", storageZone: "Dry Store" });
  const [menuForm, setMenuForm] = useState({ nameAr: "", nameEn: "", sellingPriceBhd: "2.800" });
  const [recipeForm, setRecipeForm] = useState({ nameAr: "", nameEn: "", sellingPriceBhd: "2.800", isSubRecipe: false });
  const [recipeLines, setRecipeLines] = useState<{ productId: string; quantity: string; unit: string }[]>([
    { productId: "", quantity: "250", unit: "G" },
  ]);
  const [userForm, setUserForm] = useState({ username: "", password: "", fullNameAr: "", role: "BRANCH_MANAGER", restaurantId: "", branchId: "" });
  const [newUserPerms, setNewUserPerms] = useState<PermissionsMap>(DEFAULT_PERMS);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [editPerms, setEditPerms] = useState<PermissionsMap>(DEFAULT_PERMS);

  async function refresh() {
    const meRes = await fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (meRes?.user) {
      setIsPlatformAdmin(meRes.user.role === "SUPER_ADMIN" || meRes.user.isProtectedSuperAdmin);
      setCanBranchEditDelete(meRes.user.role === "BRANCH_MANAGER" || meRes.user.isProtectedSuperAdmin);
    }
    const [ov, us, recRes] = await Promise.all([
      fetch("/api/operations/overview").then((r) => r.json()).catch(() => null),
      fetch("/api/users").then((r) => r.json()).catch(() => null),
      fetch("/api/enterprise/recipes").then((r) => r.json()).catch(() => null),
    ]);
    if (ov?.restaurants) setData(ov);
    if (us?.users) setUsersList(us.users);
    if (recRes?.ingredients) setRecipeIngs(recRes.ingredients);
  }

  useEffect(() => { refresh(); }, []);

  // Live auto-calculated recipe cost from latest purchased raw material prices
  const liveRecipeCostBhd = recipeLines.reduce((sum, l) => {
    const prod = data.products.find((p) => String(p.id) === l.productId);
    if (!prod) return sum;
    return sum + computeIngredientLineCostBhd(Number(l.quantity || 0), l.unit, Number(prod.unitCostBhd), prod.inventoryUnit || "KG");
  }, 0);

  async function createRestaurant(e: React.FormEvent) {
    e.preventDefault();
    setGuardError(""); setStatusMsg("");
    const res = await fetch("/api/enterprise/restaurants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(restForm) });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setGuardError(isAr ? (err.errorAr || err.error || "تعذر إضافة المطعم") : (err.errorEn || err.error || "Failed to add restaurant"));
      return;
    }
    setRestForm({ nameAr: "", nameEn: "", crNumber: "" });
    setStatusMsg(isAr ? "تمت إضافة المطعم بنجاح." : "Restaurant added successfully.");
    refresh();
  }


  async function handleBulkExcelImport(e: React.ChangeEvent<HTMLInputElement>, type: "RAW_MATERIALS" | "MENU_ITEMS") {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      const wb = XLSX.read(evt.target?.result, { type: "binary" });
      const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(wb.Sheets[wb.SheetNames[0]]);
      const res = await fetch("/api/enterprise/import/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, rows }),
      });
      if (res.ok) {
        const j = await res.json();
        setStatusMsg(isAr ? `تم الاستيراد الجماعي بنجاح (${j.importedCount} سجل) مع بقاء الإدخال اليدوي متاحاً.` : `Bulk imported ${j.importedCount} records successfully (manual entry remains available).`);
        refresh();
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = "";
  }

  async function createRawMaterial(e: React.FormEvent) {
    e.preventDefault();
    setGuardError(""); setStatusMsg("");
    const res = await fetch("/api/enterprise/products", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...rawForm, purchaseUnit: rawForm.inventoryUnit, recipeUnit: rawForm.inventoryUnit === "KG" ? "G" : rawForm.inventoryUnit === "L" ? "ML" : "PCS" }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setGuardError(isAr ? (err.errorAr || err.error || "تعذر حفظ المادة الخام") : (err.errorEn || err.error || "Failed to save raw material"));
      return;
    }
    setRawForm({ nameAr: "", nameEn: "", sku: "", inventoryUnit: "KG", unitCostBhd: "1.500", parLevel: "20", storageZone: "Dry Store" });
    setStatusMsg(isAr ? "تمت إضافة المادة الخام وحفظها في قاعدة البيانات بنجاح." : "Raw material saved to database.");
    refresh();
  }

  async function createMenuDish(e: React.FormEvent) {
    e.preventDefault();
    setGuardError(""); setStatusMsg("");
    const res = await fetch("/api/enterprise/recipes", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nameAr: menuForm.nameAr, nameEn: menuForm.nameEn || menuForm.nameAr, sellingPriceBhd: menuForm.sellingPriceBhd, portionCostBhd: 0, isSubRecipe: false, ingredients: [] }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setGuardError(isAr ? (err.errorAr || err.error || "تعذر حفظ الطبق") : (err.errorEn || err.error || "Failed to save menu dish"));
      return;
    }
    setMenuForm({ nameAr: "", nameEn: "", sellingPriceBhd: "2.800" });
    setStatusMsg(isAr ? "تمت إضافة الطبق لقائمة الطعام وحفظه في قاعدة البيانات." : "Dish saved to menu.");
    refresh();
  }

  async function createFullRecipe(e: React.FormEvent) {
    e.preventDefault();
    setGuardError(""); setStatusMsg("");
    const validIngs = recipeLines
      .filter((l) => l.productId && Number(l.quantity) > 0)
      .map((l) => ({ productId: Number(l.productId), quantity: Number(l.quantity), unit: l.unit }));
    const res = await fetch("/api/enterprise/recipes", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...recipeForm, ingredients: validIngs }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setGuardError(isAr ? (err.errorAr || err.error || "تعذر حفظ الوصفة") : (err.errorEn || err.error || "Failed to save recipe"));
      return;
    }
    setRecipeForm({ nameAr: "", nameEn: "", sellingPriceBhd: "2.800", isSubRecipe: false });
    setRecipeLines([{ productId: "", quantity: "250", unit: "G" }]);
    setStatusMsg(isAr ? "تم حفظ الطبق ومكونات الوصفة وحساب التكلفة تلقائياً من أسعار المشتريات." : "Dish & recipe saved with auto-calculated cost from purchases.");
    refresh();
  }

  async function createLoginAccount(e: React.FormEvent) {
    e.preventDefault();
    setGuardError("");
    setStatusMsg("");
    const res = await fetch("/api/users", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...userForm,
        restaurantId: userForm.role === "SUPER_ADMIN" ? null : Number(userForm.restaurantId),
        branchIds: userForm.role === "SUPER_ADMIN" ? [] : (userForm.branchId ? [Number(userForm.branchId)] : []),
        fullNameEn: userForm.username,
        permissions: newUserPerms,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setGuardError(isAr ? (err.errorAr || err.error) : (err.errorEn || err.error));
      return;
    }
    setStatusMsg(isAr ? "تم إنشاء حساب الدخول بنجاح." : "Login account created.");
    setUserForm({ username: "", password: "", fullNameAr: "", role: "BRANCH_MANAGER", restaurantId: "", branchId: "" });
    refresh();
  }

  async function resetUserPassword(u: UserRow) {
    const np = prompt(isAr ? `أدخل كلمة المرور الجديدة للحساب (${u.username}):` : `Enter new password for (${u.username}):`);
    if (!np || np.trim().length < 4) return;
    const res = await fetch(`/api/users/${u.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ newPassword: np.trim() }) });
    if (res.ok) {
      setStatusMsg(isAr ? `تم تغيير كلمة مرور (${u.username}) بنجاح.` : `Password updated for (${u.username}).`);
      refresh();
    }
  }

  async function saveEditedPermissions() {
    if (!editingUser) return;
    await fetch(`/api/users/${editingUser.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ permissions: editPerms }) });
    setEditingUser(null);
    refresh();
  }

  async function deleteUserAccount(id: number) {
    setGuardError("");
    const res = await fetch(`/api/users/${id}`, { method: "DELETE" });
    if (res.status === 403) {
      const json = await res.json();
      setGuardError(isAr ? json.errorAr : json.errorEn);
    } else refresh();
  }

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-xl font-bold text-[#091E36]">
          {isAr ? "لقمة - الإدارة المركزية" : "Luqma Central Management"}
        </h1>
        <ReportExportBar
          onExportExcel={() => exportToExcel("luqma-central-data", [{ sheetName: "Raw Materials", rows: data.products }, { sheetName: "Menu & Recipes", rows: data.recipes }, { sheetName: "Audit Logs", rows: data.auditLogs }], isAr)}
          onExportPdf={() => exportToPdfReport({ titleAr: "تقرير قائمة الطعام والوصفات وسجل التدقيق", titleEn: "Menu, Recipes & Audit Log Report", isAr, currency, columns: [{ key: "code", label: "Code" }, { key: isAr ? "nameAr" : "nameEn", label: isAr ? "الطبق" : "Dish" }, { key: "portionCostBhd", label: isAr ? "التكلفة التلقائية" : "Auto Cost" }, { key: "sellingPriceBhd", label: isAr ? "سعر البيع" : "Selling Price" }], rows: data.recipes })}
        />
      </div>

      {statusMsg && <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#009B4D]">{statusMsg}</div>}
      {guardError && <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-bold text-red-700">{guardError}</div>}

      <div className="flex flex-wrap gap-2 mb-5">
        {[
          { id: "hierarchy", ar: "المطاعم والفروع", en: "Restaurants & Branches", icon: Building2 },
          { id: "raw", ar: "المواد الخام والمخزون", en: "Raw Materials", icon: Package },
          { id: "menu", ar: "قائمة الطعام (المنتجات)", en: "Menu Items", icon: BookOpen },
          { id: "recipes", ar: "وصفات ومكونات الأطباق", en: "Dish Recipes", icon: Utensils },
          { id: "rbac", ar: "حسابات الدخول والصلاحيات", en: "Login Accounts", icon: Users },
          { id: "audit", ar: "سجل التدقيق", en: "Audit Logs", icon: ScrollText },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setTab(t.id as typeof tab)} className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border ${tab === t.id ? "bg-[#091E36] text-white" : "bg-white"}`}>
              <Icon className="w-3.5 h-3.5" /> {isAr ? t.ar : t.en}
            </button>
          );
        })}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
        {/* TAB 1: HIERARCHY */}
        {tab === "hierarchy" && (
          <>
            {isPlatformAdmin && (
              <form onSubmit={createRestaurant} className="p-4 rounded-xl border bg-slate-50 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs items-end">
                <div>
                  <label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم المطعم (عربي)" : "Restaurant Name (AR)"}</label>
                  <input required value={restForm.nameAr} onChange={(e) => setRestForm({ ...restForm, nameAr: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم المطعم (إنجليزي)" : "Restaurant Name (EN)"}</label>
                  <input required value={restForm.nameEn} onChange={(e) => setRestForm({ ...restForm, nameEn: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-slate-600">{isAr ? "رقم السجل التجاري (CR)" : "CR Number"}</label>
                  <input value={restForm.crNumber} onChange={(e) => setRestForm({ ...restForm, crNumber: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" />
                </div>
                <button type="submit" className="h-[38px] inline-flex items-center justify-center gap-1 rounded-lg bg-[#009B4D] text-white font-bold"><Plus className="w-4 h-4" /> {isAr ? "إضافة مطعم" : "Add Restaurant"}</button>
              </form>
            )}
            <div className="space-y-4 text-xs">
              <div className="font-bold text-sm text-[#091E36]">{isAr ? "المطاعم المسجلة" : "Registered Restaurants"} ({data.restaurants.length})</div>
              {data.restaurants.length === 0 ? (
                <div className="p-4 rounded-xl border bg-slate-50 text-slate-500 text-center">{isAr ? "لا توجد مطاعم مسجلة حالياً." : "No restaurants found."}</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {data.restaurants.map((r) => (
                    <div key={r.id} className="p-3.5 rounded-xl border bg-slate-50 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {r.logoUrl ? (
                          <img src={r.logoUrl} alt={r.nameAr} className="w-12 h-12 rounded-xl object-contain border bg-white p-1" />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-[#091E36] text-white flex items-center justify-center font-bold text-base">
                            {(isAr ? r.nameAr : r.nameEn).charAt(0)}
                          </div>
                        )}
                        <div>
                          <div className="font-bold text-[#091E36]">{isAr ? r.nameAr : r.nameEn}</div>
                          <div className="text-slate-600 font-semibold mt-0.5">
                            {isAr ? `س.ت: ${r.crNumber || "—"}` : `CR: ${r.crNumber || "—"}`}
                          </div>
                          <div className="text-slate-400 text-[11px]">{r.code} · {r.status}</div>
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#091E36] text-white font-bold cursor-pointer hover:bg-slate-800 shrink-0">
                        <Upload className="w-3 h-3 text-[#F59500]" />
                        <span>{isAr ? "رفع الشعار" : "Logo"}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const dataUrl = await new Promise<string>((resolve, reject) => {
                              const reader = new FileReader();
                              reader.onload = () => {
                                const img = new Image();
                                img.onload = () => {
                                  const maxDim = 320;
                                  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                                  const canvas = document.createElement("canvas");
                                  canvas.width = Math.round(img.width * scale);
                                  canvas.height = Math.round(img.height * scale);
                                  const ctx = canvas.getContext("2d");
                                  if (!ctx) return resolve(String(reader.result));
                                  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                                  resolve(canvas.toDataURL("image/png", 0.9));
                                };
                                img.onerror = reject;
                                img.src = String(reader.result);
                              };
                              reader.onerror = reject;
                              reader.readAsDataURL(file);
                            });
                            const res = await fetch("/api/enterprise/restaurants", {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ restaurantId: r.id, logoUrl: dataUrl }),
                            });
                            if (res.ok) {
                              window.dispatchEvent(new Event("luqma:restaurant-updated"));
                              setStatusMsg(isAr ? "تم رفع شعار المطعم بنجاح." : "Restaurant logo uploaded.");
                              refresh();
                            }
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              )}
              <div className="font-bold text-sm text-[#091E36] pt-2 border-t">{isAr ? "الفروع والمطابخ المركزية" : "Branches & Commissaries"} ({data.branches.length})</div>
              {data.branches.length === 0 ? (
                <div className="p-4 rounded-xl border bg-slate-50 text-slate-500 text-center">{isAr ? "لا توجد فروع مسجلة حالياً." : "No branches found."}</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {data.branches.map((b) => (
                    <div key={b.id} className="p-3 rounded-xl border bg-white">
                      <div className="font-bold text-[#091E36]">{isAr ? b.nameAr : (b.nameEn || b.nameAr)}</div>
                      <div className="text-slate-500 mt-1">{b.governorate}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* TAB 2: RAW MATERIALS (MANUAL ENTRY + BULK EXCEL IMPORT) */}
        {tab === "raw" && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap justify-between items-center gap-2 p-3 rounded-xl bg-emerald-50/50 border border-emerald-200">
              <span className="font-bold text-[#091E36]">{isAr ? "استيراد جماعي للمواد الخام من Excel (مع بقاء الإدخال اليدوي أدناه):" : "Bulk Excel Import for Raw Materials (Manual entry stays below):"}</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => exportToExcel("luqma-raw-materials-template", [{ sheetName: "RawMaterials", rows: [{ sku: "PRD-001", nameAr: "صدور دجاج", nameEn: "Chicken Breast", inventoryUnit: "KG", unitCostBhd: 1.85, parLevel: 40, storageZone: "Walk-in Chiller" }] }], isAr)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border bg-white font-bold">
                  <Download className="w-3.5 h-3.5 text-[#091E36]" /> {isAr ? "تحميل قالب Excel" : "Download Template"}
                </button>
                <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#091E36] text-white font-bold cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#F59500]" /> {isAr ? "رفع ملف Excel / CSV" : "Upload Excel / CSV"}
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => handleBulkExcelImport(e, "RAW_MATERIALS")} className="hidden" />
                </label>
              </div>
            </div>
            <form onSubmit={createRawMaterial} className="p-4 rounded-xl border bg-slate-50 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم المادة الخام (عربي)" : "Raw Material (AR)"}</label>
                <input required value={rawForm.nameAr} onChange={(e) => setRawForm({ ...rawForm, nameAr: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم المادة الخام (إنجليزي)" : "Raw Material (EN)"}</label>
                <input required value={rawForm.nameEn} onChange={(e) => setRawForm({ ...rawForm, nameEn: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "الكود (SKU)" : "SKU Code"}</label>
                <input required value={rawForm.sku} onChange={(e) => setRawForm({ ...rawForm, sku: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "وحدة القياس الأساسية" : "Base Unit"}</label>
                <select value={rawForm.inventoryUnit} onChange={(e) => setRawForm({ ...rawForm, inventoryUnit: e.target.value })} className="w-full border rounded-lg px-2 py-2 bg-white font-bold">
                  <option value="KG">KG (كيلو)</option>
                  <option value="L">L (لتر)</option>
                  <option value="PCS">PCS (حبة)</option>
                  <option value="BOX">BOX (كرتون)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "سعر الوحدة (يُحدّث من المشتريات)" : "Unit Cost (Auto from POs)"}</label>
                <input required type="number" step="0.001" value={rawForm.unitCostBhd} onChange={(e) => setRawForm({ ...rawForm, unitCostBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" />
              </div>
              <button type="submit" className="h-[38px] rounded-lg bg-[#009B4D] text-white font-bold">+ {isAr ? "إضافة مادة خام" : "Add Material"}</button>
            </form>

            <table className="w-full text-xs text-right tabular-nums">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-2">SKU</th>
                  <th className="p-2">{isAr ? "المادة الخام" : "Raw Material"}</th>
                  <th className="p-2">{isAr ? "الوحدة" : "Unit"}</th>
                  <th className="p-2">{isAr ? "آخر سعر شراء (BHD)" : "Latest Purchase Cost"}</th>
                  <th className="p-2">{isAr ? "الحد الأدنى (Par)" : "Par Level"}</th>
                  {canBranchEditDelete && <th className="p-2">{isAr ? "تعديل / حذف" : "Edit / Delete"}</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.products.map((p) => (
                  <tr key={p.id}>
                    <td className="p-2 font-mono">{p.sku}</td>
                    <td className="p-2 font-bold">{isAr ? p.nameAr : p.nameEn}</td>
                    <td className="p-2 font-bold">{p.inventoryUnit || "KG"}</td>
                    <td className="p-2 font-bold text-[#009B4D]">{formatCurrency(p.unitCostBhd, currency)}</td>
                    <td className="p-2">{p.parLevel}</td>
                    {canBranchEditDelete && (
                      <td className="p-2 flex gap-1.5">
                        <button onClick={async () => { const c = prompt(isAr ? "تعديل سعر الوحدة (BHD):" : "Edit Unit Cost:", p.unitCostBhd); if (c) { await fetch(`/api/enterprise/products/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ unitCostBhd: c }) }); refresh(); } }} className="px-2 py-0.5 rounded bg-[#091E36] text-white font-bold">{isAr ? "تعديل" : "Edit"}</button>
                        <button onClick={async () => { await fetch(`/api/enterprise/products/${p.id}`, { method: "DELETE" }); refresh(); }} className="px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold">{isAr ? "حذف" : "Delete"}</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 3: MENU ITEMS (MANUAL ENTRY + BULK EXCEL IMPORT) */}
        {tab === "menu" && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap justify-between items-center gap-2 p-3 rounded-xl bg-emerald-50/50 border border-emerald-200">
              <span className="font-bold text-[#091E36]">{isAr ? "استيراد جماعي لقائمة الطعام من Excel (مع بقاء الإدخال اليدوي أدناه):" : "Bulk Excel Import for Menu Items (Manual entry stays below):"}</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => exportToExcel("luqma-menu-template", [{ sheetName: "MenuItems", rows: [{ code: "DISH-001", nameAr: "وجبة دجاج مشوي", nameEn: "Grilled Chicken Platter", sellingPriceBhd: 2.8 }] }], isAr)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border bg-white font-bold">
                  <Download className="w-3.5 h-3.5 text-[#091E36]" /> {isAr ? "تحميل قالب Excel" : "Download Template"}
                </button>
                <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#091E36] text-white font-bold cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#F59500]" /> {isAr ? "رفع ملف Excel / CSV" : "Upload Excel / CSV"}
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => handleBulkExcelImport(e, "MENU_ITEMS")} className="hidden" />
                </label>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 font-semibold">
              {isAr
                ? "قائمة الطعام بالكامل: أدخل اسم الطبق وسعر البيع هنا، أما التكلفة ونسبة تكلفة الطعام فتُحسبان تلقائياً من مكونات الوصفة وأسعار المشتريات."
                : "Full Restaurant Menu: Enter Dish Name & Selling Price here. Cost & Food Cost % are calculated automatically from its Recipe & latest Purchase prices."}
            </div>

            <form onSubmit={createMenuDish} className="p-4 rounded-xl border bg-slate-50 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم الطبق (عربي)" : "Dish Name (AR)"}</label>
                <input required value={menuForm.nameAr} onChange={(e) => setMenuForm({ ...menuForm, nameAr: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم الطبق (إنجليزي)" : "Dish Name (EN)"}</label>
                <input required value={menuForm.nameEn} onChange={(e) => setMenuForm({ ...menuForm, nameEn: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "سعر البيع للزبون (BHD)" : "Selling Price (BHD)"}</label>
                <input required type="number" step="0.001" value={menuForm.sellingPriceBhd} onChange={(e) => setMenuForm({ ...menuForm, sellingPriceBhd: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" />
              </div>
              <button type="submit" className="h-[38px] rounded-lg bg-[#009B4D] text-white font-bold">+ {isAr ? "إضافة طبق للقائمة" : "Add Menu Dish"}</button>
            </form>

            <table className="w-full text-xs text-right tabular-nums">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-2">{isAr ? "الكود" : "Code"}</th>
                  <th className="p-2">{isAr ? "اسم الطبق (قائمة الطعام)" : "Menu Dish"}</th>
                  <th className="p-2">{isAr ? "سعر البيع" : "Selling Price"}</th>
                  <th className="p-2">{isAr ? "التكلفة التلقائية (من الوصفة)" : "Auto Cost (from Recipe)"}</th>
                  <th className="p-2">{isAr ? "نسبة التكلفة %" : "Food Cost %"}</th>
                  {canBranchEditDelete && <th className="p-2">{isAr ? "تعديل / حذف" : "Edit / Delete"}</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.recipes.filter((r) => !r.isSubRecipe).map((r) => {
                  const sp = Number(r.sellingPriceBhd || 0);
                  const cost = Number(r.portionCostBhd || 0);
                  const fcPct = sp > 0 ? ((cost / sp) * 100).toFixed(1) : "0.0";
                  return (
                    <tr key={r.id}>
                      <td className="p-2.5 font-mono">{r.code}</td>
                      <td className="p-2.5 font-bold text-[#091E36]">{isAr ? r.nameAr : r.nameEn}</td>
                      <td className="p-2.5 font-bold text-[#009B4D]">{formatCurrency(sp, currency)}</td>
                      <td className="p-2.5 font-bold text-[#091E36]">{formatCurrency(cost, currency)}</td>
                      <td className="p-2.5 font-bold text-[#F59500]">{fcPct}%</td>
                      {canBranchEditDelete && (
                        <td className="p-2.5 flex gap-1.5">
                          <button onClick={async () => { const nsp = prompt(isAr ? "سعر البيع الجديد (BHD):" : "New Selling Price:", r.sellingPriceBhd); if (nsp) { await fetch(`/api/enterprise/recipes/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sellingPriceBhd: nsp }) }); refresh(); } }} className="px-2 py-0.5 rounded bg-[#091E36] text-white font-bold">{isAr ? "تعديل السعر" : "Edit Price"}</button>
                          <button onClick={async () => { await fetch(`/api/enterprise/recipes/${r.id}`, { method: "DELETE" }); refresh(); }} className="px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold">{isAr ? "حذف" : "Delete"}</button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 4: DISH RECIPE BUILDER (DISH NAME + INGREDIENTS WITH G/KG/ML/L/PCS + LIVE COST FROM PURCHASES) */}
        {tab === "recipes" && (
          <div className="space-y-5 text-xs">
            <form onSubmit={createFullRecipe} className="p-4 rounded-xl border bg-slate-50 space-y-4">
              <div className="font-bold text-sm text-[#091E36]">
                {isAr ? "إضافة وصفة لطبق (المكونات والمقاسات وحساب التكلفة تلقائياً من أسعار المشتريات)" : "Create Dish Recipe (Ingredients, Units & Auto-Cost from Purchases)"}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم الطبق / الوصفة (عربي)" : "Dish / Recipe Name (AR)"}</label>
                  <input required value={recipeForm.nameAr} onChange={(e) => setRecipeForm({ ...recipeForm, nameAr: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم الطبق / الوصفة (إنجليزي)" : "Dish / Recipe Name (EN)"}</label>
                  <input required value={recipeForm.nameEn} onChange={(e) => setRecipeForm({ ...recipeForm, nameEn: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-slate-600">{isAr ? "سعر البيع في القائمة (BHD)" : "Menu Selling Price (BHD)"}</label>
                  <input required type="number" step="0.001" value={recipeForm.sellingPriceBhd} onChange={(e) => setRecipeForm({ ...recipeForm, sellingPriceBhd: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-[#091E36]">{isAr ? "مكونات الطبق (يتم سحب السعر تلقائياً من المشتريات):" : "Dish Ingredients (Cost pulled automatically from Purchases):"}</div>
                <div className="hidden md:grid grid-cols-5 gap-2 text-[11px] font-bold text-slate-500 px-1">
                  <span className="col-span-2">{isAr ? "المادة الخام" : "Raw Material"}</span>
                  <span>{isAr ? "الكمية" : "Quantity"}</span>
                  <span>{isAr ? "المقاس / الوحدة" : "Measure Unit"}</span>
                  <span>{isAr ? "التكلفة التلقائية" : "Auto Cost"}</span>
                </div>
                {recipeLines.map((line, idx) => {
                  const prod = data.products.find((p) => String(p.id) === line.productId);
                  const lineCost = prod ? computeIngredientLineCostBhd(Number(line.quantity || 0), line.unit, Number(prod.unitCostBhd), prod.inventoryUnit || "KG") : 0;
                  return (
                    <div key={idx} className="grid grid-cols-1 md:grid-cols-5 gap-2 items-center">
                      <select required value={line.productId} onChange={(e) => setRecipeLines((prev) => prev.map((r, i) => i === idx ? { ...r, productId: e.target.value } : r))} className="border rounded-lg px-2.5 py-2 bg-white md:col-span-2">
                        <option value="">{isAr ? "-- اختر المادة الخام --" : "-- Select Raw Material --"}</option>
                        {data.products.map((p) => <option key={p.id} value={p.id}>{isAr ? p.nameAr : p.nameEn} ({p.unitCostBhd} BHD/{p.inventoryUnit})</option>)}
                      </select>
                      <input required type="number" step="0.01" value={line.quantity} onChange={(e) => setRecipeLines((prev) => prev.map((r, i) => i === idx ? { ...r, quantity: e.target.value } : r))} className="border rounded-lg px-2.5 py-2 bg-white" />
                      <select value={line.unit} onChange={(e) => setRecipeLines((prev) => prev.map((r, i) => i === idx ? { ...r, unit: e.target.value } : r))} className="border rounded-lg px-2 py-2 bg-white font-bold">
                        <option value="G">{isAr ? "غرام (G)" : "Gram (G)"}</option>
                        <option value="KG">{isAr ? "كيلو (KG)" : "Kilogram (KG)"}</option>
                        <option value="ML">{isAr ? "مل (ML)" : "Milliliter (ML)"}</option>
                        <option value="L">{isAr ? "لتر (L)" : "Liter (L)"}</option>
                        <option value="PCS">{isAr ? "بالحبة (PCS)" : "Piece (PCS)"}</option>
                      </select>
                      <div className="flex justify-between items-center px-2 font-bold tabular-nums text-[#009B4D]">
                        <span>{formatCurrency(lineCost, currency)}</span>
                        {recipeLines.length > 1 && <button type="button" onClick={() => setRecipeLines((prev) => prev.filter((_, i) => i !== idx))} className="text-red-600">×</button>}
                      </div>
                    </div>
                  );
                })}
                <div className="flex flex-wrap justify-between items-center pt-2 border-t">
                  <button type="button" onClick={() => setRecipeLines((prev) => [...prev, { productId: "", quantity: "100", unit: "G" }])} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border bg-white font-bold">
                    <Plus className="w-3.5 h-3.5" /> {isAr ? "إضافة مكون آخر للطبق" : "Add Another Ingredient"}
                  </button>
                  <div className="flex items-center gap-4 tabular-nums">
                    <span className="font-bold text-sm text-[#091E36]">{isAr ? "التكلفة التلقائية للطبق:" : "Auto Dish Cost:"} <span className="text-[#009B4D]">{formatCurrency(liveRecipeCostBhd, currency)}</span></span>
                    <button type="submit" className="px-4 py-2 rounded-lg bg-[#009B4D] text-white font-bold">{isAr ? "حفظ الطبق والوصفة" : "Save Dish & Recipe"}</button>
                  </div>
                </div>
              </div>
            </form>

            {/* Saved Recipes & Ingredients Breakdown */}
            <div className="space-y-3">
              {data.recipes.map((r) => {
                const ingsForRecipe = recipeIngs.filter((i) => i.recipeId === r.id);
                return (
                  <div key={r.id} className="p-4 rounded-xl border bg-white space-y-2 tabular-nums">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <span className="font-bold text-sm text-[#091E36]">{isAr ? r.nameAr : r.nameEn} ({r.code})</span>
                      <div className="flex items-center gap-3">
                        <span>{isAr ? "التكلفة التلقائية:" : "Auto Cost:"} <strong className="text-[#009B4D]">{formatCurrency(r.portionCostBhd, currency)}</strong></span>
                        <span>{isAr ? "سعر البيع:" : "Selling:"} <strong>{formatCurrency(r.sellingPriceBhd, currency)}</strong></span>
                        {canBranchEditDelete && (
                          <button onClick={async () => { await fetch(`/api/enterprise/recipes/${r.id}`, { method: "DELETE" }); refresh(); }} className="px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold">{isAr ? "حذف" : "Delete"}</button>
                        )}
                      </div>
                    </div>
                    {ingsForRecipe.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        {ingsForRecipe.map((ig) => {
                          const pr = data.products.find((p) => p.id === ig.productId);
                          return (
                            <span key={ig.id} className="px-2 py-0.5 rounded bg-slate-100 border text-slate-700">
                              {pr ? (isAr ? pr.nameAr : pr.nameEn) : `#${ig.productId}`}: <strong>{Number(ig.quantity)} {ig.unit}</strong>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 5: LOGIN ACCOUNTS & RBAC */}
        {tab === "rbac" && (
          <div className="space-y-5">
            {isPlatformAdmin ? (
              <form onSubmit={createLoginAccount} className="p-4 rounded-xl border bg-slate-50 space-y-3 text-xs">
                <div className="font-bold text-[#091E36] text-sm">{isAr ? "إنشاء حساب دخول جديد (حصري لإدارة منصة لقمة)" : "Create Login Account (Platform Admin Exclusive)"}</div>
                <div className="grid grid-cols-1 md:grid-cols-5 gap-2 items-end">
                  <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم المستخدم" : "Username"}</label><input required value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" /></div>
                  <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "كلمة المرور" : "Password"}</label><input required type="password" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" /></div>
                  <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "الاسم الكامل" : "Full Name"}</label><input required value={userForm.fullNameAr} onChange={(e) => setUserForm({ ...userForm, fullNameAr: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white" /></div>
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "الدور الوظيفي" : "Role"}</label>
                    <select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })} className="w-full border rounded-lg px-2 py-2 bg-white font-bold">
                      <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                      <option value="CORPORATE_ADMIN">CORPORATE_ADMIN</option>
                      <option value="AREA_MANAGER">AREA_MANAGER</option>
                      <option value="BRANCH_MANAGER">BRANCH_MANAGER</option>
                      <option value="KITCHEN_STOCK_STAFF">KITCHEN_STOCK_STAFF</option>
                    </select>
                  </div>
                  <button type="submit" className="h-[38px] rounded-lg bg-[#009B4D] text-white font-bold">+ {isAr ? "إنشاء الحساب" : "Create Account"}</button>
                </div>
                {userForm.role !== "SUPER_ADMIN" && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold mb-1 text-slate-600">{isAr ? "المطعم التابع له الحساب (إجباري)" : "Assigned Restaurant (Required)"}</label>
                      <select required value={userForm.restaurantId} onChange={(e) => setUserForm({ ...userForm, restaurantId: e.target.value, branchId: "" })} className="w-full border rounded-lg px-3 py-2 bg-white font-bold">
                        <option value="">-- {isAr ? "اختر المطعم" : "Select Restaurant"} --</option>
                        {data.restaurants.map((r) => <option key={r.id} value={r.id}>{isAr ? r.nameAr : r.nameEn}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold mb-1 text-slate-600">{isAr ? "الفرع (اختياري)" : "Branch (Optional)"}</label>
                      <select value={userForm.branchId} onChange={(e) => setUserForm({ ...userForm, branchId: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white">
                        <option value="">-- {isAr ? "كل الفروع" : "All Branches"} --</option>
                        {data.branches.filter((b) => !userForm.restaurantId || String(b.restaurantId) === userForm.restaurantId).map((b) => <option key={b.id} value={b.id}>{isAr ? b.nameAr : (b.nameEn || b.nameAr)}</option>)}
                      </select>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 pt-1">
                  {PERMISSION_LABELS.map((p) => (
                    <label key={p.key} className="flex items-center gap-1.5 p-2 rounded-lg bg-white border cursor-pointer">
                      <input type="checkbox" checked={newUserPerms[p.key]} onChange={(e) => setNewUserPerms({ ...newUserPerms, [p.key]: e.target.checked })} className="accent-[#009B4D]" />
                      <span className="font-semibold text-[11px]">{isAr ? p.ar : p.en}</span>
                    </label>
                  ))}
                </div>
              </form>
            ) : (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                {isAr ? "إنشاء حسابات الدخول وتغيير كلمات المرور يتم حصرياً عبر إدارة منصة لقمة." : "Login accounts and password resets are managed exclusively by Luqma Platform Admins."}
              </div>
            )}

            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b"><tr><th className="p-2">{isAr ? "المستخدم" : "Username"}</th><th className="p-2">{isAr ? "الدور" : "Role"}</th>{isPlatformAdmin && <th className="p-2">{isAr ? "التحكم" : "Controls"}</th>}</tr></thead>
              <tbody className="divide-y">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="p-2.5 font-bold">{u.username}</td>
                    <td className="p-2.5">{u.role}</td>
                    {isPlatformAdmin && (
                      <td className="p-2.5 flex flex-wrap gap-1.5">
                        <button onClick={() => resetUserPassword(u)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-100 text-amber-900 font-bold"><KeyRound className="w-3 h-3" /> {isAr ? "تغيير كلمة المرور" : "Reset Password"}</button>
                        {!u.isProtectedSuperAdmin && <button onClick={() => { setEditingUser(u); setEditPerms(u.permissions || DEFAULT_PERMS); }} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#091E36] text-white font-bold"><SlidersHorizontal className="w-3 h-3 text-[#F59500]" /> {isAr ? "الصلاحيات" : "Permissions"}</button>}
                        {u.isProtectedSuperAdmin ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-[#009B4D] font-bold"><ShieldCheck className="w-3.5 h-3.5" /> {isAr ? "محمي" : "Protected"}</span> : <button onClick={() => deleteUserAccount(u.id)} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 text-red-600"><Lock className="w-3 h-3" /> {isAr ? "حذف" : "Delete"}</button>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 6: AUDIT LOGS */}
        {tab === "audit" && (
          <div className="space-y-2 text-xs">
            {data.auditLogs.length === 0 && (
              <div className="p-4 rounded-xl border bg-slate-50 text-slate-500 text-center">
                {isAr ? "لا توجد سجلات تدقيق متاحة حالياً." : "No audit logs available yet."}
              </div>
            )}
            {data.auditLogs.map((log) => (
              <div key={log.id} className="p-3 rounded-lg border bg-slate-50 flex flex-wrap justify-between gap-2">
                <span><strong className="text-[#091E36]">{isAr ? "المنفّذ:" : "By:"} {log.actorUsername}</strong> [{log.actionType}] — {isAr ? log.summaryAr : log.summaryEn}</span>
                {log.createdAt && <span className="text-slate-400 tabular-nums">{new Date(log.createdAt).toLocaleString()}</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-3"><h3 className="font-bold text-[#091E36]">{editingUser.username}</h3><button onClick={() => setEditingUser(null)}><X className="w-4 h-4" /></button></div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {PERMISSION_LABELS.map((p) => (
                <label key={p.key} className="flex items-center gap-2 p-2 rounded-lg border bg-slate-50 cursor-pointer">
                  <input type="checkbox" checked={editPerms[p.key]} onChange={(e) => setEditPerms({ ...editPerms, [p.key]: e.target.checked })} className="accent-[#009B4D]" />
                  <span>{isAr ? p.ar : p.en}</span>
                </label>
              ))}
            </div>
            <button onClick={saveEditedPermissions} className="w-full py-2.5 rounded-lg bg-[#009B4D] text-white text-xs font-bold">{isAr ? "حفظ الصلاحيات" : "Save Permissions"}</button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
