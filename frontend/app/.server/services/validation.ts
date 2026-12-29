import { z } from "zod";
import { badRequest } from "../errors";

const optionalTrimmedString = (max = 120) =>
  z.string().trim().max(max).optional().or(z.literal("").transform(() => undefined));

const optionalIsoDate = z
  .string()
  .trim()
  .max(40)
  .refine((value) => !Number.isNaN(new Date(value).getTime()), "Invalid ISO-8601 date.")
  .optional()
  .or(z.literal("").transform(() => undefined));

const pagination = {
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0),
};

const direction = z.enum(["asc", "desc"]).default("desc");

export const storeResolutionSchema = z.object({
  storeId: optionalTrimmedString(120),
  storeSlug: optionalTrimmedString(120),
});

export const overviewQuerySchema = z.object({
  range: z.enum(["30d", "90d", "12m"]).default("30d"),
  locationId: optionalTrimmedString(120),
});

export const productQuerySchema = z.object({
  search: optionalTrimmedString(120),
  category: optionalTrimmedString(80),
  status: z.enum(["ACTIVE", "DRAFT", "ARCHIVED"]).optional(),
  sku: optionalTrimmedString(80),
  sort: z.enum(["title", "category", "price", "createdAt"]).default("title"),
  direction: z.enum(["asc", "desc"]).default("asc"),
  ...pagination,
});

export const productIdSchema = z.string().trim().min(1).max(120);

export const inventoryQuerySchema = z.object({
  search: optionalTrimmedString(120),
  category: optionalTrimmedString(80),
  status: z
    .enum(["all", "Critical", "Low stock", "Healthy", "Overstock"])
    .default("all"),
  locationId: optionalTrimmedString(120),
  sku: optionalTrimmedString(80),
  sort: z
    .enum([
      "name",
      "sku",
      "availableQuantity",
      "unitsSold30d",
      "avgDailyDemand",
      "daysOfCover",
      "stockStatus",
      "replenishmentRecommendation",
    ])
    .default("replenishmentRecommendation"),
  direction,
  ...pagination,
});

export const lowStockQuerySchema = z.object({
  locationId: optionalTrimmedString(120),
  category: optionalTrimmedString(80),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const orderQuerySchema = z.object({
  search: optionalTrimmedString(120),
  fulfillment: z
    .enum([
      "all",
      "FULFILLED",
      "UNFULFILLED",
      "PARTIALLY_FULFILLED",
      "CANCELLED",
    ])
    .default("all"),
  financial: z.enum(["all", "PAID", "PENDING", "REFUNDED"]).default("all"),
  from: optionalIsoDate,
  to: optionalIsoDate,
  sort: z.enum(["date", "total", "orderNumber"]).default("date"),
  direction,
  ...pagination,
}).refine(validDateRange, { message: "from must be before to.", path: ["from"] });

export const salesHistoryQuerySchema = z.object({
  sku: optionalTrimmedString(80),
  from: optionalIsoDate,
  to: optionalIsoDate,
  granularity: z.enum(["day", "week", "month"]).default("day"),
  ...pagination,
}).refine(validDateRange, { message: "from must be before to.", path: ["from"] });

function validDateRange(input: { from?: string; to?: string }): boolean {
  if (!input.from || !input.to) return true;
  const from = new Date(input.from);
  const to = new Date(input.to);
  return !Number.isNaN(from.getTime()) && !Number.isNaN(to.getTime()) && from < to;
}

export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw badRequest(
      "Invalid request parameters.",
      result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

export function parseDateParam(value: string | undefined, field: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw badRequest(`Invalid ${field} date. Use ISO-8601 format.`);
  }
  return date;
}
