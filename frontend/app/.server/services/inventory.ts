import { notFound } from "../errors";
import { DEMAND_WINDOW_DAYS } from "../config";
import type { DatabaseClient } from "../db/prisma";
import type { StockStatus } from "~/data/types";
import {
  aggregateSkuSales,
  buildInventoryHealth,
  calculateDaysOfCover,
  calculateInventoryValue,
  calculateReplenishment,
  classifyStockStatus,
  toMoney,
} from "./calc";
import type {
  HealthSlice,
  InventoryOverview,
  InventoryRow,
  SkuSalesPoint,
} from "./types";
import type { z } from "zod";
import type { inventoryQuerySchema, lowStockQuerySchema } from "./validation";

type InventoryQuery = z.infer<typeof inventoryQuerySchema>;
type LowStockQuery = z.infer<typeof lowStockQuerySchema>;

const STATUS_RANK: Record<StockStatus, number> = {
  Critical: 0,
  "Low stock": 1,
  Healthy: 2,
  Overstock: 3,
};

const DEFAULT_LEAD_TIME_DAYS = 14;

export function getDemandWindow(now = new Date()): { from: Date; to: Date } {
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const from = new Date(to.getTime());
  from.setUTCDate(from.getUTCDate() - DEMAND_WINDOW_DAYS);
  return { from, to };
}

export async function getSkuDemandMap(
  client: DatabaseClient,
  storeId: string,
  from: Date,
  to: Date,
): Promise<Map<string, SkuSalesPoint>> {
  const items = await client.orderLineItem.findMany({
    where: {
      storeId,
      order: {
        storeId,
        placedAt: { gte: from, lt: to },
        financialStatus: "PAID",
      },
    },
    select: { sku: true, productTitle: true, variantTitle: true, quantity: true, totalPrice: true },
  });

  const days = Math.max(
    1,
    Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)),
  );
  const aggregated = aggregateSkuSales(
    items.map((item) => ({
      ...item,
      totalPrice: toMoney(item.totalPrice),
    })),
    days,
  );
  return new Map(aggregated.map((entry) => [entry.sku, entry]));
}

export async function getInventoryRows(
  client: DatabaseClient,
  storeId: string,
  options: { locationId?: string; demandMap?: Map<string, SkuSalesPoint> } = {},
): Promise<InventoryRow[]> {
  const window = getDemandWindow();
  const demandMap =
    options.demandMap ??
    (await getSkuDemandMap(client, storeId, window.from, window.to));

  const variants = await client.productVariant.findMany({
    where: {
      storeId,
      product: { storeId, status: "ACTIVE" },
    },
    include: {
      product: {
        include: { supplier: true },
      },
      inventoryLevels: {
        where: {
          storeId,
          ...(options.locationId ? { locationId: options.locationId } : {}),
        },
        include: { location: true },
      },
    },
    orderBy: { sku: "asc" },
  });

  return variants.map((variant) => {
    const availableQuantity = variant.inventoryLevels.reduce(
      (sum, level) => sum + level.available,
      0,
    );
    const reorderPoint = variant.inventoryLevels.reduce(
      (sum, level) => sum + level.reorderPoint,
      0,
    );
    const leadTimeDays =
      variant.product.supplier?.leadTimeDays ?? DEFAULT_LEAD_TIME_DAYS;
    const unitCost = toMoney(variant.cost);
    const demand = demandMap.get(variant.sku);
    const unitsSold30d = demand?.unitsSold ?? 0;
    const avgDailyDemand = demand?.avgDailyDemand ?? 0;
    const daysOfCover = calculateDaysOfCover(availableQuantity, avgDailyDemand);

    return {
      id: variant.id,
      name: variant.product.title,
      sku: variant.sku,
      category: variant.product.category,
      availableQuantity,
      unitsSold30d,
      avgDailyDemand,
      reorderPoint,
      daysOfCover: daysOfCover ?? 0,
      stockStatus: classifyStockStatus(daysOfCover, leadTimeDays),
      replenishmentRecommendation: calculateReplenishment(
        availableQuantity,
        avgDailyDemand,
        leadTimeDays,
      ),
      unitCost,
      price: toMoney(variant.price),
      supplierLeadTimeDays: leadTimeDays,
      inventoryValue: calculateInventoryValue([{ available: availableQuantity, unitCost }]),
    };
  });
}

function sortInventoryRows(rows: InventoryRow[], sort: string, direction: "asc" | "desc") {
  const getValue = (row: InventoryRow): string | number => {
    switch (sort) {
      case "name":
        return row.name;
      case "sku":
        return row.sku;
      case "availableQuantity":
        return row.availableQuantity;
      case "unitsSold30d":
        return row.unitsSold30d;
      case "avgDailyDemand":
        return row.avgDailyDemand;
      case "daysOfCover":
        return row.daysOfCover;
      case "stockStatus":
        return STATUS_RANK[row.stockStatus];
      case "replenishmentRecommendation":
        return row.replenishmentRecommendation;
      default:
        return row.sku;
    }
  };

  const factor = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = getValue(a);
    const right = getValue(b);
    const result =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : String(left).localeCompare(String(right));
    return result * factor;
  });
}

