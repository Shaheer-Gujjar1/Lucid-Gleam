import * as React from "react";
import { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Shared compact empty state card with icon, message, and single optional CTA.
 */
export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <Card className={cn("border-dashed", className)}>
      <CardContent className="flex flex-col items-center justify-center py-12 px-5 text-center">
        <div className="h-12 w-12 rounded-2xl bg-sage-panel flex items-center justify-center mb-4">
          <Icon className="h-6 w-6 text-foreground/80" />
        </div>
        <p className="text-base font-semibold text-foreground">{title}</p>
        {description && (
          <p className="text-xs text-muted-foreground mt-1.5 max-w-xs leading-relaxed">{description}</p>
        )}
        {action && <div className="mt-4 w-full sm:w-auto flex justify-center">{action}</div>}
      </CardContent>
    </Card>
  );
}
