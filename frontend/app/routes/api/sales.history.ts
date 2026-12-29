import { getHistoricalSkuSales } from "../../.server/services/analytics";
import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { readQuery, withApi } from "../../.server/services/http";
import { parseInput, salesHistoryQuerySchema } from "../../.server/services/validation";

export async function loader({ request }: { request: Request }): Promise<Response> {
  return withApi(async () => {
    const query = parseInput(salesHistoryQuerySchema, readQuery(request));
    const store = await resolveStoreContext(request);
    return getHistoricalSkuSales(prisma, store.storeId, query);
  });
}
