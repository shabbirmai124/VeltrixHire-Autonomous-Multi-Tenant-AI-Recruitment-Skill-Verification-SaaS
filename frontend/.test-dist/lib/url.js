"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sanitizeExternalUrl = sanitizeExternalUrl;
exports.escapeCsvCell = escapeCsvCell;
function sanitizeExternalUrl(rawUrl) {
    if (!rawUrl)
        return null;
    const trimmed = rawUrl.trim();
    if (!trimmed)
        return null;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return parsed.toString();
        }
        return null;
    }
    catch (_a) {
        return null;
    }
}
function escapeCsvCell(val) {
    const raw = String(val !== null && val !== void 0 ? val : "");
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replaceAll('"', '""')}"`;
}
