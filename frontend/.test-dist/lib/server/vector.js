"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.l2Normalize = l2Normalize;
exports.cosineSimilarity = cosineSimilarity;
exports.parsePgvector = parsePgvector;
exports.clampScore = clampScore;
exports.computeHybridMatchScore = computeHybridMatchScore;
exports.computeFinalScore = computeFinalScore;
exports.deterministicEmbedding = deterministicEmbedding;
function l2Normalize(vector) {
    if (vector.length === 0)
        return [];
    let sumSq = 0;
    for (const v of vector) {
        sumSq += v * v;
    }
    const norm = Math.sqrt(sumSq);
    if (norm === 0)
        return vector;
    return vector.map((v) => v / norm);
}
function cosineSimilarity(vecA, vecB) {
    if (!vecA.length || !vecB.length || vecA.length !== vecB.length) {
        return 0;
    }
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < vecA.length; i += 1) {
        const a = vecA[i];
        const b = vecB[i];
        dot += a * b;
        normA += a * a;
        normB += b * b;
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    if (denom === 0)
        return 0;
    return dot / denom;
}
function parsePgvector(raw) {
    if (raw == null)
        return null;
    if (Array.isArray(raw)) {
        return raw.map((x) => Number(x));
    }
    if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (!trimmed)
            return null;
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) {
                return parsed.map((x) => Number(x));
            }
        }
        catch (_a) {
            return null;
        }
    }
    return null;
}
function clampScore(value) {
    return Number(Math.max(0, Math.min(100, value)).toFixed(1));
}
function computeHybridMatchScore(rubricScore, semanticSimilarity) {
    const similarityPct = clampScore(Math.max(0, semanticSimilarity) * 100.0);
    const hybridMatchScore = clampScore(0.75 * rubricScore + 0.25 * similarityPct);
    return { similarityPct, hybridMatchScore };
}
function computeFinalScore(matchScore, technicalScore) {
    return clampScore(0.4 * matchScore + 0.6 * technicalScore);
}
function deterministicEmbedding(text, dims = 768) {
    const vec = new Array(dims).fill(0);
    const tokens = text
        .toLowerCase()
        .replace(/[^a-z0-9+#.]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 2);
    for (const token of tokens) {
        let h1 = 2166136261;
        let h2 = 0x9e3779b9;
        for (let i = 0; i < token.length; i += 1) {
            const code = token.charCodeAt(i);
            h1 ^= code;
            h1 = Math.imul(h1, 16777619);
            h2 ^= code + i * 31;
            h2 = Math.imul(h2, 2246822519);
        }
        const idx1 = Math.abs(h1) % dims;
        const idx2 = Math.abs(h2) % dims;
        vec[idx1] += 1.0;
        vec[idx2] += h2 % 2 === 0 ? 0.5 : -0.5;
    }
    return l2Normalize(vec);
}
