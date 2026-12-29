import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { readQuery, withApi } from "../../.server/services/http";
import { listProducts } from "../../.server/services/products";
import { parseInput, productQuerySchema } from "../../.server/services/validation";

export async function loader({ request }: { request: Request }): Promise<Response> {
  return withApi(async () => {
    const query = parseInput(productQuerySchema, readQuery(request));
    const store = await resolveStoreContext(request);
    return listProducts(prisma, store.storeId, query);
  });
}
