import { runShopperAssistant } from "../../.server/shopper/chat";
import { badRequest } from "../../.server/errors";
import { withApi } from "../../.server/services/http";
import {
  checkDefaultShopperRateLimit,
  getShopperClientIp,
} from "../../.server/shopper/rateLimit";

export async function action({
  request,
}: {
  request: Request;
}): Promise<Response> {
  const rate = checkDefaultShopperRateLimit(
    getShopperClientIp(request),
  );
  if (!rate.allowed) {
    const message =
      rate.scope === "global"
        ? "The shopper assistant is receiving too many requests right now. Please wait a minute and try again."
        : "Too many messages from this IP. Please wait a minute and try again.";
    return Response.json(
      {
        error: message,
        details: null,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  return withApi(async () => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw badRequest("Request body must be valid JSON.");
    }
    return runShopperAssistant(body);
  });
}
