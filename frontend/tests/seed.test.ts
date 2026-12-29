import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateDaysOfCover, classifyStockStatus } from "../app/.server/services/calc";
import { generateSeedData, getSeedLineItemCount } from "../prisma/seed-data";

const ANCHOR = new Date("2026-12-29T00:00:00.000Z");

describe("deterministic seed", () => {
  it("produces identical output for the same anchor and slug", () => {
    const first = generateSeedData(ANCHOR, "northline-goods-demo");
    const second = generateSeedData(ANCHOR, "northline-goods-demo");
    assert.deepEqual(first, second);
    assert.equal(first.products.length, 30);
    assert.equal(first.locations.length, 3);
    assert.ok(first.meta.daysOfHistory >= 90);
    assert.ok(first.orders.length > 500);
    assert.ok(getSeedLineItemCount(first) > first.orders.length);
  });

  it("covers fast, slow, seasonal, low-stock, healthy and overstock SKUs", () => {
    const data = generateSeedData(ANCHOR);
    const buckets = new Set(data.products.map((product) => product.bucket));
    assert.deepEqual(
      [...buckets].sort(),
      ["Critical", "Healthy", "Low stock", "Overstock"],
    );
    assert.ok(data.products.some((product) => product.profile === "fast"));
    assert.ok(data.products.some((product) => product.profile === "slow"));
    assert.ok(data.products.some((product) => product.profile === "seasonal"));
    assert.ok(data.products.some((product) => product.season === "summer"));
    assert.ok(data.products.some((product) => product.season === "winter"));
    assert.ok(data.products.some((product) => product.season === "holiday"));
  });

  it("aligns seeded inventory with the calculated stock statuses", () => {
    const data = generateSeedData(ANCHOR);
    const demandStart = new Date(ANCHOR.getTime() - 30 * 86400000);
    const soldBySku = new Map<string, number>();
    for (const order of data.orders) {
      if (
        order.financialStatus !== "PAID" ||
        order.placedAt < demandStart ||
        order.placedAt >= ANCHOR
      ) {
        continue;
      }
      for (const item of order.lineItems) {
        soldBySku.set(item.sku, (soldBySku.get(item.sku) ?? 0) + item.quantity);
      }
    }

    const availableBySku = new Map<string, number>();
    for (const level of data.inventoryLevels) {
      availableBySku.set(
        level.sku,
        (availableBySku.get(level.sku) ?? 0) + level.available,
      );
    }

    const leadTimeByCode = new Map(
      data.suppliers.map((supplier) => [supplier.code, supplier.leadTimeDays]),
    );

    for (const product of data.products) {
      const avgDailyDemand = (soldBySku.get(product.sku) ?? 0) / 30;
      const days = calculateDaysOfCover(
        availableBySku.get(product.sku) ?? 0,
        avgDailyDemand,
      );
      const status = classifyStockStatus(
        days,
        leadTimeByCode.get(product.supplierCode) ?? 14,
      );
      assert.equal(status, product.bucket, `Mismatch for ${product.sku}`);
    }
  });
});
