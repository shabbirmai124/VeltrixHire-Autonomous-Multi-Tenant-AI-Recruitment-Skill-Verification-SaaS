"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildV1HealthPayload = buildV1HealthPayload;
const supabase_backend_1 = require("@/lib/server/supabase-backend");
function buildV1HealthPayload() {
    var _a, _b, _c, _d;
    const supabaseCfg = (0, supabase_backend_1.getSupabaseServerConfig)();
    const geminiConfigured = Boolean((_a = process.env.GEMINI_API_KEY) === null || _a === void 0 ? void 0 : _a.trim());
    return {
        status: "ok",
        app_name: ((_b = process.env.APP_NAME) === null || _b === void 0 ? void 0 : _b.trim()) || "VeltrixHire",
        version: ((_c = process.env.APP_VERSION) === null || _c === void 0 ? void 0 : _c.trim()) || "0.3.0",
        environment: ((_d = process.env.ENVIRONMENT) === null || _d === void 0 ? void 0 : _d.trim()) || process.env.NODE_ENV || "development",
        integrations: {
            supabase_configured: Boolean(supabaseCfg),
            gemini_configured: geminiConfigured,
        },
    };
}
