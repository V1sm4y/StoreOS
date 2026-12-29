import type { Prisma } from "@prisma/client";
import { notFound } from "../errors";
import type { DatabaseClient } from "../db/prisma";
import {
  calculateInventoryValue,
  toMoney,
} from "./calc";
import type { DbProductStatus, ProductStatus } from "~/data/types";
import type { ProductDetailDto, ProductSummary } from "./types";

const PRODUCT_STATUS_LABEL: Record<DbProductStatus, ProductStatus> = {
  ACTIVE: "Active",
  DRAFT: "Draft",
  ARCHIVED: "Archived",
};
import type { z } from "zod";
import type { productIdSchema, productQuerySchema } from "./validation";

type ProductQuery = z.infer<typeof productQuerySchema>;
type ProductId = z.infer<typeof productIdSchema>;

const variantInclude = {
  product: { include: { supplier: true } },
  inventoryLevels: { include: { location: true } },
} satisfies Prisma.ProductVariantInclude;

export async function listProducts(
  client: DatabaseClient,
  storeId: string,
  query: ProductQuery,
): Promise<{ rows: ProductSummary[]; total: number; categories: string[] }> {
  const search = query.search?.trim();
  const where: Prisma.ProductWhereInput = {
    storeId,
    ...(query.category ? { category: query.category } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" } },
            { handle: { contains: search, mode: "insensitive" } },
            { category: { contains: search, mode: "insensitive" } },
            {
              variants: {
                some: {
                  storeId,
                  sku: { contains: search, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : {}),
    ...(query.sku
      ? { variants: { some: { storeId, sku: query.sku } } }
      : {}),
  };

  const orderBy = {
    [query.sort]: query.direction,
  } as Prisma.ProductOrderByWithRelationInput;

  const [products, total, categoryRows] = await Promise.all([
    client.product.findMany({
      where,
      include: { supplier: true, variants: { where: { storeId }, include: variantInclude } },
      orderBy,
      take: query.limit,
      skip: query.offset,
    }),
    client.product.count({ where }),
    client.product.findMany({
      where: { storeId },
      select: { category: true },
      distinct: ["category"],
    }),
  ]);

  return {
    rows: products.map((product) => mapProduct(product)),
    total,
    categories: categoryRows.map((row) => row.category).sort(),
  };
}

export async function getProductDetail(
  client: DatabaseClient,
  storeId: string,
  identifier: ProductId,
): Promise<ProductDetailDto> {
  const product = await client.product.findFirst({
    where: { storeId, OR: [{ id: identifier }, { handle: identifier }] },
    include: { supplier: true, variants: { where: { storeId }, include: variantInclude } },
  });
  if (!product) throw notFound("Product not found for this store.");

  const variantIds = product.variants.map((variant) => variant.id);
  const recentItems = await client.orderLineItem.findMany({
    where: {
      storeId,
      variantId: { in: variantIds },
      order: { storeId, financialStatus: "PAID" },
    },
    include: { order: { select: { orderNumber: true, placedAt: true } } },
    orderBy: { order: { placedAt: "desc" } },
    take: 25,
  });

  return {
    ...mapProduct(product),
    recentSales: recentItems.map((item) => ({
      orderNumber: item.order.orderNumber,
      placedAt: item.order.placedAt.toISOString(),
      sku: item.sku,
      quantity: item.quantity,
      totalPrice: toMoney(item.totalPrice),
    })),
  };
}

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: {
    supplier: true;
    variants: { include: typeof variantInclude };
  };
}>;

function mapProduct(product: ProductWithRelations): ProductSummary {
  const variants = product.variants.map((variant) => {
    const locations = variant.inventoryLevels.map((level) => ({
      locationId: level.locationId,
      name: level.location.name,
      code: level.location.code,
      available: level.available,
      reserved: level.reserved,
    }));
    return {
      id: variant.id,
      sku: variant.sku,
      title: variant.title,
      price: toMoney(variant.price),
      cost: toMoney(variant.cost),
      available: locations.reduce((sum, location) => sum + location.available, 0),
      reserved: locations.reduce((sum, location) => sum + location.reserved, 0),
      reorderPoint: variant.inventoryLevels.reduce(
        (sum, level) => sum + level.reorderPoint,
        0,
      ),
      locations,
    };
  });

  const totalAvailable = variants.reduce((sum, variant) => sum + variant.available, 0);
  const inventoryValue = calculateInventoryValue(
    variants.map((variant) => ({
      available: variant.available,
      unitCost: variant.cost,
    })),
  );

  return {
    id: product.id,
    title: product.title,
    handle: product.handle,
    description: product.description,
    category: product.category,
    status: PRODUCT_STATUS_LABEL[product.status],
    supplierName: product.supplier?.name ?? null,
    supplierLeadTimeDays: product.supplier?.leadTimeDays ?? null,
    variantCount: variants.length,
    totalAvailable,
    inventoryValue,
    variants,
  };
}