export async function getInventoryLevels(
  client: DatabaseClient,
  storeId: string,
  query: InventoryQuery,
): Promise<InventoryOverview> {
  const [allRows, locations] = await Promise.all([
    getInventoryRows(client, storeId, { locationId: query.locationId }),
    client.inventoryLocation.findMany({
      where: { storeId, isActive: true },
      select: { id: true, name: true, code: true },
      orderBy: { code: "asc" },
    }),
  ]);

  const normalized = query.search?.trim().toLowerCase();
  const filtered = allRows.filter((row) => {
    const matchesSearch =
      !normalized ||
      row.name.toLowerCase().includes(normalized) ||
      row.sku.toLowerCase().includes(normalized) ||
      row.category.toLowerCase().includes(normalized);
    const matchesCategory = !query.category || row.category === query.category;
    const matchesStatus = query.status === "all" || row.stockStatus === query.status;
    const matchesSku = !query.sku || row.sku === query.sku;
    return matchesSearch && matchesCategory && matchesStatus && matchesSku;
  });

  const sorted = sortInventoryRows(filtered, query.sort, query.direction);
  const lowStockRows = allRows.filter(
    (row) => row.stockStatus === "Critical" || row.stockStatus === "Low stock",
  );

  return {
    rows: sorted.slice(query.offset, query.offset + query.limit),
    total: sorted.length,
    categories: [...new Set(allRows.map((row) => row.category))].sort(),
    locations,
    inventoryValue: roundMoney(
      allRows.reduce((sum, row) => sum + row.inventoryValue, 0),
    ),
    lowStockCount: lowStockRows.length,
    totalReplenishment: allRows.reduce(
      (sum, row) => sum + row.replenishmentRecommendation,
      0,
    ),
    health: buildInventoryHealth(allRows),
  };
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export async function getLowStockAlerts(
  client: DatabaseClient,
  storeId: string,
  query: LowStockQuery,
): Promise<{ rows: InventoryRow[]; total: number }> {
  const allRows = await getInventoryRows(client, storeId, {
    locationId: query.locationId,
  });
  const alerts = allRows
    .filter(
      (row) =>
        (row.stockStatus === "Critical" || row.stockStatus === "Low stock") &&
        (!query.category || row.category === query.category),
    )
    .sort((a, b) => a.daysOfCover - b.daysOfCover);

  return {
    rows: alerts.slice(0, query.limit),
    total: alerts.length,
  };
}

export async function getInventoryHealth(
  client: DatabaseClient,
  storeId: string,
): Promise<HealthSlice[]> {
  const rows = await getInventoryRows(client, storeId);
  return buildInventoryHealth(rows);
}

export async function calculateStoreInventoryValue(
  client: DatabaseClient,
  storeId: string,
): Promise<number> {
  const levels = await client.inventoryLevel.findMany({
    where: { storeId, variant: { storeId } },
    select: { available: true, variant: { select: { cost: true } } },
  });
  return calculateInventoryValue(
    levels.map((level) => ({
      available: level.available,
      unitCost: toMoney(level.variant.cost),
    })),
  );
}

export async function getInventoryBySku(
  client: DatabaseClient,
  storeId: string,
  sku: string,
) {
  const variant = await client.productVariant.findFirst({
    where: { storeId, sku },
    include: {
      product: { include: { supplier: true } },
      inventoryLevels: {
        where: { storeId },
        include: { location: true },
        orderBy: { location: { code: "asc" } },
      },
    },
  });
  if (!variant) throw notFound(`SKU ${sku} was not found for this store.`);

  const window = getDemandWindow();
  const demandMap = await getSkuDemandMap(client, storeId, window.from, window.to);
  const demand = demandMap.get(variant.sku);
  const availableQuantity = variant.inventoryLevels.reduce(
    (sum, level) => sum + level.available,
    0,
  );
  const avgDailyDemand = demand?.avgDailyDemand ?? 0;
  const leadTimeDays = variant.product.supplier?.leadTimeDays ?? DEFAULT_LEAD_TIME_DAYS;
  const daysOfCover = calculateDaysOfCover(availableQuantity, avgDailyDemand);

  return {
    sku: variant.sku,
    title: variant.title,
    productTitle: variant.product.title,
    category: variant.product.category,
    price: toMoney(variant.price),
    unitCost: toMoney(variant.cost),
    availableQuantity,
    unitsSold30d: demand?.unitsSold ?? 0,
    avgDailyDemand,
    daysOfCover: daysOfCover ?? 0,
    reorderPoint: variant.inventoryLevels.reduce((sum, level) => sum + level.reorderPoint, 0),
    supplierLeadTimeDays: leadTimeDays,
    stockStatus: classifyStockStatus(daysOfCover, leadTimeDays),
    replenishmentRecommendation: calculateReplenishment(
      availableQuantity,
      avgDailyDemand,
      leadTimeDays,
    ),
    locations: variant.inventoryLevels.map((level) => ({
      locationId: level.locationId,
      name: level.location.name,
      code: level.location.code,
      available: level.available,
      reserved: level.reserved,
      reorderPoint: level.reorderPoint,
    })),
  };
}

export async function getInventoryByLocation(
  client: DatabaseClient,
  storeId: string,
  locationId: string,
) {
  const location = await client.inventoryLocation.findFirst({
    where: { storeId, id: locationId },
  });
  if (!location) throw notFound("Inventory location not found for this store.");

  const rows = await getInventoryRows(client, storeId, { locationId });
  return {
    location: { id: location.id, name: location.name, code: location.code },
    rows,
    total: rows.length,
    inventoryValue: roundMoney(rows.reduce((sum, row) => sum + row.inventoryValue, 0)),
    lowStockCount: rows.filter(
      (row) => row.stockStatus === "Critical" || row.stockStatus === "Low stock",
    ).length,
  };
}
