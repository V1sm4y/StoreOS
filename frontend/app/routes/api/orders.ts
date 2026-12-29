import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { readQuery, withApi } from "../../.server/services/http";
import { listOrders } from "../../.server/services/orders";
import { orderQuerySchema, parseInput } from "../../.server/services/validation";

export async function loader({ request }: { request: Request }): Promise<Response> {
  return withApi(async () => {
    const query = parseInput(orderQuerySchema, readQuery(request));
    const store = await resolveStoreContext(request);
    return listOrders(prisma, store.storeId, query);
  });
}
