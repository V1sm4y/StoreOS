import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { readQuery, withApi } from "../../.server/services/http";
import { getInventoryLevels } from "../../.server/services/inventory";
import { inventoryQuerySchema, parseInput } from "../../.server/services/validation";

export async function loader({ request }: { request: Request }): Promise<Response> {
  return withApi(async () => {
    const query = parseInput(inventoryQuerySchema, readQuery(request));
    const store = await resolveStoreContext(request);
    return getInventoryLevels(prisma, store.storeId, query);
  });
}
