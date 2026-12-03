"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOCAL_SESSION_COOKIE = void 0;
exports.hashLocalPassword = hashLocalPassword;
exports.verifyLocalPassword = verifyLocalPassword;
exports.signLocalSessionToken = signLocalSessionToken;
exports.verifyLocalSessionToken = verifyLocalSessionToken;
exports.extractCookieValue = extractCookieValue;
exports.authenticateEmployerLocal = authenticateEmployerLocal;
const node_crypto_1 = __importDefault(require("node:crypto"));
const store_1 = require("@/lib/server/store");
exports.LOCAL_SESSION_COOKIE = "veltrix_local_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
function getSessionSecret() {
    var _a;
    const configured = (_a = process.env.LOCAL_SESSION_SECRET) === null || _a === void 0 ? void 0 : _a.trim();
    if (configured)
        return configured;
    if (!globalThis.__veltrixSessionSecret) {
        globalThis.__veltrixSessionSecret = node_crypto_1.default.randomBytes(32).toString("hex");
    }
    return globalThis.__veltrixSessionSecret;
}
function hashLocalPassword(password, existingSalt) {
    const salt = existingSalt || node_crypto_1.default.randomBytes(16).toString("hex");
    const hash = node_crypto_1.default.scryptSync(password, salt, 64).toString("hex");
    return { salt, hash };
}
function verifyLocalPassword(password, salt, expectedHash) {
    const computed = node_crypto_1.default.scryptSync(password, salt, 64).toString("hex");
    const a = Buffer.from(computed, "hex");
    const b = Buffer.from(expectedHash, "hex");
    if (a.length !== b.length)
        return false;
    return node_crypto_1.default.timingSafeEqual(a, b);
}
function signLocalSessionToken(payload) {
    const fullPayload = Object.assign(Object.assign({}, payload), { exp: Date.now() + SESSION_TTL_MS });
    const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString("base64url");
    const sig = node_crypto_1.default
        .createHmac("sha256", getSessionSecret())
        .update(encoded)
        .digest("base64url");
    return `${encoded}.${sig}`;
}
function verifyLocalSessionToken(token) {
    if (!token || !token.includes("."))
        return null;
    const parts = token.split(".");
    if (parts.length !== 2)
        return null;
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig)
        return null;
    const expectedSig = node_crypto_1.default
        .createHmac("sha256", getSessionSecret())
        .update(encoded)
        .digest("base64url");
    const a = Buffer.from(providedSig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !node_crypto_1.default.timingSafeEqual(a, b)) {
        return null;
    }
    try {
        const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
        if (!parsed.employer_id || !parsed.email || parsed.exp < Date.now()) {
            return null;
        }
        return parsed;
    }
    catch (_a) {
        return null;
    }
}
function extractCookieValue(cookieHeader, cookieName) {
    if (!cookieHeader)
        return null;
    const pairs = cookieHeader.split(";");
    for (const pair of pairs) {
        const idx = pair.indexOf("=");
        if (idx === -1)
            continue;
        const key = pair.slice(0, idx).trim();
        if (key === cookieName) {
            return decodeURIComponent(pair.slice(idx + 1).trim());
        }
    }
    return null;
}
function authenticateEmployerLocal(authHeader, cookieHeader) {
    let token = null;
    if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
        token = authHeader.slice(7).trim();
    }
    if (!token) {
        token = extractCookieValue(cookieHeader, exports.LOCAL_SESSION_COOKIE);
    }
    const session = verifyLocalSessionToken(token);
    if (!session)
        return null;
    const store = (0, store_1.getMemoryStore)();
    let emp = store.employers.get(session.employer_id);
    if (!emp) {
        emp = {
            id: session.employer_id,
            company_name: session.company_name,
            email: session.email,
            plan_tier: "free_pilot",
            max_screenings: 15,
            screenings_used: 0,
            calendly_url: null,
        };
        store.employers.set(emp.id, emp);
    }
    return {
        id: emp.id,
        actor_user_id: session.actor_user_id,
        actor_email: session.email,
        role: session.role,
        email: emp.email,
        company_name: emp.company_name,
        plan_tier: emp.plan_tier,
        max_screenings: emp.max_screenings,
        screenings_used: emp.screenings_used,
        calendly_url: emp.calendly_url,
    };
}
