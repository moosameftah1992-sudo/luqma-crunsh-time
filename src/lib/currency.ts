export type CurrencyCode = "BHD" | "SAR" | "AED" | "QAR" | "KWD" | "USD";

const RATES_FROM_BHD: Record<CurrencyCode, { rate: number; decimals: number }> = {
  BHD: { rate: 1, decimals: 3 },
  SAR: { rate: 9.95, decimals: 2 },
  AED: { rate: 9.75, decimals: 2 },
  QAR: { rate: 9.66, decimals: 2 },
  KWD: { rate: 0.815, decimals: 3 },
  USD: { rate: 2.6525, decimals: 2 },
};

export function formatCurrency(amountBhd: number | string, currency: CurrencyCode = "BHD"): string {
  const num = Number(amountBhd) || 0;
  const cfg = RATES_FROM_BHD[currency] || RATES_FROM_BHD.BHD;
  const converted = num * cfg.rate;
  return `${currency} ${converted.toFixed(cfg.decimals)}`;
}
