"use client";
import React, { useState, useEffect } from "react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { AppShell } from "@/components/AppShell";
import { useLocale } from "@/components/LocaleProvider";
import { formatCurrency } from "@/lib/currency";
import { PlugZap, AlertTriangle, Upload, CheckCircle2, Save, Plus, X, KeyRound } from "lucide-react";
import { ReportExportBar } from "@/components/ReportExportBar";
import { exportToExcel, exportToPdfReport } from "@/lib/export-reports";

export default function PosHubPage() {
  const { isAr } = useLocale();
  const [mappings, setMappings] = useState<{ id: number; posSku: string; posItemName: string; posCategory: string; status: string }[]>([]);
  const [integrations, setIntegrations] = useState<{ id: number; branchId: number; provider: string; connectionMode: string; apiBaseUrl?: string; lastSyncStatus?: string }[]>([]);
  const [logs, setLogs] = useState<{ id: number; source: string; recordsProcessed: number; unmappedItemsCount: number; grossSalesBhd: string; status: string }[]>([]);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<Record<string, string>[]>([]);
  const [templateName, setTemplateName] = useState("Foodics Daily PMIX Template");
  const [colMap, setColMap] = useState({ posSku: "", posItemName: "", quantitySold: "", grossSalesBhd: "" });
  const [msg, setMsg] = useState("");

  // Full POS Connection Modal State (supports Custom Brand + API Key + Webhook Secret)
  const [showPosModal, setShowPosModal] = useState(false);
  const [posForm, setPosForm] = useState({
    provider: "Foodics",
    customProviderName: "",
    connectionMode: "API_POLLING",
    apiBaseUrl: "https://api.foodics.com/v5",
    apiKey: "",
    webhookSecret: "",
    syncIntervalMinutes: "15",
  });

  async function refresh() {
    const res = await fetch("/api/pos/mappings").catch(() => null);
    if (res && res.ok) {
      const json = await res.json();
      if (json.mappings) setMappings(json.mappings);
      if (json.integrations) setIntegrations(json.integrations);
      if (json.logs) setLogs(json.logs);
    }
  }

  useEffect(() => { refresh(); }, []);

  async function mapInline(id: number) {
    await fetch("/api/pos/mappings", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mappingId: id, recipeId: 1, portionMultiplier: 1 }),
    }).catch(() => {});
    setMsg(isAr ? "تم ربط الصنف بالوصفة وإعادة احتساب الاستهلاك النظري." : "Mapped POS item to recipe and recalculated theoretical usage.");
    refresh();
  }

  async function savePosIntegration(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/pos/integrations", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(posForm),
    });
    if (res.ok) {
      const brand = posForm.provider === "OTHER" ? posForm.customProviderName : posForm.provider;
      setMsg(isAr ? `تم حفظ ربط (${brand}) ومفتاح الـ API بنجاح.` : `Saved (${brand}) POS integration & API Key successfully.`);
      setShowPosModal(false);
      setPosForm({ ...posForm, apiKey: "", customProviderName: "" });
      refresh();
    }
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.endsWith(".csv")) {
      Papa.parse<Record<string, string>>(file, {
        header: true, skipEmptyLines: true,
        complete: (res) => { setCsvHeaders(res.meta.fields || []); setCsvRows(res.data); },
      });
    } else {
      const reader = new FileReader();
      reader.onload = (evt) => {
        const wb = XLSX.read(evt.target?.result, { type: "binary" });
        const json = XLSX.utils.sheet_to_json<Record<string, string>>(wb.Sheets[wb.SheetNames[0]]);
        setCsvHeaders(json[0] ? Object.keys(json[0]) : []);
        setCsvRows(json);
      };
      reader.readAsBinaryString(file);
    }
  }

  async function commitCsvToPipeline() {
    await fetch("/api/pos/mappings", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "SAVE_TEMPLATE", branchId: 1, templateName, columnMap: colMap }),
    }).catch(() => {});

    const items = csvRows.map((r) => ({
      posSku: r[colMap.posSku] || "CSV-SKU",
      posItemName: r[colMap.posItemName] || "Imported Item",
      quantitySold: Number(r[colMap.quantitySold] || 1),
      grossSalesBhd: Number(r[colMap.grossSalesBhd] || 2.5),
      netSalesBhd: Number(r[colMap.grossSalesBhd] || 2.5),
      channel: "Dine-In",
    }));

    await fetch("/api/webhooks/pos/1", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: "CSV Upload", items }),
    }).catch(() => {});

    setMsg(isAr ? `تم حفظ القالب (${templateName}) ومعالجة ${items.length} سجل.` : `Saved template (${templateName}) and ingested ${items.length} rows.`);
    refresh();
  }

  return (
    <AppShell>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
        <div>
          <h1 className="text-xl font-bold text-[#091E36]">
            {isAr ? "مركز ربط نقاط البيع وقارئ CSV/Excel الذكي" : "POS Integration Hub & Smart CSV/Excel Parser"}
          </h1>
          <p className="text-xs text-slate-500">
            Foodics · Odoo POS · Square · Lightspeed · Revel · Sapaad · Oracle Micros · NCR Aloha · {isAr ? "أو أي براند مخصص" : "Custom POS"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ReportExportBar
            compact
            onExportExcel={() => exportToExcel("luqma-pos-hub", [{ sheetName: "POS Sync Logs", rows: logs }, { sheetName: "POS Mappings", rows: mappings }], isAr)}
            onExportPdf={() =>
              exportToPdfReport({
                titleAr: "تقرير مزامنة نقاط البيع وربط الأصناف",
                titleEn: "POS Sync Logs & Item Mapping Report",
                isAr, currency: "BHD",
                columns: [
                  { key: "source", label: isAr ? "المصدر" : "Source" },
                  { key: "recordsProcessed", label: isAr ? "السجلات" : "Records" },
                  { key: "unmappedItemsCount", label: isAr ? "غير مربوطة" : "Unmapped" },
                  { key: "grossSalesBhd", label: isAr ? "المبيعات (BHD)" : "Gross Sales (BHD)" },
                  { key: "status", label: isAr ? "الحالة" : "Status" },
                ],
                rows: logs,
              })
            }
          />
          <button onClick={() => setShowPosModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#091E36] text-white text-xs font-bold">
            <Plus className="w-3.5 h-3.5 text-[#F59500]" />
            {isAr ? "إعداد وربط نقطة بيع (API / Webhook)" : "Connect POS (API Key / Custom Brand)"}
          </button>
        </div>
      </div>

      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#009B4D]">{msg}</div>}

      {/* Connected POS Integrations Cards */}
      {integrations.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6 text-xs">
          {integrations.map((integ) => (
            <div key={integ.id} className="bg-white p-3.5 rounded-xl border border-slate-200 flex justify-between items-center">
              <div>
                <div className="font-bold text-[#091E36]">{integ.provider}</div>
                <div className="text-slate-500 text-[11px]">{integ.connectionMode} · {integ.apiBaseUrl || "Webhook / CSV"}</div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#009B4D] font-bold">{integ.lastSyncStatus || "ACTIVE"}</span>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="bg-white rounded-xl border border-red-200 p-5">
          <h2 className="text-sm font-bold text-red-700 mb-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            {isAr ? "أصناف POS غير المربوطة / المربوطة" : "POS Unmapped / Mapped Items"}
          </h2>
          <div className="space-y-2.5 text-xs">
            {mappings.map((m) => (
              <div key={m.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border">
                <div>
                  <div className="font-bold text-[#091E36]">{m.posItemName}</div>
                  <div className="text-slate-500">SKU: {m.posSku} · {m.posCategory}</div>
                </div>
                {m.status === "MAPPED" ? (
                  <span className="inline-flex items-center gap-1 font-bold text-[#009B4D]"><CheckCircle2 className="w-4 h-4" /> MAPPED</span>
                ) : (
                  <button onClick={() => mapInline(m.id)} className="px-3 py-1.5 rounded-lg bg-[#009B4D] text-white font-bold">
                    {isAr ? "ربط فوري بوصفة" : "One-Click Map"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#091E36] flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#F59500]" />
            {isAr ? "قارئ CSV / Excel الذكي (معاينة 10 صفوف + حفظ القالب)" : "Smart CSV / Excel Parser (10-Row Preview + Save Template)"}
          </h2>
          <label className="block border-2 border-dashed border-slate-300 rounded-xl p-5 text-center bg-slate-50 cursor-pointer hover:border-[#009B4D]">
            <PlugZap className="w-7 h-7 text-[#009B4D] mx-auto mb-1" />
            <div className="text-xs font-bold">{isAr ? "اختر ملف .csv أو .xlsx" : "Choose .csv or .xlsx file"}</div>
            <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFileUpload} className="hidden" />
          </label>
          {csvHeaders.length > 0 && (
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                {(["posSku", "posItemName", "quantitySold", "grossSalesBhd"] as const).map((f) => (
                  <select key={f} value={colMap[f]} onChange={(e) => setColMap({ ...colMap, [f]: e.target.value })} className="border rounded px-2 py-1">
                    <option value="">Map {f}</option>
                    {csvHeaders.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                ))}
              </div>
              <div className="flex gap-2">
                <input value={templateName} onChange={(e) => setTemplateName(e.target.value)} className="flex-1 border rounded-lg px-2.5 py-1.5" />
                <button onClick={commitCsvToPipeline} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#091E36] text-white font-bold">
                  <Save className="w-3.5 h-3.5" /> {isAr ? "حفظ ومعالجة" : "Save & Ingest"}
                </button>
              </div>
              <div className="max-h-32 overflow-auto border rounded">
                <table className="w-full text-[11px]"><thead className="bg-slate-100"><tr>{csvHeaders.map((h) => <th key={h} className="p-1">{h}</th>)}</tr></thead><tbody>{csvRows.slice(0, 10).map((r, i) => <tr key={i} className="border-t">{csvHeaders.map((h) => <td key={h} className="p-1">{String(r[h] ?? "")}</td>)}</tr>)}</tbody></table>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-sm font-bold text-[#091E36] mb-3">
          {isAr ? "سجل المزامنة الحي (POS Sync Logs)" : "Live POS Sync Logs"}
        </h2>
        <table className="w-full text-xs text-right tabular-nums">
          <thead className="bg-slate-50 border-b">
            <tr>
              <th className="p-2">{isAr ? "المصدر" : "Source"}</th>
              <th className="p-2">{isAr ? "السجلات" : "Records"}</th>
              <th className="p-2">{isAr ? "غير المربوطة" : "Unmapped"}</th>
              <th className="p-2">{isAr ? "المبيعات (BHD)" : "Sales (BHD)"}</th>
              <th className="p-2">{isAr ? "الحالة" : "Status"}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="p-2 font-semibold">{l.source}</td>
                <td className="p-2">{l.recordsProcessed}</td>
                <td className="p-2 text-red-600 font-bold">{l.unmappedItemsCount}</td>
                <td className="p-2 font-bold">{formatCurrency(l.grossSalesBhd, "BHD")}</td>
                <td className="p-2 font-bold">{l.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Full POS Connection Setup Modal (API Key + Webhook URL + Custom POS Brand) */}
      {showPosModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={savePosIntegration} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-[#091E36] flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-[#F59500]" />
                {isAr ? "إعداد ربط نقطة البيع (API Key / براند مخصص)" : "Connect POS System (API Key / Custom Brand)"}
              </h3>
              <button type="button" onClick={() => setShowPosModal(false)}><X className="w-4 h-4" /></button>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border font-mono text-[11px] dir-ltr text-left">
              <div className="text-slate-500 mb-1">{isAr ? "رابط الـ Webhook الخاص بفرعك (ضعه في إعدادات الكاشير):" : "Branch POS Webhook URL:"}</div>
              <strong>{typeof window !== "undefined" ? `${window.location.origin}/api/webhooks/pos/1` : "/api/webhooks/pos/1"}</strong>
            </div>

            <div>
              <label className="font-bold block mb-1">{isAr ? "نظام الكاشير (POS Brand)" : "POS Brand"}</label>
              <select value={posForm.provider} onChange={(e) => setPosForm({ ...posForm, provider: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-white font-bold">
                {["Foodics", "Odoo POS", "Square", "Lightspeed", "Revel", "Sapaad", "Oracle Micros", "NCR Aloha"].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
                <option value="OTHER">{isAr ? "براند آخر غير مذكور (مخصص)..." : "Other / Custom POS Brand..."}</option>
              </select>
            </div>

            {posForm.provider === "OTHER" && (
              <input
                required
                placeholder={isAr ? "اكتب اسم نظام الكاشير (مثال: Marn POS, Loyverse, Posist...)" : "Enter Custom POS Brand Name (e.g. Marn POS, Loyverse...)"}
                value={posForm.customProviderName}
                onChange={(e) => setPosForm({ ...posForm, customProviderName: e.target.value })}
                className="w-full border rounded-lg px-3 py-2"
              />
            )}

            <div className="grid grid-cols-2 gap-2">
              <select value={posForm.connectionMode} onChange={(e) => setPosForm({ ...posForm, connectionMode: e.target.value })} className="border rounded-lg px-2.5 py-2 bg-white">
                <option value="API_POLLING">API Polling (15-min Auto)</option>
                <option value="WEBHOOK">Real-Time Webhook</option>
                <option value="LOCAL_AGENT">Local On-Premise Agent</option>
                <option value="CSV_ONLY">CSV / Excel Only</option>
              </select>
              <input type="number" placeholder="Sync Interval (mins)" value={posForm.syncIntervalMinutes} onChange={(e) => setPosForm({ ...posForm, syncIntervalMinutes: e.target.value })} className="border rounded-lg px-3 py-2" />
            </div>

            <input placeholder={isAr ? "رابط API Base URL (مثال: https://api.foodics.com/v5)" : "API Base URL (e.g. https://api.foodics.com/v5)"} value={posForm.apiBaseUrl} onChange={(e) => setPosForm({ ...posForm, apiBaseUrl: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
            <input required placeholder={isAr ? "مفتاح الـ API Key / Access Token" : "POS API Key / Access Token"} value={posForm.apiKey} onChange={(e) => setPosForm({ ...posForm, apiKey: e.target.value })} className="w-full border rounded-lg px-3 py-2 font-mono" />
            <input placeholder={isAr ? "Webhook Secret (اختياري للتحقق)" : "Webhook Secret (Optional)"} value={posForm.webhookSecret} onChange={(e) => setPosForm({ ...posForm, webhookSecret: e.target.value })} className="w-full border rounded-lg px-3 py-2 font-mono" />

            <button type="submit" className="w-full py-2.5 rounded-lg bg-[#009B4D] text-white font-bold">
              {isAr ? "حفظ وتفعيل ربط نقاط البيع" : "Save & Activate POS Connection"}
            </button>
          </form>
        </div>
      )}
    </AppShell>
  );
}
