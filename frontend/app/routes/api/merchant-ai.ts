import { runMerchantAssistant } from "../../.server/assistant/chat";
import { badRequest } from "../../.server/errors";
import { withApi } from "../../.server/services/http";

export async function action({ request }: { request: Request }): Promise<Response> {
  return withApi(async () => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw badRequest("Request body must be valid JSON.");
    }
    return runMerchantAssistant(body);
  });
}
