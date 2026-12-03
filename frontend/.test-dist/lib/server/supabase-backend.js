"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthHttpError = void 0;
exports.getSupabaseServerConfig = getSupabaseServerConfig;
exports.getSupabaseAdminClient = getSupabaseAdminClient;
exports.authenticateEmployerFromSupabase = authenticateEmployerFromSupabase;
const supabase_js_1 = require("@supabase/supabase-js");
function getSupabaseServerConfig() {
    var _a, _b, _c, _d, _e;
    const url = ((_a = process.env.SUPABASE_URL) === null || _a === void 0 ? void 0 : _a.trim()) ||
        ((_b = process.env.NEXT_PUBLIC_SUPABASE_URL) === null || _b === void 0 ? void 0 : _b.trim()) ||
        "";
    const serviceRoleKey = ((_c = process.env.SUPABASE_SERVICE_ROLE_KEY) === null || _c === void 0 ? void 0 : _c.trim()) ||
        ((_d = process.env.SUPABASE_SERVICE_KEY) === null || _d === void 0 ? void 0 : _d.trim()) ||
        "";
    const bucket = ((_e = process.env.SUPABASE_STORAGE_BUCKET) === null || _e === void 0 ? void 0 : _e.trim()) || "resumes";
    if (!url || !serviceRoleKey) {
        return null;
    }
    return { url, serviceRoleKey, bucket };
}
function getSupabaseAdminClient() {
    const cfg = getSupabaseServerConfig();
    if (!cfg)
        return null;
    return (0, supabase_js_1.createClient)(cfg.url, cfg.serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
}
async function authenticateEmployerFromSupabase(supabase, authHeader) {
    var _a, _b, _c, _d, _e, _f;
    if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
        throw new AuthHttpError(401, "Authentication required. Provide a valid Bearer access token.");
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
        throw new AuthHttpError(401, "Empty Bearer token.");
    }
    const { data: userRes, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !((_a = userRes === null || userRes === void 0 ? void 0 : userRes.user) === null || _a === void 0 ? void 0 : _a.id)) {
        throw new AuthHttpError(401, "Invalid or expired Supabase session token.");
    }
    const user = userRes.user;
    const userId = user.id;
    const actorEmail = ((_b = user.email) !== null && _b !== void 0 ? _b : "").trim().toLowerCase();
    const metadata = ((_c = user.user_metadata) !== null && _c !== void 0 ? _c : {});
    const fallbackCompany = String(metadata.company_name || "My Company").trim();
    let memberRow = null;
    try {
        const { data: mData } = await supabase
            .from("employer_members")
            .select("id, employer_id, user_id, email, role, status")
            .eq("user_id", userId)
            .maybeSingle();
        if (mData) {
            memberRow = mData;
        }
        else if (actorEmail) {
            const { data: eData } = await supabase
                .from("employer_members")
                .select("id, employer_id, user_id, email, role, status")
                .eq("email", actorEmail)
                .maybeSingle();
            if (eData) {
                memberRow = eData;
                await supabase
                    .from("employer_members")
                    .update({ user_id: userId, status: "active" })
                    .eq("id", eData.id);
            }
        }
    }
    catch (_g) {
        memberRow = null;
    }
    let workspaceId = memberRow ? String(memberRow.employer_id) : userId;
    let role = ((memberRow === null || memberRow === void 0 ? void 0 : memberRow.role) || "owner");
    const { data: empRow } = await supabase
        .from("employers")
        .select("id, company_name, email, plan_tier, max_screenings, screenings_used, calendly_url")
        .eq("id", workspaceId)
        .maybeSingle();
    let row = empRow;
    if (!row) {
        const { data: inserted } = await supabase
            .from("employers")
            .insert({
            id: userId,
            company_name: fallbackCompany || "My Company",
            email: actorEmail,
            plan_tier: "free_pilot",
            max_screenings: 15,
            screenings_used: 0,
        })
            .select("*")
            .single();
        row = inserted;
        workspaceId = userId;
        role = "owner";
    }
    if (!row) {
        throw new AuthHttpError(500, "Could not resolve employer workspace.");
    }
    return {
        id: String(row.id),
        actor_user_id: userId,
        actor_email: actorEmail || String(row.email || ""),
        role,
        email: String(row.email || actorEmail),
        company_name: String(row.company_name || fallbackCompany),
        plan_tier: String(row.plan_tier || "free_pilot"),
        max_screenings: Number((_d = row.max_screenings) !== null && _d !== void 0 ? _d : 15),
        screenings_used: Number((_e = row.screenings_used) !== null && _e !== void 0 ? _e : 0),
        calendly_url: (_f = row.calendly_url) !== null && _f !== void 0 ? _f : null,
    };
}
class AuthHttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
exports.AuthHttpError = AuthHttpError;
