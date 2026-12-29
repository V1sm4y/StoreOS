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
  getInventoryRows,
  getLowStockAlerts,
  getSkuDemandMap,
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
    lastDays: z.number().int().min(1).max(365).optional(),
    previousPeriod: z.boolean().default(false),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.from &&
      value.to &&
      new Date(value.from).getTime() >= new Date(value.to).getTime()
    ) {
      ctx.addIssue({ code: "custom", message: "from must be before to.", path: ["from"] });
    }
    if (
      value.lastDays !== undefined &&
      (value.from !== undefined || value.to !== undefined)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Use either lastDays or explicit from/to dates, not both.",
        path: ["lastDays"],
      });
    }
    if (value.previousPeriod && value.lastDays === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "previousPeriod requires lastDays.",
        path: ["previousPeriod"],
      });
    }
  });

const lowStockArgsSchema = z
  .object({
    category: z.string().trim().min(1).max(80).optional(),
    locationId: z.string().trim().min(1).max(120).optional(),
    belowReorderPoint: z.boolean().optional(),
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

const topSellingSkusArgsSchema = z
  .object({
    lastDays: z.number().int().min(1).max(365).default(30),
    limit: z.number().int().min(1).max(50).default(10),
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

const DAY_MS = 86_400_000;

function resolveDateWindow(from?: string, to?: string): { fromDate?: Date; toDate?: Date } {
  const fromDate = parseDateParam(from, "from");
  const toDate = parseDateParam(to, "to");
  if (fromDate && toDate && fromDate >= toDate) {
    throw badRequest("from must be before to.");
  }
  return { fromDate, toDate };
}

function computeRelativeWindow(
  lastDays: number,
  previousPeriod: boolean,
  now = new Date(),
): { fromDate: Date; toDate: Date } {
  const currentEnd = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const currentStart = new Date(currentEnd.getTime() - lastDays * DAY_MS);
  if (previousPeriod) {
    const previousStart = new Date(currentStart.getTime() - lastDays * DAY_MS);
    return { fromDate: previousStart, toDate: currentStart };
  }
  return { fromDate: currentStart, toDate: currentEnd };
}

interface ResolvedWindow {
  fromDate?: Date;
  toDate?: Date;
  period: string;
  lastDays: number | null;
  previousPeriod: boolean;
}

function resolveWindow(
  args: { from?: string; to?: string; lastDays?: number; previousPeriod: boolean },
  now = new Date(),
): ResolvedWindow {
  if (args.lastDays !== undefined) {
    const { fromDate, toDate } = computeRelativeWindow(
      args.lastDays,
      args.previousPeriod,
      now,
    );
    return {
      fromDate,
      toDate,
      period: args.previousPeriod
        ? `previous ${args.lastDays} days`
        : `last ${args.lastDays} days`,
      lastDays: args.lastDays,
      previousPeriod: args.previousPeriod,
    };
  }

  const { fromDate, toDate } = resolveDateWindow(args.from, args.to);
  const period =
    fromDate && toDate
      ? `custom range from ${fromDate.toISOString()} to ${toDate.toISOString()}`
      : fromDate
        ? `from ${fromDate.toISOString()} onward`
        : toDate
          ? `up to ${toDate.toISOString()}`
          : "all stored orders";
  return { fromDate, toDate, period, lastDays: null, previousPeriod: false };
}

const MONTH_ABBR = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatReadableDateUtc(date: Date): string {
  return `${MONTH_ABBR[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

function formatDateRangeFields(fromDate?: Date, toDate?: Date) {
  const fromCalendarDate = fromDate
    ? fromDate.toISOString().slice(0, 10)
    : null;
  const inclusiveEndDate = toDate
    ? new Date(toDate.getTime() - 1)
    : undefined;
  const endCalendarDate = inclusiveEndDate
    ? inclusiveEndDate.toISOString().slice(0, 10)
    : null;

  let dateRange: string;
  if (fromDate && inclusiveEndDate) {
    dateRange = `${formatReadableDateUtc(fromDate)} to ${formatReadableDateUtc(inclusiveEndDate)} (inclusive)`;
  } else if (fromDate) {
    dateRange = `from ${formatReadableDateUtc(fromDate)} onward (inclusive)`;
  } else if (inclusiveEndDate) {
    dateRange = `up to and including ${formatReadableDateUtc(inclusiveEndDate)}`;
  } else {
    dateRange = "all stored dates";
  }

  return { fromDate: fromCalendarDate, endDate: endCalendarDate, dateRange };
}

function toLowStockToolRow(row: {
  sku: string;
  name: string;
  category: string;
  stockStatus: string;
  availableQuantity: number;
  reorderPoint: number;
  unitsSold30d: number;
  daysOfCover: number;
  supplierLeadTimeDays: number;
  replenishmentRecommendation: number;
}) {
  return {
    sku: row.sku,
    name: row.name,
    category: row.category,
    stockStatus: row.stockStatus,
    availableQuantity: row.availableQuantity,
    reorderPoint: row.reorderPoint,
    belowReorderPoint: row.availableQuantity < row.reorderPoint,
    unitsSold30d: row.unitsSold30d,
    daysOfCover: row.daysOfCover,
    supplierLeadTimeDays: row.supplierLeadTimeDays,
    replenishmentRecommendation: row.replenishmentRecommendation,
  };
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
      "Get SKUs with server-computed belowReorderPoint (true when availableQuantity is below reorderPoint, false otherwise), stockStatus, available units, 30-day units sold, days of cover, reorder point, supplier lead time and replenishmentRecommendation. By default returns only Critical and Low stock status alerts; when belowReorderPoint (true or false) is passed, it filters ALL active SKUs in the store across every stockStatus (including Healthy and Overstock) by belowReorderPoint. Optional limit is an integer 1-50 (default 20) — never exceed 50; use the returned total field to know how many matched instead of raising limit. Always returns total (full matching count before limit), returned (rows returned after limit), and truncated (true when rows is an incomplete subset). Never present a truncated list as complete. Use belowReorderPoint to decide if a SKU is below its reorder point; never compare numbers yourself.",
    run: async (client, store, args) => {
      const parsed = lowStockArgsSchema.parse(args);
      const query = lowStockQuerySchema.parse(parsed);

      if (parsed.belowReorderPoint !== undefined) {
        const inventoryRows = await getInventoryRows(
          client,
          store.storeId,
          { locationId: query.locationId },
        );
        const matching = inventoryRows
          .map(toLowStockToolRow)
          .filter(
            (row) =>
              row.belowReorderPoint === parsed.belowReorderPoint &&
              (!query.category || row.category === query.category),
          )
          .sort(
            (a, b) =>
              a.daysOfCover - b.daysOfCover || a.sku.localeCompare(b.sku),
          );
        const rows = matching.slice(0, query.limit);
        return {
          rows,
          total: matching.length,
          returned: rows.length,
          truncated: rows.length < matching.length,
          filter: {
            belowReorderPoint: parsed.belowReorderPoint,
            category: query.category ?? null,
          },
        };
      }

      const data = await getLowStockAlerts(
        client,
        store.storeId,
        query,
      );
      const rows = data.rows.map(toLowStockToolRow);
      return {
        rows,
        total: data.total,
        returned: rows.length,
        truncated: rows.length < data.total,
        filter: { belowReorderPoint: null, category: query.category ?? null },
      };
    },
  },
  get_inventory_by_sku: {
    schema: inventoryBySkuArgsSchema,
    description:
      "Get current stock, reorder point, server-computed belowReorderPoint boolean, 30-day sales, days of cover and per-location quantities for one exact SKU. Use belowReorderPoint rather than comparing numbers yourself.",
    run: async (client, store, args) => {
      const data = await getInventoryBySku(
        client,
        store.storeId,
        inventoryBySkuArgsSchema.parse(args).sku,
      );
      return {
        ...data,
        belowReorderPoint: data.availableQuantity < data.reorderPoint,
      };
    },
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
      "Count orders by payment status (paid, pending, refunded, total) and fulfillment status over a server-computed period. Use lastDays (1-365) for 'last N days' and previousPeriod: true together with lastDays for the immediately preceding N days; never compute dates yourself. Optional ISO from (inclusive) and to (exclusive) cannot be combined with lastDays. Output includes period and dateRange (readable dates with an inclusive end date), which you must state when reporting these counts; never show raw from/to ISO timestamps to the user.",
    run: async (client, store, args) => {
      const parsed = dateWindowArgsSchema.parse(args);
      const window = resolveWindow(parsed);
      const counts = await getOrderCounts(
        client,
        store.storeId,
        window.fromDate,
        window.toDate,
      );
      return {
        ...counts,
        period: window.period,
        from: window.fromDate?.toISOString() ?? null,
        to: window.toDate?.toISOString() ?? null,
        ...formatDateRangeFields(window.fromDate, window.toDate),
        lastDays: window.lastDays,
        previousPeriod: window.previousPeriod,
        timezone: "UTC",
      };
    },
  },
  get_revenue_total: {
    schema: dateWindowArgsSchema,
    description:
      "Sum revenue of PAID orders over a server-computed period (in currency). This is the preferred tool for total revenue figures (use get_revenue_over_time only when a time series/trend is explicitly requested). Use lastDays (1-365) for 'last N days' and previousPeriod: true together with lastDays for the immediately preceding N days; never compute dates yourself. Optional ISO from (inclusive) and to (exclusive) cannot be combined with lastDays; omit all window arguments for all stored orders. Output includes period and dateRange (readable dates with an inclusive end date), which you must quote verbatim when reporting this revenue; never show raw from/to ISO timestamps to the user.",
    run: async (client, store, args) => {
      const parsed = dateWindowArgsSchema.parse(args);
      const window = resolveWindow(parsed);
      const revenue = await getRevenueTotal(
        client,
        store.storeId,
        window.fromDate,
        window.toDate,
      );
      return {
        revenue,
        currency: store.currency,
        financialStatus: "PAID",
        period: window.period,
        from: window.fromDate?.toISOString() ?? null,
        to: window.toDate?.toISOString() ?? null,
        ...formatDateRangeFields(window.fromDate, window.toDate),
        lastDays: window.lastDays,
        previousPeriod: window.previousPeriod,
        timezone: "UTC",
      };
    },
  },
  get_revenue_over_time: {
    schema: revenueOverTimeArgsSchema,
    description:
      "Get the bucketed paid revenue time series (daily/weekly/monthly trend points) and current-vs-previous totals for 30d, 90d or 12m. Use ONLY when the user explicitly asks for a trend, chart, or time-series breakdown; otherwise use get_revenue_total or get_order_counts. Use dateRange (and previousDateRange when reporting previous-period figures) verbatim in replies — readable dates with an inclusive end date; never show raw ISO timestamps to the user.",
    run: async (client, store, args) => {
      const parsed = revenueOverTimeArgsSchema.parse(args);
      const data = await getRevenueOverTime(
        client,
        store.storeId,
        parsed.range,
        new Date(),
      );
      const previousDates = formatDateRangeFields(
        data.bounds.previousStart,
        data.bounds.previousEnd,
      );
      return {
        ...data,
        currency: store.currency,
        period: `last ${data.bounds.days} days`,
        from: data.bounds.currentStart.toISOString(),
        to: data.bounds.currentEnd.toISOString(),
        ...formatDateRangeFields(
          data.bounds.currentStart,
          data.bounds.currentEnd,
        ),
        previousFrom: data.bounds.previousStart.toISOString(),
        previousTo: data.bounds.previousEnd.toISOString(),
        previousDateRange: previousDates.dateRange,
      };
    },
  },
  get_historical_sku_sales: {
    schema: skuSalesArgsSchema,
    description:
      "Get historical paid SKU unit sales and revenue aggregated into day, week or month buckets. Defaults to the last 90 days. Optional ISO dates: from inclusive, to exclusive.",
    run: async (client, store, args) =>
      getHistoricalSkuSales(client, store.storeId, salesHistoryQuerySchema.parse(args)),
  },
  top_selling_skus: {
    schema: topSellingSkusArgsSchema,
    description:
      "Get top-selling SKUs for the last N days (lastDays, default 30, 1-365) with paid units sold (unitsSold) and paid revenue per SKU, aggregated and sorted by the server (unitsSold descending, then revenue descending, then SKU ascending) and capped to limit (default 10, max 50). Returns skus, currency, dateRange (readable dates with an inclusive end date, to quote verbatim), total, returned and truncated (never present a truncated list as all top sellers). Keep the returned order; do not re-rank.",
    run: async (client, store, args) => {
      const parsed = topSellingSkusArgsSchema.parse(args);
      const { fromDate, toDate } = computeRelativeWindow(parsed.lastDays, false);
      const demandMap = await getSkuDemandMap(
        client,
        store.storeId,
        fromDate,
        toDate,
      );
      const ranked = [...demandMap.values()].sort(
        (a, b) =>
          b.unitsSold - a.unitsSold ||
          b.revenue - a.revenue ||
          a.sku.localeCompare(b.sku),
      );
      const skus = ranked.slice(0, parsed.limit).map((entry) => ({
        sku: entry.sku,
        productTitle: entry.productTitle,
        variantTitle: entry.variantTitle,
        unitsSold: entry.unitsSold,
        revenue: entry.revenue,
      }));

      return {
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        ...formatDateRangeFields(fromDate, toDate),
        period: `last ${parsed.lastDays} days`,
        lastDays: parsed.lastDays,
        total: ranked.length,
        returned: skus.length,
        truncated: skus.length < ranked.length,
        financialStatus: "PAID",
        currency: store.currency,
        sortBy: "unitsSold",
        sortDirection: "desc",
        skus,
      };
    },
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
