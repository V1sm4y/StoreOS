import { resolveStoreContext } from "../../.server/db/tenant";
import { prisma } from "../../.server/db/prisma";
import { requireParam, withApi } from "../../.server/services/http";
import { getProductDetail } from "../../.server/services/products";
import { parseInput, productIdSchema } from "../../.server/services/validation";

export async function loader({
  request,
  params,
}: {
  request: Request;
  params: Record<string, string | undefined>;
}): Promise<Response> {
  return withApi(async () => {
    const id = parseInput(productIdSchema, requireParam(params.id, "id"));
    const store = await resolveStoreContext(request);
    return getProductDetail(prisma, store.storeId, id);
  });
}
