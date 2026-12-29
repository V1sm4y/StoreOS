import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { requireParam, withApi } from "../../.server/services/http";
import { getOrderDetail } from "../../.server/services/orders";

export async function loader({
  request,
  params,
}: {
  request: Request;
  params: Record<string, string | undefined>;
}): Promise<Response> {
  return withApi(async () => {
    const id = requireParam(params.id, "id");
    const store = await resolveStoreContext(request);
    return getOrderDetail(prisma, store.storeId, id);
  });
}
