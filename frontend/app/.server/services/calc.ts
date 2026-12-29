import type {
  BusinessInsight,
  OrderFinancialStatus,
  RevenuePoint,
  RevenueRange,
  StockStatus,
} from "~/data/types";
import { TARGET_COVER_DAYS } from "../config";
import type { HealthSlice } from "./types";

const HEALTH_COLORS: Record<StockStatus, string> = {
  Healthy: "#10b981",
  "Low stock": "#f59e0b",
  Critical: "#f43f5e",
  Overstock: "#6366f1",
};

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function toMoney(value: number | string | { toString(): string }): number {
  return roundMoney(Number(value.toString()));
}

export function calculateInventoryValue(
  entries: Array<{ available: number; unitCost: number }>,
): number {
  return roundMoney(
    entries.reduce((total, entry) => total + entry.available * entry.unitCost, 0),
  );
}

export function calculateDaysOfCover(
  available: number,
  avgDailyDemand: number,
): number | null {
  if (avgDailyDemand <= 0) return null;
  return Number((available / avgDailyDemand).toFixed(1));
}

export function classifyStockStatus(
  daysOfCover: number | null,
  leadTimeDays: number,
): StockStatus {
  if (daysOfCover === null) return "Healthy";
  if (daysOfCover < Math.max(10, leadTimeDays * 0.6)) return "Critical";
  if (daysOfCover < Math.max(24, leadTimeDays + 7)) return "Low stock";
  if (daysOfCover > 75) return "Overstock";
  return "Healthy";
}

export function calculateReplenishment(
  available: number,
  avgDailyDemand: number,
  leadTimeDays: number,
  targetCoverDays = TARGET_COVER_DAYS,
): number {
  if (avgDailyDemand <= 0) return 0;
  const effectiveLeadTime = Math.max(leadTimeDays, 1);
  const target = Math.max(targetCoverDays, effectiveLeadTime + 7);
  return Math.max(0, Math.ceil(avgDailyDemand * target - available));
}

export function calculateRevenue(
  orders: Array<{ totalAmount: number; financialStatus: OrderFinancialStatus }>,
): number {
  return roundMoney(
    orders
      .filter((order) => order.financialStatus === "PAID")
      .reduce((total, order) => total + order.totalAmount, 0),
  );
}

export function calculateOrderCounts<
  T extends {
    financialStatus: OrderFinancialStatus;
    fulfillmentStatus: string;
  },
>(orders: T[]) {
  return {
    total: orders.length,
    paid: orders.filter((order) => order.financialStatus === "PAID").length,
    pending: orders.filter((order) => order.financialStatus === "PENDING").length,
    refunded: orders.filter((order) => order.financialStatus === "REFUNDED").length,
    byFulfillment: orders.reduce<Record<string, number>>((counts, order) => {
      counts[order.fulfillmentStatus] = (counts[order.fulfillmentStatus] ?? 0) + 1;
      return counts;
    }, {}),
  };
}

export function getRangeBounds(range: RevenueRange, now = new Date()) {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const days = range === "30d" ? 30 : range === "90d" ? 90 : 365;
  const currentStart = new Date(end.getTime());
  currentStart.setUTCDate(currentStart.getUTCDate() - days);
  const previousStart = new Date(currentStart.getTime());
  previousStart.setUTCDate(previousStart.getUTCDate() - days);
  return {
    days,
    bucket: (range === "30d" ? "day" : range === "90d" ? "week" : "month") as
      | "day"
      | "week"
      | "month",
    currentStart,
    currentEnd: end,
    previousStart,
    previousEnd: currentStart,
  };
}

function utcKey(date: Date, bucket: "day" | "week" | "month"): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  if (bucket === "month") return `${year}-${month}`;
  if (bucket === "day") return `${year}-${month}-${day}`;
  const dayOfWeek = (date.getUTCDay() + 6) % 7;
  const weekStart = new Date(date.getTime());
  weekStart.setUTCDate(weekStart.getUTCDate() - dayOfWeek);
  return `${weekStart.getUTCFullYear()}-${String(weekStart.getUTCMonth() + 1).padStart(2, "0")}-${String(weekStart.getUTCDate()).padStart(2, "0")}`;
}

function labelForKey(key: string, bucket: "day" | "week" | "month"): string {
  if (bucket === "month") {
    const monthIndex = Number(key.slice(5, 7)) - 1;
    return new Date(Date.UTC(2000, monthIndex, 1)).toLocaleDateString("en-US", {
      month: "short",
      timeZone: "UTC",
    });
  }
  const date = new Date(`${key}T00:00:00Z`);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function buildRevenueSeries(
  currentOrders: Array<{ placedAt: Date; totalAmount: number; financialStatus: OrderFinancialStatus }>,
  previousOrders: Array<{ placedAt: Date; totalAmount: number; financialStatus: OrderFinancialStatus }>,
  range: RevenueRange,
  now = new Date(),
): RevenuePoint[] {
  const bounds = getRangeBounds(range, now);
  const currentMap = new Map<string, { revenue: number; orders: number }>();
  const previousMap = new Map<string, number>();

  for (const order of currentOrders) {
    if (order.financialStatus !== "PAID") continue;
    const key = utcKey(order.placedAt, bounds.bucket);
    const bucket = currentMap.get(key) ?? { revenue: 0, orders: 0 };
    bucket.revenue += order.totalAmount;
    bucket.orders += 1;
    currentMap.set(key, bucket);
  }

  for (const order of previousOrders) {
    if (order.financialStatus !== "PAID") continue;
    const key = utcKey(order.placedAt, bounds.bucket);
    previousMap.set(key, (previousMap.get(key) ?? 0) + order.totalAmount);
  }

  const keys: string[] = [];
  const cursor = new Date(bounds.currentStart.getTime());
  while (cursor < bounds.currentEnd) {
    const key = utcKey(cursor, bounds.bucket);
    if (!keys.includes(key)) keys.push(key);
    if (bounds.bucket === "month") cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + (bounds.bucket === "week" ? 7 : 1));
  }

  const priorKeys: string[] = [];
  const priorCursor = new Date(bounds.previousStart.getTime());
  while (priorCursor < bounds.previousEnd) {
    const key = utcKey(priorCursor, bounds.bucket);
    if (!priorKeys.includes(key)) priorKeys.push(key);
    if (bounds.bucket === "month") priorCursor.setUTCMonth(priorCursor.getUTCMonth() + 1);
    else priorCursor.setUTCDate(priorCursor.getUTCDate() + (bounds.bucket === "week" ? 7 : 1));
  }

  return keys.map((key, index) => {
    const bucket = currentMap.get(key);
    const priorKey = priorKeys[Math.min(index, priorKeys.length - 1)];
    return {
      period: labelForKey(key, bounds.bucket),
      revenue: roundMoney(bucket?.revenue ?? 0),
      orders: bucket?.orders ?? 0,
      previousRevenue: roundMoney(priorKey ? (previousMap.get(priorKey) ?? 0) : 0),
    };
  });
}

