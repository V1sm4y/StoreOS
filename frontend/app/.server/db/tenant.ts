import { notFound } from "../errors";
import { storeResolutionSchema, parseInput } from "../services/validation";
import { prisma, type DatabaseClient } from "./prisma";
import { DEMO_STORE_SLUG } from "../config";

export interface StoreContext {
  storeId: string;
  slug: string;
  name: string;
  currency: string;
  isSimulated: boolean;
}

export function resolveStoreContext(
  request: Request,
  client: DatabaseClient = prisma,
): Promise<StoreContext> {
  const url = new URL(request.url);
  const input = parseInput(storeResolutionSchema, {
    storeId: request.headers.get("x-store-id") ?? url.searchParams.get("storeId") ?? undefined,
    storeSlug:
      request.headers.get("x-store-slug") ?? url.searchParams.get("storeSlug") ?? undefined,
  });

  return getStoreContext(input, client);
}

export async function getDemoStoreContext(
  client: DatabaseClient = prisma,
): Promise<StoreContext> {
  const store = await client.store.findFirst({
    where: { slug: DEMO_STORE_SLUG },
  });
  if (!store) {
    throw notFound("Demo store not found. Run the seed before using Merchant AI.");
  }

  return {
    storeId: store.id,
    slug: store.slug,
    name: store.name,
    currency: store.currency,
    isSimulated: store.isSimulated,
  };
}

export async function getStoreContext(
  input: { storeId?: string; storeSlug?: string },
  client: DatabaseClient = prisma,
): Promise<StoreContext> {
  const where = input.storeId
    ? { id: input.storeId }
    : { slug: input.storeSlug ?? DEMO_STORE_SLUG };

  const store = await client.store.findFirst({ where });
  if (!store) {
    throw notFound("Store not found for the requested tenant context.");
  }

  return {
    storeId: store.id,
    slug: store.slug,
    name: store.name,
    currency: store.currency,
    isSimulated: store.isSimulated,
  };
}
