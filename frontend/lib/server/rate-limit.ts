export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

declare global {
  var __veltrixRateLimitMap: Map<string, number[]> | undefined;
}

function getBucketStore(): Map<string, number[]> {
  if (!globalThis.__veltrixRateLimitMap) {
    globalThis.__veltrixRateLimitMap = new Map<string, number[]>();
  }
  return globalThis.__veltrixRateLimitMap;
}

export function extractClientIp(headers: Headers): string {
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function checkSlidingWindowRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now()
): RateLimitResult {
  const store = getBucketStore();
  const windowStart = nowMs - windowMs;
  const existing = (store.get(bucketKey) ?? []).filter((ts) => ts > windowStart);

  if (existing.length >= maxRequests) {
    const oldest = existing[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - nowMs) / 1000)
    );
    store.set(bucketKey, existing);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  existing.push(nowMs);
  store.set(bucketKey, existing);

  if (store.size > 2000) {
    for (const [k, timestamps] of store.entries()) {
      const fresh = timestamps.filter((ts) => ts > windowStart);
      if (fresh.length === 0) {
        store.delete(k);
      } else {
        store.set(k, fresh);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitStore(): void {
  if (globalThis.__veltrixRateLimitMap) {
    globalThis.__veltrixRateLimitMap.clear();
  }
}
