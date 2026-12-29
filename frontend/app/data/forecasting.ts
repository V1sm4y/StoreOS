import { inventoryItems } from "./inventory";
import type { ForecastPoint, ForecastScenario } from "./types";

const BASE_DATE = new Date(Date.UTC(2026, 11, 28));
const TARGET_COVER_DAYS = 45;

const selectedSkus = [
  "OUT-ITM-236",
  "OUT-PRS-401",
  "APP-MWS-041",
  "HOM-SEC-312",
  "OUT-SSB-310",
];

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function seasonalFactor(week: number, seed: number): number {
  return (
    1 +
    0.11 * Math.sin((week + seed) * 0.7) +
    0.05 * Math.cos((week + seed * 2) * 1.3)
  );
}

function buildScenario(
  item: (typeof inventoryItems)[number],
  seed: number,
): ForecastScenario {
  const weeklyBase = item.avgDailyDemand * 7;
  const trend = seed % 2 === 0 ? 1.025 : 0.985;
  const points: ForecastPoint[] = [];

  for (let i = 12; i >= 1; i--) {
    const historical = Math.round(weeklyBase * seasonalFactor(-i, seed));
    points.push({ period: `W-${i}`, historical });
  }

  points.push({
    period: "Today",
    historical: Math.round(weeklyBase),
    expected: Math.round(weeklyBase),
    lower: Math.round(weeklyBase),
    upper: Math.round(weeklyBase),
    band: 0,
  });

  for (let i = 1; i <= 6; i++) {
    const expected = Math.round(
      weeklyBase * Math.pow(trend, i) * seasonalFactor(i, seed),
    );
    const halfWidth = Math.round(expected * (0.07 + i * 0.032));
    const lower = Math.max(0, expected - halfWidth);
    const upper = expected + halfWidth;
    points.push({
      period: `W+${i}`,
      expected,
      lower,
      upper,
      band: upper - lower,
    });
  }

  const effectiveDailyDemand = Number((item.avgDailyDemand * trend).toFixed(1));
  const daysUntilStockout = Math.max(
    1,
    Math.ceil(item.availableQuantity / effectiveDailyDemand),
  );
  const stockoutDate = new Date(BASE_DATE.getTime());
  stockoutDate.setUTCDate(stockoutDate.getUTCDate() + daysUntilStockout);

  const confidence: ForecastScenario["confidence"] =
    item.unitsSold30d >= 150 ? "High" : item.unitsSold30d >= 100 ? "Medium" : "Low";

  return {
    sku: item.sku,
    name: item.name,
    category: item.category,
    currentStock: item.availableQuantity,
    avgDailyDemand: item.avgDailyDemand,
    confidence,
    confidenceLabel:
      confidence === "High"
        ? "±14–26% simulated band"
        : confidence === "Medium"
          ? "±18–32% simulated band"
          : "±22–38% simulated band",
    predictedStockoutDate: formatDate(stockoutDate),
    daysUntilStockout,
    suggestedReplenishment: Math.max(
      0,
      Math.ceil(effectiveDailyDemand * TARGET_COVER_DAYS - item.availableQuantity),
    ),
    leadTimeDays: item.supplierLeadTimeDays,
    trend: Number((((trend - 1) * 100)).toFixed(1)),
    points,
  };
}

export const forecastScenarios: ForecastScenario[] = selectedSkus
  .map((sku) => inventoryItems.find((item) => item.sku === sku))
  .filter((item): item is (typeof inventoryItems)[number] => Boolean(item))
  .map((item, index) => buildScenario(item, index + 1));

export const defaultForecastSku = forecastScenarios[0].sku;

export const forecastSummary = {
  horizonWeeks: 6,
  simulatedScenarios: forecastScenarios.length,
  atRiskCount: forecastScenarios.filter(
    (scenario) => scenario.daysUntilStockout <= 21,
  ).length,
  totalSuggestedUnits: forecastScenarios.reduce(
    (total, scenario) => total + scenario.suggestedReplenishment,
    0,
  ),
};
