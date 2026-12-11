import type { ReactNode } from "react";
import { ToastProvider } from "./Toast.tsx";
import { TooltipProvider } from "./Tooltip.tsx";

/** What the components need above them: one tooltip timer for the page, and the toasts' corner. */
export function UiProvider({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider delayDuration={400} skipDelayDuration={200}>
      <ToastProvider>{children}</ToastProvider>
    </TooltipProvider>
  );
}
