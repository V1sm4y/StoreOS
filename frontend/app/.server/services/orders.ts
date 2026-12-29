import type { Prisma } from "@prisma/client";
import { notFound } from "../errors";
import type { DatabaseClient } from "../db/prisma";
import type {
  FulfillmentStatus,
  OrderFinancialStatus,
  PaymentStatus,
} from "~/data/types";
import { calculateOrderCounts, calculateRevenue, toMoney } from "./calc";
import type { OrderRow } from "./types";
import { parseDateParam } from "./validation";
import type { z } from "zod";
import type { orderQuerySchema } from "./validation";

type OrderQuery = z.infer<typeof orderQuerySchema>;

const FULFILLMENT_LABEL: Record<string, FulfillmentStatus> = {
  FULFILLED: "Fulfilled",
  UNFULFILLED: "Unfulfilled",
  PARTIALLY_FULFILLED: "Partially fulfilled",
  CANCELLED: "Cancelled",
};

const PAYMENT_LABEL: Record<string, PaymentStatus> = {
  PAID: "Paid",
  PENDING: "Pending",
  REFUNDED: "Refunded",
};

const orderWithItems = {
  lineItems: { select: { quantity: true } },
} satisfies Prisma.OrderInclude;

type OrderWithItems = Prisma.OrderGetPayload<{ include: typeof orderWithItems }>;

export function formatOrderDate(date: Date): string {
  const day = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${day} · ${hours}:${minutes}`;
}

export function mapOrder(order: OrderWithItems): OrderRow {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    customer: order.customerName ?? "Guest customer",
    email: order.customerEmail ?? "",
    date: formatOrderDate(order.placedAt),
    items: order.lineItems.reduce((sum, item) => sum + item.quantity, 0),
    total: toMoney(order.totalAmount),
    fulfillment: FULFILLMENT_LABEL[order.fulfillmentStatus] ?? "Cancelled",
    payment: PAYMENT_LABEL[order.financialStatus] ?? "Pending",
    channel: order.channel,
  };
}

export async function listOrders(
  client: DatabaseClient,
  storeId: string,
  query: OrderQuery,
): Promise<{
  rows: OrderRow[];
  total: number;
  revenue: number;
  counts: ReturnType<typeof calculateOrderCounts>;
}> {
  const from = parseDateParam(query.from, "from");
  const to = parseDateParam(query.to, "to");
  const search = query.search?.trim();

  const where: Prisma.OrderWhereInput = {
    storeId,
    ...(query.fulfillment !== "all"
      ? { fulfillmentStatus: query.fulfillment as Prisma.EnumOrderFulfillmentStatusFilter }
      : {}),
    ...(query.financial !== "all"
      ? { financialStatus: query.financial as Prisma.EnumOrderFinancialStatusFilter }
      : {}),
    ...(from || to
      ? {
          placedAt: {
            ...(from ? { gte: from } : {}),
            ...(to ? { lte: to } : {}),
          },
        }
      : {}),
    ...(search
      ? {
          OR: [
            { orderNumber: { contains: search, mode: "insensitive" } },
            { customerName: { contains: search, mode: "insensitive" } },
            { customerEmail: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const orderBy = {
    [query.sort === "date" ? "placedAt" : query.sort]: query.direction,
  } as Prisma.OrderOrderByWithRelationInput;

  const allOrders = await client.order.findMany({
    where,
    include: orderWithItems,
    orderBy,
  });

  return {
    rows: allOrders
      .slice(query.offset, query.offset + query.limit)
      .map((order) => mapOrder(order)),
    total: allOrders.length,
    revenue: calculateRevenue(
      allOrders.map((order) => ({
        totalAmount: toMoney(order.totalAmount),
        financialStatus: order.financialStatus,
      })),
    ),
    counts: calculateOrderCounts(allOrders),
  };
}

export async function getRecentOrders(
  client: DatabaseClient,
  storeId: string,
  take = 8,
): Promise<OrderRow[]> {
  const orders = await client.order.findMany({
    where: { storeId },
    include: orderWithItems,
    orderBy: { placedAt: "desc" },
    take,
  });
  return orders.map(mapOrder);
}

export async function getOrderDetail(
  client: DatabaseClient,
  storeId: string,
  orderId: string,
) {
  const order = await client.order.findFirst({
    where: { storeId, OR: [{ id: orderId }, { orderNumber: orderId }] },
    include: {
      lineItems: { where: { storeId } },
    },
  });
  if (!order) throw notFound("Order not found for this store.");

  return {
    ...mapOrder({ ...order, lineItems: order.lineItems }),
    subtotal: toMoney(order.subtotalAmount),
    discount: toMoney(order.discountAmount),
    shipping: toMoney(order.shippingAmount),
    tax: toMoney(order.taxAmount),
    currency: order.currency,
    placedAt: order.placedAt.toISOString(),
    lineItems: order.lineItems.map((item) => ({
      id: item.id,
      sku: item.sku,
      productTitle: item.productTitle,
      variantTitle: item.variantTitle,
      quantity: item.quantity,
      unitPrice: toMoney(item.unitPrice),
      totalPrice: toMoney(item.totalPrice),
      unitCost: toMoney(item.unitCost),
    })),
  };
}

export async function getRevenueTotal(
  client: DatabaseClient,
  storeId: string,
  from?: Date,
  to?: Date,
): Promise<number> {
  const aggregate = await client.order.aggregate({
    where: {
      storeId,
      financialStatus: "PAID",
      ...(from || to
        ? {
            placedAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lt: to } : {}),
            },
          }
        : {}),
    },
    _sum: { totalAmount: true },
    _count: { _all: true },
  });
  return toMoney(aggregate._sum.totalAmount ?? 0);
}

export async function getOrderCounts(
  client: DatabaseClient,
  storeId: string,
  from?: Date,
  to?: Date,
) {
  const orders = await client.order.findMany({
    where: {
      storeId,
      ...(from || to
        ? {
            placedAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lt: to } : {}),
            },
          }
        : {}),
    },
    select: { financialStatus: true, fulfillmentStatus: true },
  });
  return calculateOrderCounts(
    orders.map((order) => ({
      financialStatus: order.financialStatus as OrderFinancialStatus,
      fulfillmentStatus: order.fulfillmentStatus,
    })),
  );
}
