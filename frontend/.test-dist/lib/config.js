"use strict";
var _a, _b;
Object.defineProperty(exports, "__esModule", { value: true });
exports.API_BASE_URL = exports.APP_NAME = void 0;
exports.getSupabaseEnv = getSupabaseEnv;
exports.isSupabaseConfigured = isSupabaseConfigured;
exports.APP_NAME = ((_a = process.env.NEXT_PUBLIC_APP_NAME) === null || _a === void 0 ? void 0 : _a.trim()) || "VeltrixHire";
exports.API_BASE_URL = ((_b = process.env.NEXT_PUBLIC_API_URL) === null || _b === void 0 ? void 0 : _b.trim()) || "";
function getSupabaseEnv() {
    var _a, _b, _c;
    const url = ((_a = process.env.NEXT_PUBLIC_SUPABASE_URL) === null || _a === void 0 ? void 0 : _a.trim()) || "";
    const publishableKey = ((_b = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) === null || _b === void 0 ? void 0 : _b.trim()) ||
        ((_c = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) === null || _c === void 0 ? void 0 : _c.trim()) ||
        "";
    if (!url || !publishableKey) {
        return null;
    }
    return { url, publishableKey };
}
function isSupabaseConfigured() {
    return getSupabaseEnv() !== null;
}
