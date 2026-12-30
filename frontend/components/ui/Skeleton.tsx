export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded bg-hairline-strong/80 ${className}`}
      aria-hidden="true"
    />
  );
}

export function LeaderboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid border border-hairline bg-surface sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-hairline rounded-lg">
        {[1, 2, 3, 4].map((idx) => (
          <div key={idx} className="p-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-7 w-16" />
          </div>
        ))}
      </div>
      <div className="rounded-lg border border-hairline bg-surface divide-y divide-hairline">
        {[1, 2, 3, 4, 5].map((row) => (
          <div
            key={row}
            className="flex items-center justify-between gap-4 px-5 py-4"
          >
            <div className="space-y-2">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-64" />
            </div>
            <div className="flex items-center gap-3">
              <Skeleton className="h-6 w-20" />
              <Skeleton className="h-6 w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
