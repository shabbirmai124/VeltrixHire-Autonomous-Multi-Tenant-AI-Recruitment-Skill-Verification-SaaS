from __future__ import annotations

import math
import time
from collections import defaultdict
from dataclasses import dataclass
from threading import Lock


@dataclass
class RateLimitResult:
    allowed: bool
    retry_after_seconds: int


_BUCKETS: dict[str, list[float]] = defaultdict(list)
_LOCK = Lock()


def extract_client_ip(headers: dict[str, str]) -> str:
    lowered = {k.lower(): v for k, v in headers.items()}
    forwarded = lowered.get("x-forwarded-for", "")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    real_ip = lowered.get("x-real-ip", "").strip()
    if real_ip:
        return real_ip
    return "local-client"


def check_sliding_window_rate_limit(
    key: str,
    max_requests: int,
    window_seconds: float = 60.0,
    now: float | None = None,
) -> RateLimitResult:
    ts = time.time() if now is None else now
    cutoff = ts - window_seconds
    with _LOCK:
        active = [stamp for stamp in _BUCKETS[key] if stamp > cutoff]
        if len(active) >= max_requests:
            retry_after = max(1, math.ceil((active[0] + window_seconds) - ts))
            _BUCKETS[key] = active
            return RateLimitResult(allowed=False, retry_after_seconds=retry_after)
        active.append(ts)
        _BUCKETS[key] = active
        return RateLimitResult(allowed=True, retry_after_seconds=0)


def reset_rate_limits() -> None:
    with _LOCK:
        _BUCKETS.clear()
