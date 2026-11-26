import * as XLSX from "xlsx";

export interface ExportSheet {
  sheetName: string;
  rows: Record<string, string | number | boolean | null | undefined>[];
}

export interface PdfReportOptions {
  titleAr: string;
  titleEn: string;
  subtitle?: string;
  isAr: boolean;
  currency?: string;
  branchName?: string;
  restaurantNameAr?: string;
  restaurantNameEn?: string;
  crNumber?: string;
  logoUrl?: string | null;
  whiteLabelOnly?: boolean;
  kpis?: { label: string; value: string }[];
  columns: { key: string; label: string }[];
  rows: Record<string, string | number | boolean | null | undefined>[];
}

export function exportToExcel(
  filenameBase: string,
  sheets: ExportSheet[],
  isAr = true
): void {
  const wb = XLSX.utils.book_new();

  for (const sheet of sheets) {
    const safeRows =
      sheet.rows.length > 0
        ? sheet.rows
        : [{ Notice: isAr ? "لا توجد بيانات متاحة" : "No records available" }];

    const ws = XLSX.utils.json_to_sheet(safeRows);

    const headers = Object.keys(safeRows[0] || {});
    ws["!cols"] = headers.map((h) => {
      const maxLen = Math.max(
        h.length,
        ...safeRows.map((r) => String(r[h] ?? "").length)
      );
      return { wch: Math.min(42, Math.max(14, maxLen + 4)) };
    });

    if (isAr) {
      ws["!views"] = [{ rightToLeft: true }];
    }

    const safeName = sheet.sheetName.replace(/[\\/?*[\]:]/g, "").slice(0, 31) || "Report";
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${filenameBase}-${stamp}.xlsx`);
}

export function exportToPdfReport(options: PdfReportOptions): void {
  const {
    titleAr,
    titleEn,
    subtitle,
    isAr,
    currency = "BHD",
    branchName,
    restaurantNameAr,
    restaurantNameEn,
    crNumber,
    logoUrl,
    whiteLabelOnly = false,
    kpis = [],
    columns,
    rows,
  } = options;

  const dir = isAr ? "rtl" : "ltr";
  const align = isAr ? "right" : "left";
  const title = isAr ? titleAr : titleEn;
  const generatedAt = new Date().toLocaleString(isAr ? "ar-BH" : "en-US");

  const entityName = isAr
    ? restaurantNameAr || restaurantNameEn || (whiteLabelOnly ? "المؤسسة / المطعم" : "لقمة - عمليات التشغيل")
    : restaurantNameEn || restaurantNameAr || (whiteLabelOnly ? "Establishment / Restaurant" : "Luqma operation");

  const effectiveBranch = branchName || entityName;
  const docTitle = whiteLabelOnly ? `${title} — ${entityName}` : `${title} — Luqma Operations`;

  const logoHtml = whiteLabelOnly
    ? logoUrl
      ? `<img src="${logoUrl}" alt="${entityName}" style="width:54px;height:54px;border-radius:12px;object-fit:contain;border:1px solid #E2E8F0;background:#FFF;padding:3px;" />`
      : `<div style="width:50px;height:50px;border-radius:12px;background:#091E36;color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:800;">${entityName.trim().charAt(0) || "R"}</div>`
    : `<svg width="40" height="40" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="64" height="64" rx="14" fill="#091E36"/>
        <rect x="26" y="34" width="6" height="14" rx="2" fill="#009B4D"/>
        <rect x="35" y="26" width="6" height="22" rx="2" fill="#009B4D"/>
        <rect x="44" y="18" width="6" height="30" rx="2" fill="#009B4D"/>
        <path d="M14 16H21V42H34V48H14V16Z" fill="#FFFFFF"/>
        <path d="M22 14C28 10 38 10 46 14" stroke="#F59500" stroke-width="3" stroke-linecap="round"/>
        <circle cx="48" cy="14" r="3" fill="#F59500"/>
      </svg>`;

  const brandBlockHtml = whiteLabelOnly
    ? `<div>
        <div class="brand-title">${entityName}</div>
        ${
          crNumber
            ? `<div class="brand-sub" style="font-weight:700;color:#091E36;">${
                isAr ? `رقم السجل التجاري (CR): ${crNumber}` : `Commercial Registration (CR): ${crNumber}`
              }</div>`
            : ""
        }
      </div>`
    : `<div>
        <div class="brand-title">Lu<span class="q">q</span>ma <span class="ar">لقمة</span></div>
        <div class="brand-sub">Restaurant Solutions &amp; Operations</div>
      </div>`;

  const footerLeftText = whiteLabelOnly
    ? `${entityName}${crNumber ? (isAr ? ` — سجل تجاري: ${crNumber}` : ` — CR: ${crNumber}`) : ""}`
    : "Luqma Operations Platform (لقمة أوبريشن) — Official Export";

  const kpiHtml =
    kpis.length > 0
      ? `<div class="kpi-grid">${kpis
          .map(
            (k) =>
              `<div class="kpi-card"><div class="kpi-label">${k.label}</div><div class="kpi-val">${k.value}</div></div>`
          )
          .join("")}</div>`
      : "";

  const tableHead = `<tr>${columns.map((c) => `<th>${c.label}</th>`).join("")}</tr>`;
  const tableBody =
    rows.length > 0
      ? rows
          .map((r, idx) => {
            const firstCell = String(r[columns[0]?.key] ?? "");
            const isTotalRow = idx === rows.length - 1 && (firstCell.includes("TOTAL") || firstCell.includes("المجموع"));
            return `<tr style="${isTotalRow ? "background:#EEF2FF;font-weight:800;border-top:2px solid #091E36;" : ""}">${columns
              .map((c) => `<td>${r[c.key] ?? "—"}</td>`)
              .join("")}</tr>`;
          })
          .join("")
      : `<tr><td colspan="${columns.length}" style="text-align:center;color:#64748B;">${
          isAr ? "لا توجد سجلات" : "No records"
        }</td></tr>`;

  const html = `<!DOCTYPE html>
<html lang="${isAr ? "ar" : "en"}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <title>${docTitle}</title>
  <style>
    @page { size: A4 landscape; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif;
      color: #091E36;
      background: #FFFFFF;
      margin: 0;
      padding: 0;
      direction: ${dir};
      text-align: ${align};
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 3px solid #091E36;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand-title { font-size: 20px; font-weight: 800; color: #091E36; }
    .brand-title span.q { color: #F59500; }
    .brand-title span.ar { color: #009B4D; margin-inline-start: 6px; }
    .brand-sub { font-size: 12px; color: #475569; margin-top: 2px; }
    .meta { font-size: 11px; color: #475569; line-height: 1.6; }
    .report-title { font-size: 17px; font-weight: 700; margin: 0 0 4px 0; color: #091E36; }
    .report-sub { font-size: 12px; color: #64748B; margin: 0 0 14px 0; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
    .kpi-card { border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px; background: #F8FAFC; }
    .kpi-label { font-size: 10px; color: #64748B; }
    .kpi-val { font-size: 15px; font-weight: 700; color: #091E36; margin-top: 4px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; font-variant-numeric: tabular-nums; }
    th { background: #091E36; color: #FFFFFF; padding: 8px 10px; font-weight: 600; text-align: ${align}; }
    td { padding: 7px 10px; border-bottom: 1px solid #E2E8F0; }
    tr:nth-child(even) td { background: #F8FAFC; }
    .footer {
      margin-top: 18px;
      padding-top: 8px;
      border-top: 1px solid #E2E8F0;
      font-size: 10px;
      color: #64748B;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      ${logoHtml}
      ${brandBlockHtml}
    </div>
    <div class="meta">
      <div><strong>${isAr ? "المنشأة / الفرع:" : "Establishment / Branch:"}</strong> ${effectiveBranch}</div>
      ${crNumber ? `<div><strong>${isAr ? "السجل التجاري:" : "CR Number:"}</strong> ${crNumber}</div>` : ""}
      <div><strong>${isAr ? "العملة:" : "Currency:"}</strong> ${currency} · <strong>${isAr ? "التاريخ:" : "Generated:"}</strong> ${generatedAt}</div>
    </div>
  </div>

  <h1 class="report-title">${title}</h1>
  ${subtitle ? `<p class="report-sub">${subtitle}</p>` : ""}
  ${kpiHtml}

  <table>
    <thead>${tableHead}</thead>
    <tbody>${tableBody}</tbody>
  </table>

  <div class="footer">
    <span>${footerLeftText}</span>
    <span>${generatedAt}</span>
  </div>

  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`;

  const win = window.open("", "_blank", "width=1100,height=780");
  if (!win) {
    alert(isAr ? "يرجى السماح بالنوافذ المنبثقة لتصدير ملف PDF" : "Please allow pop-ups to export PDF");
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
