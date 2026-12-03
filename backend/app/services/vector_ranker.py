import json
from typing import Any

import numpy as np


def l2_normalize(vector: list[float]) -> list[float]:
    """Return L2-normalized float list (required for truncated Gemini embeddings)."""
    if not vector:
        return []
    arr = np.asarray(vector, dtype=np.float64)
    norm = float(np.linalg.norm(arr))
    if norm == 0.0:
        return arr.tolist()
    return (arr / norm).tolist()


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Compute cosine similarity between two equal-length vectors in [-1, 1]."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    a = np.asarray(vec_a, dtype=np.float64)
    b = np.asarray(vec_b, dtype=np.float64)
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom == 0.0:
        return 0.0
    return float(np.dot(a, b) / denom)


def parse_pgvector(raw_value: Any) -> list[float] | None:
    """Safely deserialize a Supabase pgvector column value without eval()."""
    if raw_value is None:
        return None
    if isinstance(raw_value, list):
        return [float(x) for x in raw_value]
    if isinstance(raw_value, str):
        stripped = raw_value.strip()
        if not stripped:
            return None
        parsed = json.loads(stripped)
        if isinstance(parsed, list):
            return [float(x) for x in parsed]
    return None


def clamp_score(value: float) -> float:
    """Clamp numeric score to [0.0, 100.0] rounded to 1 decimal place."""
    return round(max(0.0, min(100.0, float(value))), 1)


def compute_hybrid_match_score(
    rubric_score: float, semantic_similarity: float
) -> tuple[float, float]:
    """Combine vector cosine similarity (25%) + AI rubric score (75%) into match_score."""
    similarity_pct = clamp_score(max(0.0, semantic_similarity) * 100.0)
    hybrid = clamp_score((0.75 * float(rubric_score)) + (0.25 * similarity_pct))
    return similarity_pct, hybrid


def compute_final_score(match_score: float, technical_score: float) -> float:
    """Compute final leaderboard score: 40% CV Match + 60% Live Technical Assessment."""
    return clamp_score((0.40 * float(match_score)) + (0.60 * float(technical_score)))
