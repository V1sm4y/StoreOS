import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { readQuery, withApi } from "../../.server/services/http";
import { getLowStockAlerts } from "../../.server/services/inventory";
import { lowStockQuerySchema, parseInput } from "../../.server/services/validation";

export async function loader({ request }: { request: Request }): Promise<Response> {
  return withApi(async () => {
    const query = parseInput(lowStockQuerySchema, readQuery(request));
    const store = await resolveStoreContext(request);
    return getLowStockAlerts(prisma, store.storeId, query);
  });
}
