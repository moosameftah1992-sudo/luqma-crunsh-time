"use client";
import React, { useState, useEffect, useCallback } from "react";
import { useLocale } from "@/components/LocaleProvider";
import { formatCurrency } from "@/lib/currency";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { Sparkles, ShoppingCart, CalendarClock, RefreshCw } from "lucide-react";
import { ReportExportBar } from "@/components/ReportExportBar";
import { exportToExcel, exportToPdfReport } from "@/lib/export-reports";

interface ForecastPayload {
  model: string;
  historicalDaysAnalyzed: number;
  totalHorizonSalesBhd: number;
  tomorrowSalesBhd: number;
  dailyForecast: {
    date: string;
    dayNameAr: string;
    dayNameEn: string;
    projectedSalesBhd: number;
    projectedGuests: number;
    projectedChecks: number;
    confidencePct: number;
    seasonalityFactor: number;
  }[];
  intradaySlots: {
    slotLabel: string;
    projectedSalesBhd: number;
    projectedGuests: number;
    recommendedStaff: number;
  }[];
  suggestedOrders: {
    productId: number;
    sku: string;
    nameAr: string;
    nameEn: string;
    unit: string;
    forecastedDemandQty: number;
    bookOnHandQty: number;
    inTransitQty: number;
    suggestedOrderQty: number;
    estimatedOrderCostBhd: number;
  }[];
  laborSummary: {
    totalIdealHours: number;
    totalProjectedLaborBhd: number;
    projectedLaborPct: number;
    stations: {
      station: string;
      idealEarnedHours: number;
      recommendedShifts: number;
      projectedLaborCostBhd: number;
    }[];
  };
}

interface GeneratedShiftItem {
  id?: number;
  station: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  scheduledCostBhd: string;
  status: string;
}

