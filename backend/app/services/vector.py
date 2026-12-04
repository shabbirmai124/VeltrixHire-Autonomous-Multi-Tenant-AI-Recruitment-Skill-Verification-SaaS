from __future__ import annotations

import hashlib
import json
import math
import re
from typing import Any, Sequence

EMBEDDING_DIMENSIONS = 768


def l2_normalize(vector: Sequence[float]) -> list[float]:
    if not vector:
        return [0.0] * EMBEDDING_DIMENSIONS
    norm = math.sqrt(sum(float(v) * float(v) for v in vector))
    if norm == 0.0:
        return [0.0 for _ in vector]
    return [float(v) / norm for v in vector]


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = 0.0
    norm_a = 0.0
    norm_b = 0.0
    for x, y in zip(a, b):
        fx = float(x)
        fy = float(y)
        dot += fx * fy
        norm_a += fx * fx
        norm_b += fy * fy
    denom = math.sqrt(norm_a) * math.sqrt(norm_b)
    if denom == 0.0:
        return 0.0
    return max(-1.0, min(1.0, dot / denom))


def parse_pgvector(raw: Any) -> list[float] | None:
    if raw is None:
        return None
    if isinstance(raw, list):
        try:
            return [float(x) for x in raw]
        except (TypeError, ValueError):
            return None
    if isinstance(raw, str):
        cleaned = raw.strip()
        if cleaned.startswith("[") and cleaned.endswith("]"):
            try:
                parsed = json.loads(cleaned)
                if isinstance(parsed, list):
                    return [float(x) for x in parsed]
            except (ValueError, TypeError):
                return None
    return None


def compute_hybrid_match_score(
    rubric_score: float, cosine_sim: float
) -> tuple[float, float]:
    clamped_sim = max(0.0, min(1.0, float(cosine_sim)))
    similarity_pct = round(clamped_sim * 100.0, 1)
    clamped_rubric = max(0.0, min(100.0, float(rubric_score)))
    hybrid = round(0.75 * clamped_rubric + 0.25 * similarity_pct, 1)
    return similarity_pct, hybrid


def compute_final_score(match_score: float, technical_score: float) -> float:
    return round(0.40 * float(match_score) + 0.60 * float(technical_score), 1)


def deterministic_embedding(
    text: str, dimensions: int = EMBEDDING_DIMENSIONS
) -> list[float]:
    cleaned = re.sub(r"[^a-z0-9+#._\s-]", " ", text.lower())
    tokens = [tok for tok in cleaned.split() if len(tok) > 1]
    vec = [0.0] * dimensions

    for token in tokens:
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        idx1 = int.from_bytes(digest[0:2], "little") % dimensions
        idx2 = int.from_bytes(digest[2:4], "little") % dimensions
        idx3 = int.from_bytes(digest[4:6], "little") % dimensions
        vec[idx1] += 1.0
        vec[idx2] += 0.65
        vec[idx3] -= 0.35

    if not tokens:
        vec[0] = 1.0
    return l2_normalize(vec)
