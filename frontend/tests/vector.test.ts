import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampScore,
  computeFinalScore,
  computeHybridMatchScore,
  cosineSimilarity,
  deterministicEmbedding,
  l2Normalize,
  parsePgvector,
} from "@/lib/server/vector";

describe("vector math and hybrid scoring", () => {
  it("normalizes vectors to unit L2 length", () => {
    const norm = l2Normalize([3, 4]);
    assert.equal(norm.length, 2);
    assert.ok(Math.abs(norm[0] - 0.6) < 1e-9);
    assert.ok(Math.abs(norm[1] - 0.8) < 1e-9);
    assert.deepEqual(l2Normalize([0, 0]), [0, 0]);
  });

  it("computes cosine similarity and handles mismatched lengths safely", () => {
    assert.ok(Math.abs(cosineSimilarity([1, 0], [1, 0]) - 1) < 1e-9);
    assert.ok(Math.abs(cosineSimilarity([1, 0], [0, 1]) - 0) < 1e-9);
    assert.equal(cosineSimilarity([1, 0], [1]), 0);
  });

  it("parses pgvector string and array representations", () => {
    assert.deepEqual(parsePgvector("[0.25, -0.5, 0.75]"), [0.25, -0.5, 0.75]);
    assert.deepEqual(parsePgvector([0.1, 0.2]), [0.1, 0.2]);
    assert.equal(parsePgvector("invalid-vector"), null);
    assert.equal(parsePgvector(null), null);
  });

  it("enforces 75/25 hybrid match formula and 40/60 final ranking formula", () => {
    const { similarityPct, hybridMatchScore } = computeHybridMatchScore(80, 0.8);
    assert.equal(similarityPct, 80);
    assert.equal(hybridMatchScore, 80);

    const mixed = computeHybridMatchScore(90, 0.5);
    assert.equal(mixed.similarityPct, 50);
    assert.equal(mixed.hybridMatchScore, 80); // 0.75 * 90 + 0.25 * 50 = 67.5 + 12.5

    assert.equal(computeFinalScore(80, 90), 86); // 0.40 * 80 + 0.60 * 90 = 32 + 54
    assert.equal(clampScore(105.4), 100);
    assert.equal(clampScore(-4.2), 0);
  });

  it("produces deterministic 768-dimension semantic embeddings", () => {
    const embA = deterministicEmbedding("FastAPI PostgreSQL pgvector distributed systems");
    const embB = deterministicEmbedding("FastAPI PostgreSQL pgvector distributed systems");
    const embC = deterministicEmbedding("Accounting payroll reconciliation spreadsheets");

    assert.equal(embA.length, 768);
    assert.ok(cosineSimilarity(embA, embB) > 0.999);
    assert.ok(cosineSimilarity(embA, embC) < 0.5);
  });
});
