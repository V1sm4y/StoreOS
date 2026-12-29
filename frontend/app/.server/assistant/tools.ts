import { z } from "zod";
import type { ChatToolResult } from "../../data/types";
import { prisma, type DatabaseClient } from "../db/prisma";
import { getDemoStoreContext, type StoreContext } from "../db/tenant";
import { AppError, badRequest } from "../errors";
import {
  getHistoricalSkuSales,
  getRevenueOverTime,
} from "../services/analytics";
import {
  getInventoryBySku,
  getLowStockAlerts,
} from "../services/inventory";
import {
  getOrderCounts,
  getOrderDetail,
  getRevenueTotal,
  listOrders,
} from "../services/orders";
import {
  getProductDetail,
  listProducts,
} from "../services/products";
import {
  lowStockQuerySchema,
  orderQuerySchema,
  parseDateParam,
  productQuerySchema,
  salesHistoryQuerySchema,
} from "../services/validation";

const EMAIL_ADDRESS_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function redactEmailAddresses(text: string): string {
  return text.replace(EMAIL_ADDRESS_PATTERN, "[redacted-email]");
}

export function sanitizeToolData(value: unknown): unknown {
  if (typeof value === "string") return redactEmailAddresses(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(sanitizeToolData);
  if (value && typeof value === "object") {
    const entries: Array<[string, unknown]> = [];
    for (const [key, entry] of Object.entries(value)) {
      const normalizedKey = key.toLowerCase();
      if (normalizedKey === "email" || normalizedKey === "customeremail") continue;
      entries.push([key, sanitizeToolData(entry)]);
    }
    return Object.fromEntries(entries);
  }
  return value;
}

const isoDateArgument = z
  .string()
  .trim()
  .min(4)
  .max(40)
  .refine((value) => !Number.isNaN(new Date(value).getTime()), "Invalid ISO-8601 date.")
  .optional();

const dateWindowArgsSchema = z
  .object({
    from: isoDateArgument,
    to: isoDateArgument,
  })
  .strict()
  .refine(
    (value) => {
      if (!value.from || !value.to) return true;
      return new Date(value.from).getTime() < new Date(value.to).getTime();
    },
    { message: "from must be before to.", path: ["from"] },
  );

const lowStockArgsSchema = z
  .object({
    category: z.string().trim().min(1).max(80).optional(),
    locationId: z.string().trim().min(1).max(120).optional(),
    limit: z.number().int().min(1).max(50).default(20),
  })
  .strict();

const inventoryBySkuArgsSchema = z
  .object({
    sku: z.string().trim().min(1).max(80),
  })
  .strict();

const listOrdersArgsSchema = z
  .object({
    search: z.string().trim().min(1).max(120).optional(),
    fulfillment: z
      .enum(["all", "FULFILLED", "UNFULFILLED", "PARTIALLY_FULFILLED", "CANCELLED"])
      .default("all"),
    financial: z.enum(["all", "PAID", "PENDING", "REFUNDED"]).default("all"),
    from: isoDateArgument,
    to: isoDateArgument,
    sort: z.enum(["date", "total", "orderNumber"]).default("date"),
    direction: z.enum(["asc", "desc"]).default("desc"),
    limit: z.number().int().min(1).max(50).default(20),
    offset: z.number().int().min(0).default(0),
  })
  .strict();

const orderDetailArgsSchema = z
  .object({
    orderId: z.string().trim().min(1).max(120),
  })
  .strict();

const revenueOverTimeArgsSchema = z
  .object({
    range: z.enum(["30d", "90d", "12m"]).default("30d"),
  })
  .strict();

const skuSalesArgsSchema = z
  .object({
    sku: z.string().trim().min(1).max(80).optional(),
    from: isoDateArgument,
    to: isoDateArgument,
    granularity: z.enum(["day", "week", "month"]).default("day"),
    limit: z.number().int().min(1).max(50).default(20),
    offset: z.number().int().min(0).default(0),
  })
  .strict();

const listProductsArgsSchema = z
  .object({
    search: z.string().trim().min(1).max(120).optional(),
    category: z.string().trim().min(1).max(80).optional(),
    status: z.enum(["ACTIVE", "DRAFT", "ARCHIVED"]).optional(),
    sku: z.string().trim().min(1).max(80).optional(),
    sort: z.enum(["title", "category", "price", "createdAt"]).default("title"),
    direction: z.enum(["asc", "desc"]).default("asc"),
    limit: z.number().int().min(1).max(50).default(20),
    offset: z.number().int().min(0).default(0),
  })
  .strict();

const productDetailArgsSchema = z
  .object({
    identifier: z.string().trim().min(1).max(120),
  })
  .strict();

function resolveDateWindow(from?: string, to?: string): { fromDate?: Date; toDate?: Date } {
  const fromDate = parseDateParam(from, "from");
  const toDate = parseDateParam(to, "to");
  if (fromDate && toDate && fromDate >= toDate) {
    throw badRequest("from must be before to.");
  }
  return { fromDate, toDate };
}

interface ToolSpec {
  schema: z.ZodType;
  description: string;
  run: (client: DatabaseClient, store: StoreContext, args: unknown) => Promise<unknown>;
}

const TOOL_SPECS: Record<string, ToolSpec> = {
  get_low_stock_alerts: {
    schema: lowStockArgsSchema,
    description:
      "Get current Critical and Low stock SKUs with available units, 30-day units sold, average daily demand, days of cover, reorder point, supplier lead time and the service replenishment recommendation.",
    run: async (client, store, args) =>
      getLowStockAlerts(client, store.storeId, lowStockQuerySchema.parse(args)),
  },
  get_inventory_by_sku: {
    schema: inventoryBySkuArgsSchema,
    description:
      "Get current stock, reorder point, 30-day sales, days of cover and per-location quantities for one exact SKU.",
    run: (client, store, args) =>
      getInventoryBySku(
        client,
        store.storeId,
        inventoryBySkuArgsSchema.parse(args).sku,
      ),
  },
  list_orders: {
    schema: listOrdersArgsSchema,
    description:
      "List demo-store orders with order number, date, item count, total, payment and fulfillment status, plus aggregate counts and revenue for the filter. Customer emails are excluded.",
    run: async (client, store, args) =>
      listOrders(client, store.storeId, orderQuerySchema.parse(args)),
  },
  get_order_detail: {
    schema: orderDetailArgsSchema,
    description:
      "Get one demo-store order by internal order ID or order number, including totals and line items. Customer email is excluded.",
    run: (client, store, args) =>
      getOrderDetail(
        client,
        store.storeId,
        orderDetailArgsSchema.parse(args).orderId,
      ),
  },
  get_order_counts: {
    schema: dateWindowArgsSchema,
    description:
      "Count orders by payment status (paid, pending, refunded, total) and fulfillment status. Optional ISO dates: from is inclusive, to is exclusive. Omit dates for all stored orders.",
    run: async (client, store, args) => {
      const parsed = dateWindowArgsSchema.parse(args);
      const { fromDate, toDate } = resolveDateWindow(parsed.from, parsed.to);
      return getOrderCounts(client, store.storeId, fromDate, toDate);
    },
  },
  get_revenue_total: {
    schema: dateWindowArgsSchema,
    description:
      "Sum revenue of PAID orders for an optional date window (from inclusive, to exclusive; omit both for all stored orders). Returns revenue and currency.",
    run: async (client, store, args) => {
      const parsed = dateWindowArgsSchema.parse(args);
      const { fromDate, toDate } = resolveDateWindow(parsed.from, parsed.to);
      const revenue = await getRevenueTotal(
        client,
        store.storeId,
        fromDate,
        toDate,
      );
      return {
        revenue,
        currency: store.currency,
        financialStatus: "PAID",
        from: fromDate?.toISOString() ?? null,
        to: toDate?.toISOString() ?? null,
      };
    },
  },
  get_revenue_over_time: {
    schema: revenueOverTimeArgsSchema,
    description:
      "Get paid revenue and order counts for 30d, 90d or 12m compared with the immediately preceding period, plus the bucketed revenue time series.",
    run: async (client, store, args) => {
      const parsed = revenueOverTimeArgsSchema.parse(args);
      const data = await getRevenueOverTime(client, store.storeId, parsed.range);
      return { ...data, currency: store.currency };
    },
  },
  get_historical_sku_sales: {
    schema: skuSalesArgsSchema,
    description:
      "Get historical paid SKU unit sales and revenue aggregated into day, week or month buckets. Defaults to the last 90 days. Optional ISO dates: from inclusive, to exclusive.",
    run: async (client, store, args) =>
      getHistoricalSkuSales(client, store.storeId, salesHistoryQuerySchema.parse(args)),
  },
  list_products: {
    schema: listProductsArgsSchema,
    description:
      "List products with category, status, supplier name and lead time, variants, prices, costs and available units per location. Optional text search, category, status or exact SKU filter.",
    run: async (client, store, args) =>
      listProducts(client, store.storeId, productQuerySchema.parse(args)),
  },
  get_product_detail: {
    schema: productDetailArgsSchema,
    description:
      "Get one product by product ID or handle (slug) with variants, per-location stock and recent paid line items.",
    run: (client, store, args) =>
      getProductDetail(
        client,
        store.storeId,
        productDetailArgsSchema.parse(args).identifier,
      ),
  },
};

function toJsonParameters(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  delete jsonSchema.$schema;
  return jsonSchema;
}

export const ASSISTANT_TOOL_DEFINITIONS = Object.entries(TOOL_SPECS).map(
  ([name, spec]) => ({
    type: "function" as const,
    function: {
      name,
      description: spec.description,
      parameters: toJsonParameters(spec.schema),
    },
  }),
);

const AVAILABLE_TOOL_NAMES = Object.keys(TOOL_SPECS);

function formatSchemaError(error: z.ZodError): string {
  const issues = error.issues
    .slice(0, 5)
    .map((issue) => {
      const path = issue.path.join(".") || "arguments";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
  return `Invalid tool arguments (${issues}).`;
}

export async function executeAssistantTool(
  name: string,
  rawArgs: unknown,
  client: DatabaseClient = prisma,
): Promise<ChatToolResult> {
  const toolName = typeof name === "string" ? name.slice(0, 100) : "unknown";
  const spec = TOOL_SPECS[toolName];

  if (!spec) {
    return {
      toolName: toolName || "unknown",
      description: `Unknown tool. Available tools: ${AVAILABLE_TOOL_NAMES.join(", ")}`,
      parameters: {},
      output: {
        error: `Unknown tool. Choose one of: ${AVAILABLE_TOOL_NAMES.join(", ")}.`,
      },
      isError: true,
    };
  }

  const parsedArgs = spec.schema.safeParse(rawArgs ?? {});
  if (!parsedArgs.success) {
    return {
      toolName,
      description: spec.description,
      parameters: {},
      output: { error: formatSchemaError(parsedArgs.error) },
      isError: true,
    };
  }

  const safeArgs = parsedArgs.data as Record<string, unknown>;
  try {
    const store = await getDemoStoreContext(client);
    const result = await spec.run(client, store, safeArgs);
    return {
      toolName,
      description: spec.description,
      parameters: sanitizeToolData(safeArgs) as Record<string, unknown>,
      output: sanitizeToolData(result),
      isError: false,
    };
  } catch (error) {
    const message =
      error instanceof AppError
        ? error.status === 404
          ? "Record not found for the demo store."
          : "Request could not be completed with those arguments. Check dates and filters."
        : "Tool query failed due to a database error. Please try again.";

    return {
      toolName,
      description: spec.description,
      parameters: sanitizeToolData(safeArgs) as Record<string, unknown>,
      output: { error: message },
      isError: true,
    };
  }
}
