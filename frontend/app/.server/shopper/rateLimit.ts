import {
  SHOPPER_GLOBAL_RATE_LIMIT_MAX_REQUESTS,
  SHOPPER_RATE_LIMIT_MAX_REQUESTS,
  SHOPPER_RATE_LIMIT_WINDOW_MS,
} from "../../data/customerAi";

export interface ShopperRateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  scope: "ip" | "global" | null;
}

export function createShopperRateLimiter(
  options: {
    windowMs?: number;
    maxRequests?: number;
    maxGlobalRequests?: number;
    nowImpl?: () => number;
  } = {},
) {
  const windowMs = options.windowMs ?? SHOPPER_RATE_LIMIT_WINDOW_MS;
  const maxRequests =
    options.maxRequests ?? SHOPPER_RATE_LIMIT_MAX_REQUESTS;
  const maxGlobalRequests =
    options.maxGlobalRequests ??
    SHOPPER_GLOBAL_RATE_LIMIT_MAX_REQUESTS;
  const nowImpl = options.nowImpl ?? (() => Date.now());
  const hits = new Map<string, number[]>();
  let globalHits: number[] = [];

  function check(rawIp: string): ShopperRateLimitResult {
    const ip = rawIp.trim() || "unknown";
    const now = nowImpl();
    const cutoff = now - windowMs;

    globalHits = globalHits.filter(
      (timestamp) => timestamp > cutoff,
    );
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
        scope: "ip",
      };
    }

    if (globalHits.length >= maxGlobalRequests) {
      hits.set(ip, recent);
      const oldestGlobal = globalHits[0] ?? now;
      const retryAfterMs = Math.max(0, oldestGlobal + windowMs - now);
      return {
        allowed: false,
        limit: maxGlobalRequests,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
        scope: "global",
      };
    }

    recent.push(now);
    globalHits.push(now);
    hits.set(ip, recent);
    return {
      allowed: true,
      limit: maxRequests,
      remaining: maxRequests - recent.length,
      retryAfterSeconds: 0,
      scope: null,
    };
  }

  function reset(): void {
    hits.clear();
    globalHits = [];
  }

  return { check, reset };
}

function normalizeIp(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(trimmed);
  return mapped ? mapped[1] : trimmed;
}

function isPlausibleIp(value: string): boolean {
  return /^[0-9a-f:.]{3,45}$/.test(value);
}

export function getTrustedProxyIps(rawValue?: string): Set<string> {
  const value = rawValue ?? process.env.TRUSTED_PROXY_IPS ?? "";
  const trusted = new Set<string>();
  for (const token of value.split(/[\s,]+/)) {
    if (!token || token === "*") continue;
    const normalized = normalizeIp(token);
    if (isPlausibleIp(normalized)) trusted.add(normalized);
  }
  return trusted;
}

function getDirectPeerAddress(request: Request): string | undefined {
  const candidate = request as unknown as {
    socket?: { remoteAddress?: unknown };
    remoteAddress?: unknown;
  };
  if (typeof candidate.socket?.remoteAddress === "string") {
    return candidate.socket.remoteAddress;
  }
  if (typeof candidate.remoteAddress === "string") {
    return candidate.remoteAddress;
  }
  return undefined;
}

export function getShopperClientIp(
  request: Request,
  options?: {
    remoteAddress?: string;
    trustedProxyIps?: string[];
  },
): string {
  const trustedProxies = options?.trustedProxyIps
    ? getTrustedProxyIps(options.trustedProxyIps.join(","))
    : getTrustedProxyIps();

  const rawPeer = options?.remoteAddress ?? getDirectPeerAddress(request);
  const peer = rawPeer ? normalizeIp(rawPeer) : "";
  const directPeer = isPlausibleIp(peer) ? peer : undefined;

  if (directPeer && trustedProxies.has(directPeer)) {
    const forwarded = request.headers.get("x-forwarded-for");
    const chain = forwarded
      ? forwarded
          .split(",")
          .map((part) => normalizeIp(part))
          .filter((part) => isPlausibleIp(part))
      : [];
    chain.push(directPeer);

    let index = chain.length - 1;
    while (index >= 0 && trustedProxies.has(chain[index])) {
      index -= 1;
    }
    return index >= 0 ? chain[index] : directPeer;
  }

  return directPeer ?? "direct";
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
