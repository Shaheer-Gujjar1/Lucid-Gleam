import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, onCheckedChange, ...props }, ref) => (
  <SwitchPrimitives.Root
    onCheckedChange={(checked) => {
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(10);
        } catch {
          // Ignore unsupported environments
        }
      }
      onCheckedChange?.(checked);
    }}
    className={cn(
      "group peer inline-flex h-8 w-[52px] md:h-6 md:w-11 shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors duration-200 data-[state=checked]:bg-primary data-[state=checked]:border-primary data-[state=unchecked]:bg-muted data-[state=unchecked]:border-foreground/30 md:data-[state=unchecked]:border-transparent md:data-[state=unchecked]:bg-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        "pointer-events-none flex items-center justify-center rounded-full shadow-md ring-0 transition-all duration-200 data-[state=unchecked]:h-4 data-[state=unchecked]:w-4 data-[state=unchecked]:translate-x-1 data-[state=unchecked]:bg-foreground/55 data-[state=checked]:h-6 data-[state=checked]:w-6 data-[state=checked]:translate-x-[22px] data-[state=checked]:bg-primary-foreground md:data-[state=unchecked]:h-5 md:data-[state=unchecked]:w-5 md:data-[state=unchecked]:translate-x-0 md:data-[state=unchecked]:bg-background md:data-[state=checked]:h-5 md:data-[state=checked]:w-5 md:data-[state=checked]:translate-x-5 md:data-[state=checked]:bg-background",
      )}
    >
      <Check className="h-3.5 w-3.5 stroke-[3] text-primary hidden group-data-[state=checked]:block md:group-data-[state=checked]:hidden" />
    </SwitchPrimitives.Thumb>
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
