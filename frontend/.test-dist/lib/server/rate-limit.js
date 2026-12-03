"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractClientIp = extractClientIp;
exports.checkSlidingWindowRateLimit = checkSlidingWindowRateLimit;
exports.resetRateLimitStore = resetRateLimitStore;
function getBucketStore() {
    if (!globalThis.__veltrixRateLimitMap) {
        globalThis.__veltrixRateLimitMap = new Map();
    }
    return globalThis.__veltrixRateLimitMap;
}
function extractClientIp(headers) {
    var _a, _b;
    const xff = headers.get("x-forwarded-for");
    if (xff) {
        const first = (_a = xff.split(",")[0]) === null || _a === void 0 ? void 0 : _a.trim();
        if (first)
            return first;
    }
    const realIp = (_b = headers.get("x-real-ip")) === null || _b === void 0 ? void 0 : _b.trim();
    if (realIp)
        return realIp;
    return "127.0.0.1";
}
function checkSlidingWindowRateLimit(bucketKey, maxRequests, windowMs, nowMs = Date.now()) {
    var _a, _b;
    const store = getBucketStore();
    const windowStart = nowMs - windowMs;
    const existing = ((_a = store.get(bucketKey)) !== null && _a !== void 0 ? _a : []).filter((ts) => ts > windowStart);
    if (existing.length >= maxRequests) {
        const oldest = (_b = existing[0]) !== null && _b !== void 0 ? _b : nowMs;
        const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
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
            }
            else {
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
function resetRateLimitStore() {
    if (globalThis.__veltrixRateLimitMap) {
        globalThis.__veltrixRateLimitMap.clear();
    }
}
