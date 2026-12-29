import {
  SHOPPER_RATE_LIMIT_MAX_REQUESTS,
  SHOPPER_RATE_LIMIT_WINDOW_MS,
} from "../../data/customerAi";

export interface ShopperRateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export function createShopperRateLimiter(
  options: {
    windowMs?: number;
    maxRequests?: number;
    nowImpl?: () => number;
  } = {},
) {
  const windowMs = options.windowMs ?? SHOPPER_RATE_LIMIT_WINDOW_MS;
  const maxRequests =
    options.maxRequests ?? SHOPPER_RATE_LIMIT_MAX_REQUESTS;
  const nowImpl = options.nowImpl ?? (() => Date.now());
  const hits = new Map<string, number[]>();

  function check(rawIp: string): ShopperRateLimitResult {
    const ip = rawIp.trim() || "unknown";
    const now = nowImpl();
    const cutoff = now - windowMs;
    const recent = (hits.get(ip) ?? []).filter(
      (timestamp) => timestamp > cutoff,
    );

    if (recent.length >= maxRequests) {
      hits.set(ip, recent);
      const oldest = recent[0] ?? now;
      const retryAfterMs = Math.max(0, oldest + windowMs - now);
      return {
        allowed: false,
        limit: maxRequests,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      };
    }

    recent.push(now);
    hits.set(ip, recent);
    return {
      allowed: true,
      limit: maxRequests,
      remaining: maxRequests - recent.length,
      retryAfterSeconds: 0,
    };
  }

  function reset(): void {
    hits.clear();
  }

  return { check, reset };
}

export function getShopperClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "local";
}

const defaultLimiter = createShopperRateLimiter();

export function checkDefaultShopperRateLimit(
  ip: string,
): ShopperRateLimitResult {
  return defaultLimiter.check(ip);
}

export function resetDefaultShopperRateLimit(): void {
  defaultLimiter.reset();
}