export function AiForecastPanel({
  onApplied,
  restaurantId,
}: {
  onApplied?: () => void;
  restaurantId?: number | null;
}) {
  const { isAr, currency } = useLocale();
  const [eventMultiplier, setEventMultiplier] = useState("1.00");
  const [horizonDays, setHorizonDays] = useState("7");
  const [loading, setLoading] = useState(false);
  const [submittingPo, setSubmittingPo] = useState(false);
  const [submittingSchedule, setSubmittingSchedule] = useState(false);
  const [actionMsg, setActionMsg] = useState("");
  const [actionIsError, setActionIsError] = useState(false);
  const [forecast, setForecast] = useState<ForecastPayload | null>(null);
  const [generatedSchedule, setGeneratedSchedule] = useState<GeneratedShiftItem[]>([]);

  const loadForecast = useCallback(async () => {
    setLoading(true);
    try {
      const restQuery = restaurantId ? `&restaurantId=${restaurantId}` : "";
      const res = await fetch(
        `/api/ai/forecast?horizonDays=${horizonDays}&eventMultiplier=${eventMultiplier}${restQuery}`
      );
      if (res.ok) {
        const json = await res.json();
        setForecast(json.forecast);
      }
    } finally {
      setLoading(false);
    }
  }, [horizonDays, eventMultiplier, restaurantId]);

  useEffect(() => {
    loadForecast();
  }, [loadForecast]);

  async function applyAiPo() {
    if (!forecast || submittingPo) return;
    setSubmittingPo(true);
    setActionMsg("");
    try {
      const total = forecast.suggestedOrders.reduce((s, r) => s + r.estimatedOrderCostBhd, 0);
      const res = await fetch("/api/ai/forecast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPLY_DYNAMIC_PAR_PO",
          totalBhd: total || 85,
          ...(restaurantId ? { restaurantId } : {}),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok) {
        setActionIsError(false);
        setActionMsg(
          isAr
            ? `تم توليد وحفظ أمر الشراء بالذكاء الاصطناعي (${j.po?.poNumber || ""}) في قاعدة البيانات بنجاح.`
            : `AI Dynamic Par PO (${j.po?.poNumber || ""}) generated and saved to database.`
        );
        onApplied?.();
      } else {
        setActionIsError(true);
        setActionMsg(
          isAr
            ? j.errorAr || j.error || "تعذر توليد أمر الشراء بالذكاء الاصطناعي."
            : j.errorEn || j.error || "Failed to generate AI Purchase Order."
        );
      }
    } catch {
      setActionIsError(true);
      setActionMsg(isAr ? "حدث خطأ في الاتصال أثناء توليد أمر الشراء." : "Network error while generating AI PO.");
    } finally {
      setSubmittingPo(false);
    }
  }

  async function applyAiSchedule() {
    if (!forecast || submittingSchedule) return;
    setSubmittingSchedule(true);
    setActionMsg("");
    try {
      const targetShiftDate = forecast.dailyForecast[0]?.date;
      const res = await fetch("/api/ai/forecast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPLY_AI_SCHEDULE",
          shiftDate: targetShiftDate,
          stations: forecast.laborSummary.stations,
          ...(restaurantId ? { restaurantId } : {}),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok) {
        setActionIsError(false);
        const savedShifts: GeneratedShiftItem[] =
          Array.isArray(j.shifts) && j.shifts.length > 0
            ? j.shifts
            : forecast.laborSummary.stations.map((st) => ({
                station: st.station,
                shiftDate: j.shiftDate || targetShiftDate || "",
                startTime: "10:00",
                endTime: "18:00",
                scheduledCostBhd: Number(st.projectedLaborCostBhd || 0).toFixed(3),
                status: "PUBLISHED",
              }));
        setGeneratedSchedule(savedShifts);
        setActionMsg(
          isAr
            ? `تم توليد وحفظ جدول الورديات التلقائي (${j.shiftsCreated || savedShifts.length} محطات) بنجاح.`
            : `AI Auto-Schedule generated (${j.shiftsCreated || savedShifts.length} stations) successfully.`
        );
        onApplied?.();
      } else {
        setActionIsError(true);
        setActionMsg(
          isAr
            ? j.errorAr || j.error || "تعذر توليد جدول الورديات التلقائي."
            : j.errorEn || j.error || "Failed to generate AI shift schedule."
        );
      }
    } catch {
      setActionIsError(true);
      setActionMsg(isAr ? "حدث خطأ في الاتصال أثناء توليد جدول الورديات." : "Network error while generating AI schedule.");
    } finally {
      setSubmittingSchedule(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-[#091E36] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#F59500]" />
            {isAr ? "محرك التنبؤ بالطلب بالذكاء الاصطناعي (Luqma AI Forecasting)" : "Luqma AI Demand Forecasting Engine"}
          </h2>
          <p className="text-[11px] text-slate-500">
            {forecast
              ? `${forecast.model} · ${isAr ? "أيام تاريخية محللة:" : "Historical days analyzed:"} ${forecast.historicalDaysAnalyzed}`
              : isAr ? "جاري تحليل بيانات المبيعات التاريخية..." : "Analyzing historical sales buckets..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select value={eventMultiplier} onChange={(e) => setEventMultiplier(e.target.value)} className="border rounded-lg px-2.5 py-1.5 bg-white font-semibold">
            <option value="1.00">{isAr ? "أسبوع عادي (1.00x)" : "Normal Week (1.00x)"}</option>
            <option value="1.15">{isAr ? "أسبوع الرواتب (+15%)" : "Salary Week (+15%)"}</option>
            <option value="1.22">{isAr ? "ذروة نهاية الأسبوع (+22%)" : "Weekend Surge (+22%)"}</option>
            <option value="1.35">{isAr ? "اليوم الوطني / موسم عيد (+35%)" : "National Day / Holiday (+35%)"}</option>
          </select>

          <select value={horizonDays} onChange={(e) => setHorizonDays(e.target.value)} className="border rounded-lg px-2.5 py-1.5 bg-white font-semibold">
            <option value="7">{isAr ? "توقعات 7 أيام" : "7-Day Forecast"}</option>
            <option value="14">{isAr ? "توقعات 14 يوم" : "14-Day Forecast"}</option>
          </select>

          {forecast && (
            <ReportExportBar
              compact
              onExportExcel={() =>
                exportToExcel(
                  "luqma-ai-forecast",
                  [
                    { sheetName: "Daily Forecast", rows: forecast.dailyForecast },
                    { sheetName: "Intraday Slots", rows: forecast.intradaySlots },
                    { sheetName: "Dynamic Par PO", rows: forecast.suggestedOrders },
                    { sheetName: "AI Labor Plan", rows: forecast.laborSummary.stations },
                  ],
                  isAr
                )
              }
              onExportPdf={() =>
                exportToPdfReport({
                  titleAr: "تقرير التنبؤ بالطلب بالذكاء الاصطناعي (Luqma AI Forecast)",
                  titleEn: "Luqma AI Demand Forecast Report",
                  subtitle: forecast.model,
                  isAr,
                  currency,
                  kpis: [
                    { label: isAr ? "مبيعات الغد المتوقعة" : "Tomorrow Sales", value: formatCurrency(forecast.tomorrowSalesBhd, currency) },
                    { label: isAr ? "إجمالي الفترة" : "Horizon Total", value: formatCurrency(forecast.totalHorizonSalesBhd, currency) },
                    { label: isAr ? "ساعات العمل المثالية" : "Ideal Hours", value: `${forecast.laborSummary.totalIdealHours} hrs` },
                    { label: isAr ? "نسبة العمالة المتوقعة" : "Projected Labor %", value: `${forecast.laborSummary.projectedLaborPct}%` },
                  ],
                  columns: [
                    { key: "date", label: isAr ? "التاريخ" : "Date" },
                    { key: isAr ? "dayNameAr" : "dayNameEn", label: isAr ? "اليوم" : "Day" },
                    { key: "projectedSalesBhd", label: isAr ? "المبيعات المتوقعة (BHD)" : "Projected Sales (BHD)" },
                    { key: "projectedGuests", label: isAr ? "الضيوف" : "Guests" },
                    { key: "projectedChecks", label: isAr ? "الشيكات" : "Checks" },
                    { key: "confidencePct", label: isAr ? "الثقة %" : "Confidence %" },
                  ],
                  rows: forecast.dailyForecast,
                })
              }
            />
          )}
          <button type="button" onClick={loadForecast} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border bg-slate-50 font-bold">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {isAr ? "إعادة الحساب" : "Recalculate"}
          </button>
        </div>
      </div>

      {actionMsg && (
        <div
          className={`p-3 rounded-lg border text-xs font-bold ${
            actionIsError
              ? "bg-red-50 border-red-200 text-red-700"
              : "bg-emerald-50 border-emerald-200 text-[#009B4D]"
          }`}
        >
          {actionMsg}
        </div>
      )}

      {forecast && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs tabular-nums">
            <div className="p-3.5 rounded-xl border bg-slate-50">
              <div className="text-slate-500">{isAr ? "المبيعات المتوقعة لغد" : "Tomorrow Forecast"}</div>
              <div className="text-base font-bold text-[#009B4D] mt-1">{formatCurrency(forecast.tomorrowSalesBhd, currency)}</div>
            </div>
            <div className="p-3.5 rounded-xl border bg-slate-50">
              <div className="text-slate-500">{isAr ? `إجمالي توقعات ${horizonDays} أيام` : `${horizonDays}-Day Total Forecast`}</div>
              <div className="text-base font-bold text-[#091E36] mt-1">{formatCurrency(forecast.totalHorizonSalesBhd, currency)}</div>
            </div>
            <div className="p-3.5 rounded-xl border bg-slate-50">
              <div className="text-slate-500">{isAr ? "ساعات العمل المثالية لغد" : "Ideal Earned Hours"}</div>
              <div className="text-base font-bold text-[#0284C7] mt-1">{forecast.laborSummary.totalIdealHours} hrs</div>
            </div>
            <div className="p-3.5 rounded-xl border bg-slate-50">
              <div className="text-slate-500">{isAr ? "نسبة العمالة المتوقعة" : "Projected Labor %"}</div>
              <div className="text-base font-bold text-[#F59500] mt-1">{forecast.laborSummary.projectedLaborPct}%</div>
            </div>
          </div>

          <div dir="ltr" className="w-full min-w-0 border rounded-xl p-3 bg-white">
            <ResponsiveContainer width="100%" height={250}>
              <AreaChart data={forecast.dailyForecast}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey={isAr ? "dayNameAr" : "dayNameEn"} fontSize={12} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="projectedSalesBhd"
                  name={isAr ? "المبيعات المتوقعة (BHD)" : "Projected Sales (BHD)"}
                  stroke="#009B4D"
                  fill="#009B4D"
                  fillOpacity={0.2}
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div>
            <h3 className="text-xs font-bold text-[#091E36] mb-2">
              {isAr ? "منحنى الطلب والعمالة حسب فترات اليوم (Intraday Slots — غداً)" : "Intraday Demand & Staffing Curve (Tomorrow)"}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-[11px] tabular-nums">
              {forecast.intradaySlots.map((slot) => (
                <div key={slot.slotLabel} className="p-2 rounded-lg border bg-slate-50">
                  <div className="font-bold text-[#091E36]">{slot.slotLabel}</div>
                  <div className="text-[#009B4D] font-bold">{formatCurrency(slot.projectedSalesBhd, currency)}</div>
                  <div className="text-slate-500">{slot.projectedGuests} Guests · {slot.recommendedStaff} Staff</div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#091E36]">
                  {isAr ? "الطلب المقترح بالذكاء الاصطناعي (Dynamic Par)" : "AI Dynamic Par Suggested Orders"}
                </h3>
                <button
                  type="button"
                  onClick={applyAiPo}
                  disabled={submittingPo}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#009B4D] text-white text-[11px] font-bold disabled:opacity-60 cursor-pointer"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  {submittingPo
                    ? isAr ? "جاري التوليد..." : "Generating..."
                    : isAr ? "توليد أمر شراء (PO)" : "Generate AI PO"}
                </button>
              </div>
              <table className="w-full text-[11px] text-right tabular-nums">
                <thead className="bg-slate-50 border-b">
                  <tr><th className="p-1.5">الصنف</th><th className="p-1.5">الطلب المتوقع</th><th className="p-1.5">المتوفر</th><th className="p-1.5">المقترح طلبه</th><th className="p-1.5">التكلفة</th></tr>
                </thead>
                <tbody className="divide-y">
                  {forecast.suggestedOrders.map((s) => (
                    <tr key={s.productId}>
                      <td className="p-1.5 font-bold">{isAr ? s.nameAr : s.nameEn}</td>
                      <td className="p-1.5">{s.forecastedDemandQty} {s.unit}</td>
                      <td className="p-1.5">{s.bookOnHandQty}</td>
                      <td className="p-1.5 font-bold text-[#009B4D]">{s.suggestedOrderQty} {s.unit}</td>
                      <td className="p-1.5 font-bold">{formatCurrency(s.estimatedOrderCostBhd, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#091E36]">
                  {isAr ? "توزيع ساعات العمالة الذكي حسب المحطات" : "AI Auto-Scheduling Station Demand"}
                </h3>
                <button
                  type="button"
                  onClick={applyAiSchedule}
                  disabled={submittingSchedule}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#091E36] text-white text-[11px] font-bold disabled:opacity-60 cursor-pointer"
                >
                  <CalendarClock className="w-3.5 h-3.5 text-[#F59500]" />
                  {submittingSchedule
                    ? isAr ? "جاري التوليد..." : "Generating..."
                    : isAr ? "توليد جدول الورديات" : "Apply AI Schedule"}
                </button>
              </div>
              <table className="w-full text-[11px] text-right tabular-nums">
                <thead className="bg-slate-50 border-b">
                  <tr><th className="p-1.5">المحطة</th><th className="p-1.5">الساعات المثالية</th><th className="p-1.5">الورديات</th><th className="p-1.5">التكلفة المتوقعة</th></tr>
                </thead>
                <tbody className="divide-y">
                  {forecast.laborSummary.stations.map((st) => (
                    <tr key={st.station}>
                      <td className="p-1.5 font-bold">{st.station}</td>
                      <td className="p-1.5">{st.idealEarnedHours} hrs</td>
                      <td className="p-1.5">{st.recommendedShifts}</td>
                      <td className="p-1.5 font-bold">{formatCurrency(st.projectedLaborCostBhd, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {generatedSchedule.length > 0 && (
                <div className="pt-2 border-t space-y-1.5">
                  <div className="text-[11px] font-bold text-[#009B4D]">
                    {isAr ? "جدول الورديات المعتمد والمحفوظ:" : "Saved AI Shift Schedule:"}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] tabular-nums">
                    {generatedSchedule.map((sh, i) => (
                      <div key={sh.id || i} className="p-2 rounded bg-slate-50 border flex justify-between items-center">
                        <span className="font-bold text-[#091E36]">{sh.station} ({sh.shiftDate})</span>
                        <span className="text-slate-600">{sh.startTime}–{sh.endTime} · {formatCurrency(sh.scheduledCostBhd, currency)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}