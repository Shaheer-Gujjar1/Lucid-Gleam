import { Skeleton } from "@/components/ui/skeleton";

interface PageSkeletonProps {
  variant?: "grid" | "list";
  count?: number;
}

/**
 * Unified skeleton screen shown while pages or class sections load.
 */
export function PageSkeleton({ variant = "grid", count = 4 }: PageSkeletonProps) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading content">
      {/* Mobile Deep Forest Hero Skeleton */}
      <Skeleton className="h-32 w-full rounded-[24px]" />
      {/* Toolbar / Search Skeleton */}
      <div className="flex items-center gap-3">
        <Skeleton className="h-10 flex-1 rounded-xl" />
        <Skeleton className="h-10 w-28 rounded-xl hidden sm:block" />
      </div>
      {variant === "list" ? (
        <div className="space-y-3">
          {Array.from({ length: count }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: count }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full rounded-2xl" />
          ))}
        </div>
      )}
    </div>
  );
}
