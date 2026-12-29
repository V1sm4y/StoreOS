import { z } from "zod";
import type { DatabaseClient } from "../db/prisma";
import type { StoreContext } from "../db/tenant";
import type { ShopperToolResult } from "../../data/customerAi";
import { getStorePolicy } from "./policy";

const searchProductsArgsSchema = z
  .object({
    query: z.string().trim().min(1).max(80).optional(),
    limit: z.number().int().min(1).max(12).default(6),
  })
  .strict();

const getProductArgsSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    variant: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

const storePolicyArgsSchema = z.object({}).strict();

const MAX_PRODUCT_ITEMS = 24;

export interface ShopperProductItem {
  title: string;
  description: string;
  variant: string;
  price: number;
  inStock: boolean;
}

function toPriceNumber(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(String(value));
  return Number.isFinite(numeric) ? Math.round(numeric * 100) / 100 : 0;
}

function buildProductItem(input: {
  productTitle: string;
  description: string | null | undefined;
  variantTitle: string;
  price: unknown;
  availableSum: number;
}): ShopperProductItem {
  return {
    title: input.productTitle,
    description: input.description ?? "",
    variant: input.variantTitle,
    price: toPriceNumber(input.price),
    inStock: input.availableSum > 0,
  };
}

function buildVariantSelect(storeId: string) {
  return {
    where: { storeId },
    orderBy: { title: "asc" as const },
    select: {
      title: true,
      price: true,
      inventoryLevels: {
        where: { storeId },
        select: { available: true },
      },
    },
  };
}

type SelectedProduct = {
  title: string;
  description: string | null;
  variants: Array<{
    title: string;
    price: unknown;
    inventoryLevels: Array<{ available: number }>;
  }>;
};

function flattenProducts(products: SelectedProduct[]): ShopperProductItem[] {
  const items: ShopperProductItem[] = [];
  for (const product of products) {
    for (const variant of product.variants) {
      if (items.length >= MAX_PRODUCT_ITEMS) return items;
      const availableSum = variant.inventoryLevels.reduce(
        (sum, level) => sum + Number(level.available ?? 0),
        0,
      );
      items.push(
        buildProductItem({
          productTitle: product.title,
          description: product.description,
          variantTitle: variant.title,
          price: variant.price,
          availableSum,
        }),
      );
    }
  }
  return items;
}

interface ShopperToolSpec {
  schema: z.ZodType;
  description: string;
  run: (
    client: DatabaseClient,
    store: StoreContext,
    args: unknown,
  ) => Promise<unknown>;
}

const SHOPPER_TOOL_SPECS: Record<string, ShopperToolSpec> = {
  search_products: {
    schema: searchProductsArgsSchema,
    description:
      "Search active products in the store catalogue by name, description or category (omit query to browse). Returns products, each containing only title, description, variant, price and inStock (boolean: true means in stock, false means unavailable).",
    run: async (client, store, args) => {
      const parsed = searchProductsArgsSchema.parse(args);
      const query = parsed.query;
      const products = await client.product.findMany({
        where: {
          storeId: store.storeId,
          status: "ACTIVE",
          ...(query
            ? {
                OR: [
                  { title: { contains: query, mode: "insensitive" } },
                  { description: { contains: query, mode: "insensitive" } },
                  { category: { contains: query, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: { title: "asc" },
        take: parsed.limit,
        select: {
          title: true,
          description: true,
          variants: buildVariantSelect(store.storeId),
        },
      });
      return { products: flattenProducts(products) };
    },
  },
  get_product: {
    schema: getProductArgsSchema,
    description:
      "Get public catalogue details for an active product by its title (or a distinctive part of its title), optionally narrowed by variant name. Returns products with only title, description, variant, price and inStock (boolean). Returns an empty products array when nothing matches.",
    run: async (client, store, args) => {
      const parsed = getProductArgsSchema.parse(args);
      const rows = await client.product.findMany({
        where: {
          storeId: store.storeId,
          status: "ACTIVE",
          title: { contains: parsed.title, mode: "insensitive" },
        },
        orderBy: { title: "asc" },
        take: 6,
        select: {
          title: true,
          description: true,
          variants: {
            ...buildVariantSelect(store.storeId),
            where: {
              storeId: store.storeId,
              ...(parsed.variant
                ? {
                    title: {
                      contains: parsed.variant,
                      mode: "insensitive",
                    },
                  }
                : {}),
            },
          },
        },
      });
      const exactTitle = parsed.title.toLowerCase();
      const sorted = [...rows].sort((a, b) => {
        const aExact = a.title.toLowerCase() === exactTitle ? 0 : 1;
        const bExact = b.title.toLowerCase() === exactTitle ? 0 : 1;
        return aExact - bExact || a.title.localeCompare(b.title);
      });
      return {
        products: flattenProducts(sorted.slice(0, 3)),
      };
    },
  },
  get_store_policy: {
    schema: storePolicyArgsSchema,
    description:
      "Get the store's clearly labelled sample shipping and returns policy, and the store support contact to give shoppers for anything about an order. Takes no parameters.",
    run: async (_client, _store, args) => {
      storePolicyArgsSchema.parse(args);
      return getStorePolicy();
    },
  },
};

function toJsonParameters(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema, {
    io: "input",
  }) as Record<string, unknown>;
  delete jsonSchema.$schema;
  return jsonSchema;
}

export const SHOPPER_TOOL_DEFINITIONS = Object.entries(
  SHOPPER_TOOL_SPECS,
).map(([name, spec]) => ({
  type: "function" as const,
  function: {
    name,
    description: spec.description,
    parameters: toJsonParameters(spec.schema),
  },
}));

const SHOPPER_TOOL_MAP = new Map<string, ShopperToolSpec>(
  Object.entries(SHOPPER_TOOL_SPECS),
);
const SAFE_TOOL_NAME_PATTERN = /^[a-zA-Z0-9_]{1,64}$/;

export async function executeShopperTool(
  toolName: string,
  rawArgs: unknown,
  client: DatabaseClient,
  store: StoreContext,
): Promise<ShopperToolResult> {
  const spec =
    typeof toolName === "string"
      ? SHOPPER_TOOL_MAP.get(toolName)
      : undefined;
  if (!spec) {
    return {
      toolName:
        typeof toolName === "string" &&
        SAFE_TOOL_NAME_PATTERN.test(toolName)
          ? toolName
          : "unknown_tool",
      description: "Tool not available",
      parameters: {},
      output: {
        error:
          "This tool is not available. Only product search, product details and store policy lookups are supported.",
      },
      isError: true,
    };
  }

  const parsed = spec.schema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    return {
      toolName,
      description: spec.description,
      parameters: {},
      output: {
        error:
          "Invalid tool parameters. Use parameters matching the tool's schema (and do not pass a store ID).",
      },
      isError: true,
    };
  }

  try {
    const output = await spec.run(client, store, parsed.data);
    return {
      toolName,
      description: spec.description,
      parameters: parsed.data as Record<string, unknown>,
      output,
      isError: false,
    };
  } catch {
    return {
      toolName,
      description: spec.description,
      parameters: {},
      output: { error: "The lookup could not be completed right now." },
      isError: true,
    };
  }
}