export function aggregateSkuSales<
  T extends {
    sku: string;
    productTitle: string;
    variantTitle: string;
    quantity: number;
    totalPrice: number;
  },
>(lineItems: T[], windowDays = 30) {
  const map = new Map<
    string,
    {
      sku: string;
      productTitle: string;
      variantTitle: string;
      unitsSold: number;
      revenue: number;
    }
  >();

  for (const item of lineItems) {
    const entry = map.get(item.sku) ?? {
      sku: item.sku,
      productTitle: item.productTitle,
      variantTitle: item.variantTitle,
      unitsSold: 0,
      revenue: 0,
    };
    entry.unitsSold += item.quantity;
    entry.revenue += item.totalPrice;
    map.set(item.sku, entry);
  }

  return [...map.values()]
    .map((entry) => ({
      ...entry,
      revenue: roundMoney(entry.revenue),
      avgDailyDemand: Number((entry.unitsSold / Math.max(1, windowDays)).toFixed(1)),
    }))
    .sort((a, b) => b.unitsSold - a.unitsSold);
}

export function bucketSalesByPeriod<
  T extends { placedAt: Date; quantity: number; totalPrice: number },
>(items: T[], granularity: "day" | "week" | "month") {
  const buckets = new Map<string, { period: string; units: number; revenue: number }>();
  for (const item of items) {
    const key = utcKey(item.placedAt, granularity);
    const bucket = buckets.get(key) ?? {
      period: labelForKey(key, granularity),
      units: 0,
      revenue: 0,
    };
    bucket.units += item.quantity;
    bucket.revenue += item.totalPrice;
    buckets.set(key, bucket);
  }
  return [...buckets.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, bucket]) => ({
      period: bucket.period,
      units: bucket.units,
      revenue: roundMoney(bucket.revenue),
    }));
}

export function buildInventoryHealth(items: Array<{ stockStatus: StockStatus }>): HealthSlice[] {
  const counts: Record<StockStatus, number> = {
    Healthy: 0,
    "Low stock": 0,
    Critical: 0,
    Overstock: 0,
  };
  for (const item of items) {
    counts[item.stockStatus] += 1;
  }
  return (Object.keys(counts) as StockStatus[]).map((name) => ({
    name,
    value: counts[name],
    color: HEALTH_COLORS[name],
  }));
}

export function buildBusinessInsights(input: {
  lowStockRows: Array<{ name: string; sku: string; daysOfCover: number | null }>;
  overstockCount: number;
  revenueChangePct: number;
  paidOrders: number;
}): BusinessInsight[] {
  const insights: BusinessInsight[] = [];
  const urgent = input.lowStockRows
    .filter((row) => row.daysOfCover !== null && row.daysOfCover < 10)
    .sort((a, b) => (a.daysOfCover ?? 0) - (b.daysOfCover ?? 0));

  if (urgent.length > 0) {
    insights.push({
      id: "ins-stockout",
      severity: "warning",
      title: `${urgent.length} SKU${urgent.length === 1 ? "" : "s"} below 10 days of cover`,
      description: `${urgent
        .slice(0, 3)
        .map((row) => row.name)
        .join(", ")} require replenishment review based on simulated 30-day demand.`,
      actionLabel: "Review inventory",
      actionTo: "/inventory",
    });
  }

  if (input.overstockCount > 0) {
    insights.push({
      id: "ins-overstock",
      severity: "opportunity",
      title: `${input.overstockCount} overstocked SKU${input.overstockCount === 1 ? "" : "s"} detected`,
      description:
        "Stock above 75 days of cover may tie up working capital. Review before placing new purchase orders.",
      actionLabel: "Inspect inventory",
      actionTo: "/inventory",
    });
  }

  insights.push({
    id: "ins-revenue",
    severity: input.revenueChangePct >= 0 ? "opportunity" : "warning",
    title: `Revenue ${input.revenueChangePct >= 0 ? "grew" : "declined"} ${Math.abs(input.revenueChangePct).toFixed(1)}% vs. prior period`,
    description: `Based on ${input.paidOrders} paid simulated orders in the selected window.`,
    actionLabel: "View orders",
    actionTo: "/orders",
  });

  insights.push({
    id: "ins-simulated",
    severity: "info",
    title: "All records are simulated demonstration data",
    description:
      "Orders, products, inventory and suppliers come from the deterministic seed. No Shopify store is connected.",
    actionLabel: "View integrations",
    actionTo: "/integrations",
  });

  return insights;
}
