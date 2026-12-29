import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DatabaseClient } from "../app/.server/db/prisma";
import { getStoreContext, resolveStoreContext } from "../app/.server/db/tenant";
import { AppError } from "../app/.server/errors";
import { getRevenueOverTime } from "../app/.server/services/analytics";
import {
  getInventoryByLocation,
  getInventoryBySku,
  getInventoryRows,
  getSkuDemandMap,
} from "../app/.server/services/inventory";
import { listOrders } from "../app/.server/services/orders";
import { getProductDetail, listProducts } from "../app/.server/services/products";
import {
  inventoryQuerySchema,
  orderQuerySchema,
  productQuerySchema,
} from "../app/.server/services/validation";

interface RecordedCall {
  model: string;
  operation: string;
  args: Record<string, any>;
}

function createFakeClient(responses: Record<string, any> = {}) {
  const calls: RecordedCall[] = [];

  function delegate(model: string) {
    return {
      findFirst: async (args: Record<string, any> = {}) => {
        calls.push({ model, operation: "findFirst", args });
        return responses[`${model}.findFirst`] ?? null;
      },
      findMany: async (args: Record<string, any> = {}) => {
        calls.push({ model, operation: "findMany", args });
        return responses[`${model}.findMany`] ?? [];
      },
      count: async (args: Record<string, any> = {}) => {
        calls.push({ model, operation: "count", args });
        return responses[`${model}.count`] ?? 0;
      },
      aggregate: async (args: Record<string, any> = {}) => {
        calls.push({ model, operation: "aggregate", args });
        return responses[`${model}.aggregate`] ?? { _sum: {}, _count: { _all: 0 } };
      },
    };
  }

  const client = {
    store: delegate("store"),
    inventoryLocation: delegate("inventoryLocation"),
    supplier: delegate("supplier"),
    product: delegate("product"),
    productVariant: delegate("productVariant"),
    inventoryLevel: delegate("inventoryLevel"),
    order: delegate("order"),
    orderLineItem: delegate("orderLineItem"),
    purchaseOrder: delegate("purchaseOrder"),
    purchaseOrderLineItem: delegate("purchaseOrderLineItem"),
  } as unknown as DatabaseClient;

  return { client, calls };
}

function findCalls(
  calls: RecordedCall[],
  model: string,
  operation?: string,
): RecordedCall[] {
  return calls.filter(
    (call) => call.model === model && (!operation || call.operation === operation),
  );
}

const STORE_A = "store_a";
const STORE_B = "store_b";

describe("store tenant isolation", () => {
  it("resolves the requested store and rejects missing tenants", async () => {
    const { client, calls } = createFakeClient({
      "store.findFirst": {
        id: STORE_A,
        slug: "store-a",
        name: "Store A",
        currency: "USD",
        isSimulated: true,
      },
    });

    const context = await resolveStoreContext(
      new Request("https://storeos.example/api/overview", {
        headers: { "x-store-id": STORE_A },
      }),
      client,
    );
    assert.equal(context.storeId, STORE_A);
    assert.deepEqual(findCalls(calls, "store", "findFirst")[0].args.where, {
      id: STORE_A,
    });

    const bySlug = await getStoreContext({ storeSlug: "store-a" }, client);
    assert.equal(bySlug.storeId, STORE_A);
    assert.deepEqual(findCalls(calls, "store", "findFirst")[1].args.where, {
      slug: "store-a",
    });

    const missing = createFakeClient();
    await assert.rejects(
      () => getStoreContext({ storeId: STORE_B }, missing.client),
      (error: unknown) => error instanceof AppError && error.status === 404,
    );
  });

  it("scopes demand and inventory queries to the store", async () => {
    const { client, calls } = createFakeClient();
    const window = { from: new Date("2026-11-29T00:00:00Z"), to: new Date("2026-12-29T00:00:00Z") };

    await getSkuDemandMap(client, STORE_A, window.from, window.to);
    const lineCalls = findCalls(calls, "orderLineItem", "findMany");
    assert.equal(lineCalls.length, 1);
    assert.equal(lineCalls[0].args.where.storeId, STORE_A);
    assert.equal(lineCalls[0].args.where.order.storeId, STORE_A);

    await getInventoryRows(client, STORE_A, { demandMap: new Map() });
    const variantCalls = findCalls(calls, "productVariant", "findMany");
    assert.equal(variantCalls.length, 1);
    assert.equal(variantCalls[0].args.where.storeId, STORE_A);
    assert.equal(variantCalls[0].args.where.product.storeId, STORE_A);
    assert.equal(variantCalls[0].args.include.inventoryLevels.where.storeId, STORE_A);
  });

  it("scopes product listing and detail lookups", async () => {
    const product = {
      id: "prod_a",
      storeId: STORE_A,
      supplierId: null,
      supplier: null,
      title: "Product A",
      handle: "product-a",
      description: null,
      category: "Kitchen",
      status: "ACTIVE",
      variants: [],
    };
    const { client, calls } = createFakeClient({
      "product.findMany": [product],
      "product.findFirst": product,
    });

    await listProducts(client, STORE_A, productQuerySchema.parse({}));
    for (const call of findCalls(calls, "product")) {
      assert.equal(call.args.where.storeId, STORE_A);
      if (call.args.include?.variants) {
        assert.equal(call.args.include.variants.where.storeId, STORE_A);
      }
    }

    await getProductDetail(client, STORE_A, "product-a");
    const detailCall = findCalls(calls, "product", "findFirst")[0];
    assert.equal(detailCall.args.where.storeId, STORE_A);
    assert.equal(detailCall.args.include.variants.where.storeId, STORE_A);
    const recentSalesCalls = findCalls(calls, "orderLineItem", "findMany");
    assert.equal(recentSalesCalls[0].args.where.storeId, STORE_A);
    assert.equal(recentSalesCalls[0].args.where.order.storeId, STORE_A);
  });

  it("scopes order listing and revenue analytics", async () => {
    const { client, calls } = createFakeClient();

    await listOrders(client, STORE_A, orderQuerySchema.parse({}));
    for (const call of findCalls(calls, "order", "findMany")) {
      assert.equal(call.args.where.storeId, STORE_A);
    }

    await getRevenueOverTime(client, STORE_A, "30d", new Date("2026-12-29T00:00:00Z"));
    for (const call of findCalls(calls, "order", "findMany")) {
      assert.equal(call.args.where.storeId, STORE_A);
    }
  });

  it("does not expose SKUs or locations from another store", async () => {
    const { client, calls } = createFakeClient();
    const notFoundError = (error: unknown) =>
      error instanceof AppError && error.status === 404;

    await assert.rejects(
      () => getInventoryBySku(client, STORE_B, "NLG-001"),
      notFoundError,
    );
    assert.equal(findCalls(calls, "productVariant", "findFirst")[0].args.where.storeId, STORE_B);

    await assert.rejects(
      () => getInventoryByLocation(client, STORE_B, "loc_other"),
      notFoundError,
    );
    assert.equal(
      findCalls(calls, "inventoryLocation", "findFirst")[0].args.where.storeId,
      STORE_B,
    );
  });
});
