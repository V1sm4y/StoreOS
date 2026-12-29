import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { getRevenueOverTime } from "../../.server/services/analytics";
import { calculateStoreInventoryValue, getInventoryHealth } from "../../.server/services/inventory";
import { readQuery, withApi } from "../../.server/services/http";
import { overviewQuerySchema, parseInput } from "../../.server/services/validation";

export async function loader({ request }: { request: Request }): Promise<Response> {
  return withApi(async () => {
    const query = parseInput(overviewQuerySchema, readQuery(request));
    const store = await resolveStoreContext(request);
    const [revenue, inventoryValue, inventoryHealth] = await Promise.all([
      getRevenueOverTime(prisma, store.storeId, query.range),
      calculateStoreInventoryValue(prisma, store.storeId),
      getInventoryHealth(prisma, store.storeId),
    ]);
    return { store, range: query.range, revenue, inventoryValue, inventoryHealth };
  });
}
