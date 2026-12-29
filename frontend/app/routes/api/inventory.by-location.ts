import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { readQuery, requireParam, withApi } from "../../.server/services/http";
import { getInventoryByLocation } from "../../.server/services/inventory";

export async function loader({ request }: { request: Request }): Promise<Response> {
  return withApi(async () => {
    const locationId = requireParam(readQuery(request).locationId, "locationId");
    const store = await resolveStoreContext(request);
    return getInventoryByLocation(prisma, store.storeId, locationId);
  });
}
