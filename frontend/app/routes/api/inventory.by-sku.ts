import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { readQuery, requireParam, withApi } from "../../.server/services/http";
import { getInventoryBySku } from "../../.server/services/inventory";

export async function loader({ request }: { request: Request }): Promise<Response> {
  return withApi(async () => {
    const sku = requireParam(readQuery(request).sku, "sku");
    const store = await resolveStoreContext(request);
    return getInventoryBySku(prisma, store.storeId, sku);
  });
}
