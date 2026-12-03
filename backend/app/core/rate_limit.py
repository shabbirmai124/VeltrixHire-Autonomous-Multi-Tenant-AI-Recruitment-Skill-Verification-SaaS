from collections import defaultdict, deque
from threading import Lock
import time
from typing import Callable

from fastapi import HTTPException, Request, status


class SlidingWindowRateLimiter:
    """Thread-safe in-memory IP sliding-window rate limiter."""

    def __init__(self) -> None:
        self._hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, scope: str, key: str, limit: int, window_seconds: int = 60) -> int | None:
        """Record a request and return retry_after seconds if limit exceeded."""
        now = time.monotonic()
        cutoff = now - window_seconds
        bucket_key = (scope, key)

        with self._lock:
            queue = self._hits[bucket_key]
            while queue and queue[0] <= cutoff:
                queue.popleft()

            if len(queue) >= limit:
                retry_after = max(1, int(window_seconds - (now - queue[0])) + 1)
                return retry_after

            queue.append(now)
            return None

    def reset(self) -> None:
        """Clear recorded windows (used by test suite)."""
        with self._lock:
            self._hits.clear()


rate_limiter = SlidingWindowRateLimiter()


def extract_client_ip(request: Request) -> str:
    """Extract originating client IP safely from headers or socket."""
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit(scope: str, limit: int, window_seconds: int = 60) -> Callable:
    """FastAPI dependency enforcing per-IP sliding window rate limits."""

    async def dependency(request: Request) -> None:
        client_ip = extract_client_ip(request)
        retry_after = rate_limiter.check(
            scope=scope,
            key=client_ip,
            limit=limit,
            window_seconds=window_seconds,
        )
        if retry_after is not None:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please wait briefly before trying again.",
                headers={"Retry-After": str(retry_after)},
            )

    return dependency
