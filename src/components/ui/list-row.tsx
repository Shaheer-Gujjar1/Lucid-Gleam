import * as React from "react";
import { cn } from "@/lib/utils";

interface ListRowProps {
  leading?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  divider?: boolean;
  className?: string;
}

/**
 * Android-style 56px+ touch row for settings toggles, class items, and action lists.
 */
export function ListRow({
  leading,
  title,
  description,
  trailing,
  onClick,
  divider = false,
  className,
}: ListRowProps) {
  const interactive = Boolean(onClick);
  return (
    <div
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
      className={cn(
        "flex min-h-[56px] items-center justify-between gap-3 py-2.5 px-1 transition-colors",
        interactive && "cursor-pointer rounded-xl px-2.5 hover:bg-muted/50 active:bg-muted/70",
        divider && "border-b border-border/70",
        className,
      )}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {leading && (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-foreground/80">
            {leading}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-foreground leading-snug">{title}</div>
          {description && (
            <div className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{description}</div>
          )}
        </div>
      </div>
      {trailing && <div className="shrink-0 flex items-center gap-2">{trailing}</div>}
    </div>
  );
}
