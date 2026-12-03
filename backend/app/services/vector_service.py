from __future__ import annotations

import hashlib
import json
import math
import re
import time
from dataclasses import dataclass

from app.core.config import get_settings


@dataclass(slots=True)
class EmbeddingUsage:
    model: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int


def clamp_score(value: float) -> float:
    return round(max(0.0, min(100.0, float(value))), 1)


def l2_normalize(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vector))
    if norm <= 1e-12:
        return [0.0 for _ in vector]
    return [v / norm for v in vector]


def deterministic_embedding(text: str, dims: int = 768) -> list[float]:
    vec = [0.0] * dims
    tokens = [t for t in re.sub(r"[^a-z0-9+#.\s]", " ", text.lower()).split() if t]
    if not tokens:
        vec[0] = 1.0
        return vec

    for token in tokens:
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "big") % dims
        sign = 1.0 if digest[4] % 2 == 0 else -1.0
        vec[idx] += sign

    return l2_normalize(vec)


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b:
        return 0.0
    length = min(len(a), len(b))
    dot = sum(a[i] * b[i] for i in range(length))
    na = math.sqrt(sum(a[i] * a[i] for i in range(length)))
    nb = math.sqrt(sum(b[i] * b[i] for i in range(length)))
    if na <= 1e-12 or nb <= 1e-12:
        return 0.0
    return max(-1.0, min(1.0, dot / (na * nb)))


def parse_pgvector(raw: object) -> list[float] | None:
    if isinstance(raw, list):
        return [float(x) for x in raw]
    if isinstance(raw, str) and raw.startswith("[") and raw.endswith("]"):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [float(x) for x in parsed]
        except Exception:
            return None
    return None


def compute_hybrid_match_score(rubric_score: float, cosine_sim: float) -> tuple[float, float]:
    similarity_pct = clamp_score(max(0.0, cosine_sim) * 100.0)
    hybrid = clamp_score(0.75 * clamp_score(rubric_score) + 0.25 * similarity_pct)
    return similarity_pct, hybrid


def compute_final_score(match_score: float, technical_score: float) -> float:
    return clamp_score(0.40 * clamp_score(match_score) + 0.60 * clamp_score(technical_score))


def generate_embedding(
    text: str, task_type: str = "RETRIEVAL_DOCUMENT"
) -> tuple[list[float], EmbeddingUsage]:
    started = time.perf_counter()
    settings = get_settings()
    dims = settings.embedding_dimensions
    snippet = text[:8000]
    approx_tokens = max(1, len(snippet) // 4)

    if settings.gemini_configured:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.gemini_api_key.strip())
            result = client.models.embed_content(
                model=settings.gemini_embedding_model,
                contents=snippet,
                config=types.EmbedContentConfig(
                    task_type=task_type,
                    output_dimensionality=dims,
                ),
            )
            embeddings = getattr(result, "embeddings", None) or []
            values = list(embeddings[0].values) if embeddings else []
            if values:
                elapsed = max(1, int((time.perf_counter() - started) * 1000))
                return l2_normalize([float(v) for v in values]), EmbeddingUsage(
                    model=settings.gemini_embedding_model,
                    prompt_tokens=approx_tokens,
                    completion_tokens=0,
                    latency_ms=elapsed,
                )
        except Exception:
            pass

    elapsed = max(1, int((time.perf_counter() - started) * 1000))
    return deterministic_embedding(text, dims), EmbeddingUsage(
        model=f"{settings.gemini_embedding_model} (local-fallback)",
        prompt_tokens=approx_tokens,
        completion_tokens=0,
        latency_ms=elapsed,
    )
