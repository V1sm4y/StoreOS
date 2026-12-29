import { badRequest, toErrorResponse } from "../errors";

export function readQuery(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams.entries());
}

export async function withApi(fn: () => Promise<unknown>): Promise<Response> {
  try {
    const data = await fn();
    return Response.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export function requireParam(value: string | undefined, name: string): string {
  if (!value?.trim()) throw badRequest(`Missing required parameter: ${name}.`);
  return value.trim();
}
