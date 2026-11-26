export interface HistoricalBucket {
  businessDate: string;
  dayOfWeek: number;
  hourSlot: number;
  minuteSlot: number;
  actualSalesBhd: number;
  guestCount: number;
  checkCount: number;
}

export interface DailyForecastPoint {
  date: string;
  dayNameAr: string;
  dayNameEn: string;
  projectedSalesBhd: number;
  projectedGuests: number;
  projectedChecks: number;
  confidencePct: number;
  seasonalityFactor: number;
}

export interface IntradaySlotForecast {
  slotLabel: string;
  projectedSalesBhd: number;
  projectedGuests: number;
  recommendedStaff: number;
}

export interface DynamicParSuggestion {
  productId: number;
  sku: string;
  nameAr: string;
  nameEn: string;
  unit: string;
  unitCostBhd: number;
  forecastedDemandQty: number;
  bookOnHandQty: number;
  inTransitQty: number;
  suggestedOrderQty: number;
  estimatedOrderCostBhd: number;
}

export interface StationLaborPlan {
  station: string;
  idealEarnedHours: number;
  recommendedShifts: number;
  avgHourlyWageBhd: number;
  projectedLaborCostBhd: number;
}

const DAY_NAMES_AR = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const DAY_NAMES_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// Bahrain restaurant weekly pattern (Thu/Fri/Sat weekend peaks)
const BAHRAIN_DOW_WEIGHTS = [0.92, 0.88, 0.90, 0.96, 1.18, 1.28, 1.15];

