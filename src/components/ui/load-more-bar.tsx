import { Button } from "@/components/ui/button";
import { ChevronDown } from "lucide-react";

interface LoadMoreBarProps {
  visibleCount: number;
  totalCount: number;
  step?: number;
  onShowMore: () => void;
  itemLabel?: string;
}

/**
 * Compact pagination bar for longer student, attendance, marks, and file lists.
 */
export function LoadMoreBar({
  visibleCount,
  totalCount,
  step = 20,
  onShowMore,
  itemLabel = "items",
}: LoadMoreBarProps) {
  if (totalCount <= visibleCount) return null;

  const remaining = totalCount - visibleCount;
  const nextBatch = Math.min(step, remaining);

  return (
    <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-2.5 rounded-2xl border border-border/70 bg-muted/30 px-4 py-3">
      <p className="text-xs text-muted-foreground font-medium tabular-nums">
        Showing <span className="font-bold text-foreground">{visibleCount}</span> of{" "}
        <span className="font-bold text-foreground">{totalCount}</span> {itemLabel}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onShowMore}
        className="w-full sm:w-auto gap-1.5 text-xs rounded-xl"
      >
        <ChevronDown className="h-3.5 w-3.5" />
        Load {nextBatch} more
      </Button>
    </div>
  );
}
