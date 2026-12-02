import * as React from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

interface ResponsiveDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

/**
 * Renders a native bottom sheet (Drawer) on mobile viewports and a centered Dialog on desktop.
 */
function ResponsiveDialog({ open, onOpenChange, children }: ResponsiveDialogProps) {
  const isMobile = useIsMobile();
  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        {children}
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {children}
    </Dialog>
  );
}

function ResponsiveDialogTrigger({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile();
  return isMobile ? <DrawerTrigger asChild>{children}</DrawerTrigger> : <DialogTrigger asChild>{children}</DialogTrigger>;
}

const ResponsiveDialogContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => {
    const isMobile = useIsMobile();
    if (isMobile) {
      return (
        <DrawerContent ref={ref} className={cn("px-4 pb-6", className)} {...props}>
          <div className="overflow-y-auto max-h-[78dvh] pr-0.5">{children}</div>
        </DrawerContent>
      );
    }
    return (
      <DialogContent ref={ref} className={className} {...props}>
        {children}
      </DialogContent>
    );
  },
);
ResponsiveDialogContent.displayName = "ResponsiveDialogContent";

function ResponsiveDialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const isMobile = useIsMobile();
  return isMobile ? (
    <DrawerHeader className={cn("px-0 pt-2 pb-3 text-left", className)} {...props} />
  ) : (
    <DialogHeader className={className} {...props} />
  );
}

function ResponsiveDialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const isMobile = useIsMobile();
  return isMobile ? (
    <DrawerFooter className={cn("px-0 pt-3 pb-1 flex-row gap-2 [&>*]:flex-1", className)} {...props} />
  ) : (
    <DialogFooter className={className} {...props} />
  );
}

const ResponsiveDialogTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => {
    const isMobile = useIsMobile();
    return isMobile ? (
      <DrawerTitle ref={ref} className={cn("text-lg font-bold tracking-tight", className)} {...props} />
    ) : (
      <DialogTitle ref={ref} className={className} {...props} />
    );
  },
);
ResponsiveDialogTitle.displayName = "ResponsiveDialogTitle";

const ResponsiveDialogDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => {
  const isMobile = useIsMobile();
  return isMobile ? (
    <DrawerDescription ref={ref} className={className} {...props} />
  ) : (
    <DialogDescription ref={ref} className={className} {...props} />
  );
});
ResponsiveDialogDescription.displayName = "ResponsiveDialogDescription";

export {
  ResponsiveDialog,
  ResponsiveDialogTrigger,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogFooter,
  ResponsiveDialogTitle,
  ResponsiveDialogDescription,
};
