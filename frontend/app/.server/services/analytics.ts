import { badRequest } from "../errors";
import type { DatabaseClient } from "../db/prisma";
import type { StoreContext } from "../db/tenant";
import type { MetricSummary, RevenueRange } from "~/data/types";
import {
  aggregateSkuSales,
  buildBusinessInsights,
  buildRevenueSeries,
  bucketSalesByPeriod,
  calculateRevenue,
  getRangeBounds,
  toMoney,
} from "./calc";
import {
  calculateStoreInventoryValue,
  getInventoryRows,
  getInventoryHealth,
} from "./inventory";
import { getRecentOrders } from "./orders";
import type {
  DashboardOverview,
  SalesHistoryResponse,
} from "./types";
import { parseDateParam, type salesHistoryQuerySchema } from "./validation";
import type { z } from "zod";

type SalesHistoryQuery = z.infer<typeof salesHistoryQuerySchema>;

export async function getRevenueOverTime(
  client: DatabaseClient,
  storeId: string,
  range: RevenueRange,
  now = new Date(),
) {
  const bounds = getRangeBounds(range, now);
  const orders = await client.order.findMany({
    where: {
      storeId,
      placedAt: { gte: bounds.previousStart, lt: bounds.currentEnd },
    },
    select: { placedAt: true, totalAmount: true, financialStatus: true },
    orderBy: { placedAt: "asc" },
  });

  const currentOrders = orders.filter(
    (order) =>
      order.placedAt >= bounds.currentStart && order.placedAt < bounds.currentEnd,
  );
  const previousOrders = orders.filter(
    (order) =>
      order.placedAt >= bounds.previousStart && order.placedAt < bounds.currentStart,
  );

  const totalRevenue = calculateRevenue(
    currentOrders.map((order) => ({
      totalAmount: toMoney(order.totalAmount),
      financialStatus: order.financialStatus,
    })),
  );
  const previousRevenue = calculateRevenue(
    previousOrders.map((order) => ({
      totalAmount: toMoney(order.totalAmount),
      financialStatus: order.financialStatus,
    })),
  );

  return {
    series: buildRevenueSeries(
      currentOrders.map((order) => ({
        ...order,
        totalAmount: toMoney(order.totalAmount),
      })),
      previousOrders.map((order) => ({
        ...order,
        totalAmount: toMoney(order.totalAmount),
      })),
      range,
      now,
    ),
    totalRevenue,
    previousRevenue,
    totalOrders: currentOrders.length,
    previousOrders: previousOrders.length,
    revenueChangePct:
      previousRevenue > 0
        ? ((totalRevenue - previousRevenue) / previousRevenue) * 100
        : 0,
    ordersChangePct:
      previousOrders.length > 0
        ? ((currentOrders.length - previousOrders.length) / previousOrders.length) * 100
        : 0,
    bounds,
  };
}

export async function getHistoricalSkuSales(
  client: DatabaseClient,
  storeId: string,
  query: SalesHistoryQuery,
): Promise<SalesHistoryResponse> {
  const now = new Date();
  const defaultTo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const defaultFrom = new Date(defaultTo.getTime());
  defaultFrom.setUTCDate(defaultFrom.getUTCDate() - 90);

  const from = parseDateParam(query.from, "from") ?? defaultFrom;
  const to = parseDateParam(query.to, "to") ?? defaultTo;
  if (from >= to) {
    throw badRequest("Invalid date range: from must be before to.");
  }

  const items = await client.orderLineItem.findMany({
    where: {
      storeId,
      ...(query.sku ? { sku: query.sku } : {}),
      order: {
        storeId,
        placedAt: { gte: from, lt: to },
        financialStatus: "PAID",
      },
    },
    select: {
      sku: true,
      productTitle: true,
      variantTitle: true,
      quantity: true,
      totalPrice: true,
      order: { select: { placedAt: true } },
    },
    orderBy: { order: { placedAt: "asc" } },
    take: query.limit * 20,
  });

  const normalized = items.map((item) => ({
    sku: item.sku,
    productTitle: item.productTitle,
    variantTitle: item.variantTitle,
    quantity: item.quantity,
    totalPrice: toMoney(item.totalPrice),
    placedAt: item.order.placedAt,
  }));

  const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400000));

  return {
    granularity: query.granularity,
    from: from.toISOString(),
    to: to.toISOString(),
    buckets: bucketSalesByPeriod(normalized, query.granularity),
    bySku: aggregateSkuSales(normalized, days).slice(0, query.limit),
  };
}

function formatChange(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

export async function getDashboardOverview(
  client: DatabaseClient,
  storeContext: StoreContext,
  range: RevenueRange,
  now = new Date(),
): Promise<DashboardOverview> {
  const [revenueData, rows, inventoryValue, recentOrders] = await Promise.all([
    getRevenueOverTime(client, storeContext.storeId, range, now),
    getInventoryRows(client, storeContext.storeId),
    calculateStoreInventoryValue(client, storeContext.storeId),
    getRecentOrders(client, storeContext.storeId, 8),
  ]);

  const health = await getInventoryHealth(client, storeContext.storeId);
  const lowStockRows = rows.filter(
    (row) => row.stockStatus === "Critical" || row.stockStatus === "Low stock",
  );
  const overstockCount = rows.filter((row) => row.stockStatus === "Overstock").length;
  const skuCount = rows.length;

  const metrics: MetricSummary[] = [
    {
      label: "Total revenue",
      value: `$${Math.round(revenueData.totalRevenue).toLocaleString("en-US")}`,
      change: formatChange(revenueData.revenueChangePct),
      trend:
        Math.abs(revenueData.revenueChangePct) < 0.05
          ? "flat"
          : revenueData.revenueChangePct > 0
            ? "up"
            : "down",
      positive: revenueData.revenueChangePct >= 0,
      footnote: `vs. $${Math.round(revenueData.previousRevenue).toLocaleString("en-US")} prior ${range === "12m" ? "year" : "period"}`,
    },
    {
      label: "Total orders",
      value: revenueData.totalOrders.toLocaleString("en-US"),
      change: formatChange(revenueData.ordersChangePct),
      trend:
        Math.abs(revenueData.ordersChangePct) < 0.05
          ? "flat"
          : revenueData.ordersChangePct > 0
            ? "up"
            : "down",
      positive: revenueData.ordersChangePct >= 0,
      footnote: `vs. ${revenueData.previousOrders} in prior period`,
    },
    {
      label: "Inventory value",
      value: `$${Math.round(inventoryValue).toLocaleString("en-US")}`,
      change: `${skuCount} variants`,
      trend: "flat",
      positive: true,
      footnote: "At cost across active inventory",
    },
    {
      label: "Low-stock products",
      value: String(lowStockRows.length),
      change: `${lowStockRows.length} alerts`,
      trend: lowStockRows.length > 0 ? "down" : "flat",
      positive: lowStockRows.length === 0,
      footnote: "Critical and low-stock SKUs",
    },
  ];

  const insights = buildBusinessInsights({
    lowStockRows,
    overstockCount,
    revenueChangePct: revenueData.revenueChangePct,
    paidOrders: revenueData.totalOrders,
  });

  return {
    store: storeContext,
    range,
    metrics,
    revenueOverTime: revenueData.series,
    inventoryHealth: health,
    recentOrders,
    insights,
    totalRevenue: revenueData.totalRevenue,
    totalOrders: revenueData.totalOrders,
    inventoryValue,
    lowStockCount: lowStockRows.length,
  };
}
