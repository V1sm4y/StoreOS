import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  aggregateSkuSales,
  buildBusinessInsights,
  buildInventoryHealth,
  buildRevenueSeries,
  bucketSalesByPeriod,
  calculateDaysOfCover,
  classifyStockStatus,
  calculateInventoryValue,
  calculateOrderCounts,
  calculateReplenishment,
  calculateRevenue,
  getRangeBounds,
  roundMoney,
  toMoney,
} from "../app/.server/services/calc";

const NOW = new Date("2026-12-29T00:00:00.000Z");

describe("calculation helpers", () => {
  it("rounds money and converts decimal strings", () => {
    assert.equal(roundMoney(12.345), 12.35);
    assert.equal(toMoney("19.90"), 19.9);
    assert.equal(toMoney({ toString: () => "0.005" }), 0.01);
  });

  it("values inventory at cost", () => {
    const total = calculateInventoryValue([
      { available: 10, unitCost: 4.25 },
      { available: 3, unitCost: 12.5 },
    ]);
    assert.equal(total, 80);
  });

  it("handles zero demand and classifies stock status by cover and lead time", () => {
    assert.equal(calculateDaysOfCover(50, 0), null);
    assert.equal(calculateDaysOfCover(100, 2.5), 40);
    assert.equal(classifyStockStatus(null, 14), "Healthy");
    assert.equal(classifyStockStatus(5, 14), "Critical");
    assert.equal(classifyStockStatus(20, 28), "Low stock");
    assert.equal(classifyStockStatus(40, 14), "Healthy");
    assert.equal(classifyStockStatus(90, 14), "Overstock");
  });

  it("calculates replenishment against target cover", () => {
    assert.equal(calculateReplenishment(0, 0, 14), 0);
    assert.equal(calculateReplenishment(30, 2, 10, 45), 60);
    assert.equal(calculateReplenishment(200, 2, 10, 45), 0);
  });

  it("counts only paid revenue and summarizes orders", () => {
    const orders = [
      { totalAmount: 100, financialStatus: "PAID" as const, fulfillmentStatus: "FULFILLED" },
      { totalAmount: 75, financialStatus: "PENDING" as const, fulfillmentStatus: "UNFULFILLED" },
      { totalAmount: 50, financialStatus: "REFUNDED" as const, fulfillmentStatus: "CANCELLED" },
    ];
    assert.equal(calculateRevenue(orders), 100);
    assert.deepEqual(calculateOrderCounts(orders), {
      total: 3,
      paid: 1,
      pending: 1,
      refunded: 1,
      byFulfillment: { FULFILLED: 1, UNFULFILLED: 1, CANCELLED: 1 },
    });
  });

  it("builds equal-length current and prior revenue buckets", () => {
    const bounds = getRangeBounds("30d", NOW);
    const current = [
      { placedAt: new Date(bounds.currentStart.getTime() + 86400000), totalAmount: 120, financialStatus: "PAID" as const },
      { placedAt: new Date(bounds.currentStart.getTime() + 86400000), totalAmount: 80, financialStatus: "PENDING" as const },
    ];
    const previous = [
      { placedAt: new Date(bounds.previousStart.getTime() + 86400000), totalAmount: 90, financialStatus: "PAID" as const },
    ];
    const series = buildRevenueSeries(current, previous, "30d", NOW);
    assert.equal(series.length, 30);
    assert.equal(
      series.reduce((sum, point) => sum + point.revenue, 0),
      120,
    );
    assert.equal(series[1].previousRevenue, 90);
  });

  it("aggregates SKU sales and buckets by period", () => {
    const items = [
      {
        sku: "A",
        productTitle: "Alpha",
        variantTitle: "Standard",
        quantity: 3,
        totalPrice: 30,
        placedAt: new Date("2026-12-20T10:00:00Z"),
      },
      {
        sku: "A",
        productTitle: "Alpha",
        variantTitle: "Standard",
        quantity: 2,
        totalPrice: 20,
        placedAt: new Date("2026-12-21T10:00:00Z"),
      },
      {
        sku: "B",
        productTitle: "Beta",
        variantTitle: "Standard",
        quantity: 1,
        totalPrice: 15,
        placedAt: new Date("2026-12-20T10:00:00Z"),
      },
    ];
    const bySku = aggregateSkuSales(items, 30);
    assert.equal(bySku[0].sku, "A");
    assert.equal(bySku[0].unitsSold, 5);
    assert.equal(bySku[0].revenue, 50);
    assert.equal(bySku[0].avgDailyDemand, 0.2);

    const buckets = bucketSalesByPeriod(items, "day");
    assert.equal(buckets.length, 2);
    assert.equal(buckets[0].units, 4);
    assert.equal(buckets[0].revenue, 45);
  });

  it("builds health breakdown and rule-based insights", () => {
    const health = buildInventoryHealth([
      { stockStatus: "Critical" },
      { stockStatus: "Critical" },
      { stockStatus: "Healthy" },
    ]);
    assert.equal(health.find((slice) => slice.name === "Critical")?.value, 2);
    assert.equal(health.find((slice) => slice.name === "Overstock")?.value, 0);

    const insights = buildBusinessInsights({
      lowStockRows: [
        { name: "Stoneware Mug Set", sku: "NLG-002", daysOfCover: 5 },
      ],
      overstockCount: 2,
      revenueChangePct: -4.5,
      paidOrders: 12,
    });
    assert.ok(insights.some((insight) => insight.id === "ins-stockout"));
    assert.ok(insights.some((insight) => insight.id === "ins-overstock"));
    assert.ok(insights.some((insight) => insight.id === "ins-revenue"));
    assert.ok(insights.some((insight) => insight.id === "ins-simulated"));
  });
});
