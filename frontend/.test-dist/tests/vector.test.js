"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const vector_1 = require("@/lib/server/vector");
(0, node_test_1.describe)("vector math and hybrid scoring", () => {
    (0, node_test_1.it)("normalizes vectors to unit L2 length", () => {
        const norm = (0, vector_1.l2Normalize)([3, 4]);
        strict_1.default.equal(norm.length, 2);
        strict_1.default.ok(Math.abs(norm[0] - 0.6) < 1e-9);
        strict_1.default.ok(Math.abs(norm[1] - 0.8) < 1e-9);
        strict_1.default.deepEqual((0, vector_1.l2Normalize)([0, 0]), [0, 0]);
    });
    (0, node_test_1.it)("computes cosine similarity and handles mismatched lengths safely", () => {
        strict_1.default.ok(Math.abs((0, vector_1.cosineSimilarity)([1, 0], [1, 0]) - 1) < 1e-9);
        strict_1.default.ok(Math.abs((0, vector_1.cosineSimilarity)([1, 0], [0, 1]) - 0) < 1e-9);
        strict_1.default.equal((0, vector_1.cosineSimilarity)([1, 0], [1]), 0);
    });
    (0, node_test_1.it)("parses pgvector string and array representations", () => {
        strict_1.default.deepEqual((0, vector_1.parsePgvector)("[0.25, -0.5, 0.75]"), [0.25, -0.5, 0.75]);
        strict_1.default.deepEqual((0, vector_1.parsePgvector)([0.1, 0.2]), [0.1, 0.2]);
        strict_1.default.equal((0, vector_1.parsePgvector)("invalid-vector"), null);
        strict_1.default.equal((0, vector_1.parsePgvector)(null), null);
    });
    (0, node_test_1.it)("enforces 75/25 hybrid match formula and 40/60 final ranking formula", () => {
        const { similarityPct, hybridMatchScore } = (0, vector_1.computeHybridMatchScore)(80, 0.8);
        strict_1.default.equal(similarityPct, 80);
        strict_1.default.equal(hybridMatchScore, 80);
        const mixed = (0, vector_1.computeHybridMatchScore)(90, 0.5);
        strict_1.default.equal(mixed.similarityPct, 50);
        strict_1.default.equal(mixed.hybridMatchScore, 80); // 0.75 * 90 + 0.25 * 50 = 67.5 + 12.5
        strict_1.default.equal((0, vector_1.computeFinalScore)(80, 90), 86); // 0.40 * 80 + 0.60 * 90 = 32 + 54
        strict_1.default.equal((0, vector_1.clampScore)(105.4), 100);
        strict_1.default.equal((0, vector_1.clampScore)(-4.2), 0);
    });
    (0, node_test_1.it)("produces deterministic 768-dimension semantic embeddings", () => {
        const embA = (0, vector_1.deterministicEmbedding)("FastAPI PostgreSQL pgvector distributed systems");
        const embB = (0, vector_1.deterministicEmbedding)("FastAPI PostgreSQL pgvector distributed systems");
        const embC = (0, vector_1.deterministicEmbedding)("Accounting payroll reconciliation spreadsheets");
        strict_1.default.equal(embA.length, 768);
        strict_1.default.ok((0, vector_1.cosineSimilarity)(embA, embB) > 0.999);
        strict_1.default.ok((0, vector_1.cosineSimilarity)(embA, embC) < 0.5);
    });
});
