import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { getDashboardOverview } from "../../.server/services/analytics";
import { readQuery, withApi } from "../../.server/services/http";
import { overviewQuerySchema, parseInput } from "../../.server/services/validation";

export async function loader({ request }: { request: Request }): Promise<Response> {
  return withApi(async () => {
    const query = parseInput(overviewQuerySchema, readQuery(request));
    const store = await resolveStoreContext(request);
    const overview = await getDashboardOverview(prisma, store, query.range);
    return { ...overview, locationId: query.locationId ?? null };
  });
}