export function computeAiDemandForecast(params: {
  history: HistoricalBucket[];
  horizonDays: number;
  eventMultiplier: number;
  products: {
    id: number;
    sku: string;
    nameAr: string;
    nameEn: string;
    inventoryUnit: string;
    unitCostBhd: number;
    parLevel: number;
    bookOnHandQty: number;
    inTransitQty: number;
  }[];
}) {
  const { history, horizonDays, eventMultiplier, products } = params;

  // Group historical sales by businessDate for weighted exponential smoothing
  const dailyTotals = new Map<string, { sales: number; guests: number; checks: number; dow: number }>();
  for (const h of history) {
    const cur = dailyTotals.get(h.businessDate) || { sales: 0, guests: 0, checks: 0, dow: h.dayOfWeek };
    cur.sales += h.actualSalesBhd;
    cur.guests += h.guestCount;
    cur.checks += h.checkCount;
    dailyTotals.set(h.businessDate, cur);
  }

  const sortedDays = Array.from(dailyTotals.entries()).sort((a, b) => a[0].localeCompare(b[0]));

  // Exponential smoothing (alpha = 0.35) for baseline daily sales
  let smoothedSales = 780.0;
  let smoothedGuests = 195;
  let smoothedChecks = 130;

  if (sortedDays.length > 0) {
    smoothedSales = sortedDays[0][1].sales;
    smoothedGuests = sortedDays[0][1].guests;
    smoothedChecks = sortedDays[0][1].checks;
    const alpha = 0.35;
    for (let i = 1; i < sortedDays.length; i++) {
      smoothedSales = alpha * sortedDays[i][1].sales + (1 - alpha) * smoothedSales;
      smoothedGuests = alpha * sortedDays[i][1].guests + (1 - alpha) * smoothedGuests;
      smoothedChecks = alpha * sortedDays[i][1].checks + (1 - alpha) * smoothedChecks;
    }
  }

  // Generate horizon daily forecast
  const today = new Date();
  const dailyForecast: DailyForecastPoint[] = [];
  let totalHorizonSales = 0;

  for (let d = 1; d <= horizonDays; d++) {
    const target = new Date(today.getTime() + d * 86400000);
    const dow = target.getDay();
    const dowFactor = BAHRAIN_DOW_WEIGHTS[dow] ?? 1.0;
    const combinedFactor = Number((dowFactor * eventMultiplier).toFixed(2));
    const projectedSalesBhd = Number((smoothedSales * combinedFactor).toFixed(3));
    const projectedGuests = Math.round(smoothedGuests * combinedFactor);
    const projectedChecks = Math.round(smoothedChecks * combinedFactor);
    totalHorizonSales += projectedSalesBhd;

    dailyForecast.push({
      date: target.toISOString().slice(0, 10),
      dayNameAr: DAY_NAMES_AR[dow],
      dayNameEn: DAY_NAMES_EN[dow],
      projectedSalesBhd,
      projectedGuests,
      projectedChecks,
      confidencePct: Math.max(82, 95 - d),
      seasonalityFactor: combinedFactor,
    });
  }

  // Intraday 15-minute / peak slots curve for tomorrow
  const tomorrowSales = dailyForecast[0]?.projectedSalesBhd || 850;
  const tomorrowGuests = dailyForecast[0]?.projectedGuests || 210;
  const slotShares = [
    { label: "11:00", share: 0.04 },
    { label: "12:00", share: 0.09 },
    { label: "12:30", share: 0.11 },
    { label: "13:00", share: 0.13 },
    { label: "13:30", share: 0.10 },
    { label: "14:00", share: 0.07 },
    { label: "18:00", share: 0.06 },
    { label: "19:30", share: 0.11 },
    { label: "20:00", share: 0.14 },
    { label: "21:00", share: 0.10 },
    { label: "22:00", share: 0.05 },
  ];

  const intradaySlots: IntradaySlotForecast[] = slotShares.map((s) => {
    const slotSales = Number((tomorrowSales * s.share).toFixed(3));
    const slotGuests = Math.max(2, Math.round(tomorrowGuests * s.share));
    return {
      slotLabel: s.label,
      projectedSalesBhd: slotSales,
      projectedGuests: slotGuests,
      recommendedStaff: Math.max(2, Math.ceil(slotGuests / 12)),
    };
  });

  // Dynamic Par Suggested Ordering driven by Forecasted Sales ratio
  const demandMultiplier = Number((tomorrowSales / 750).toFixed(2));
  const suggestedOrders: DynamicParSuggestion[] = products.map((p) => {
    const forecastedDemandQty = Number((p.parLevel * demandMultiplier).toFixed(2));
    const netNeed = Math.max(0, forecastedDemandQty - p.bookOnHandQty - p.inTransitQty);
    const suggestedOrderQty = Number(netNeed.toFixed(2));
    return {
      productId: p.id,
      sku: p.sku,
      nameAr: p.nameAr,
      nameEn: p.nameEn,
      unit: p.inventoryUnit,
      unitCostBhd: p.unitCostBhd,
      forecastedDemandQty,
      bookOnHandQty: p.bookOnHandQty,
      inTransitQty: p.inTransitQty,
      suggestedOrderQty,
      estimatedOrderCostBhd: Number((suggestedOrderQty * p.unitCostBhd).toFixed(3)),
    };
  });

  // AI Auto-Scheduling: Station Ideal Earned Hours based on Tomorrow's Forecast
  const stationDefinitions = [
    { station: "Grill", hoursPer100Bhd: 1.8, wage: 2.35 },
    { station: "Fry", hoursPer100Bhd: 1.2, wage: 2.1 },
    { station: "Prep", hoursPer100Bhd: 1.4, wage: 2.0 },
    { station: "Cold", hoursPer100Bhd: 0.9, wage: 2.0 },
    { station: "Cashier", hoursPer100Bhd: 1.1, wage: 2.25 },
  ];

  const laborPlan: StationLaborPlan[] = stationDefinitions.map((st) => {
    const idealHours = Number(((tomorrowSales / 100) * st.hoursPer100Bhd).toFixed(1));
    const shifts = Math.max(1, Math.ceil(idealHours / 8));
    return {
      station: st.station,
      idealEarnedHours: idealHours,
      recommendedShifts: shifts,
      avgHourlyWageBhd: st.wage,
      projectedLaborCostBhd: Number((idealHours * st.wage).toFixed(3)),
    };
  });

  const totalIdealHours = Number(laborPlan.reduce((s, r) => s + r.idealEarnedHours, 0).toFixed(1));
  const totalProjectedLaborBhd = Number(laborPlan.reduce((s, r) => s + r.projectedLaborCostBhd, 0).toFixed(3));
  const projectedLaborPct = tomorrowSales > 0 ? Number(((totalProjectedLaborBhd / tomorrowSales) * 100).toFixed(2)) : 0;

  return {
    model: "Luqma Exponential-Smoothing + Bahrain Seasonality Engine v1",
    historicalDaysAnalyzed: sortedDays.length,
    totalHorizonSalesBhd: Number(totalHorizonSales.toFixed(3)),
    tomorrowSalesBhd: tomorrowSales,
    dailyForecast,
    intradaySlots,
    suggestedOrders,
    laborSummary: {
      totalIdealHours,
      totalProjectedLaborBhd,
      projectedLaborPct,
      stations: laborPlan,
    },
  };
}
