"use client";
import React from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";

interface ReportExportBarProps {
  onExportExcel: () => void;
  onExportPdf: () => void;
  compact?: boolean;
}

export function ReportExportBar({ onExportExcel, onExportPdf, compact = false }: ReportExportBarProps) {
  const { isAr } = useLocale();
  return (
    <div className="no-print inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={onExportExcel}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-[#009B4D] hover:bg-emerald-100 font-bold transition ${
          compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs"
        }`}
      >
        <FileSpreadsheet className="w-3.5 h-3.5" />
        {isAr ? "تصدير Excel" : "Export Excel"}
      </button>
      <button
        type="button"
        onClick={onExportPdf}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-[#091E36] text-white hover:bg-slate-800 font-bold transition ${
          compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs"
        }`}
      >
        <FileText className="w-3.5 h-3.5 text-[#F59500]" />
        {isAr ? "تصدير PDF" : "Export PDF"}
      </button>
    </div>
  );
}
