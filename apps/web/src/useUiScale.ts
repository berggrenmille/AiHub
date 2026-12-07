import { useLayoutEffect } from "react";
import { uiScaleFor } from "./lib/uiScale.ts";

/**
 * Keeps `--ui-scale` on the page current with the window's size. The stylesheet zooms the app by it,
 * so type and spacing scale together (lib/uiScale.ts).
 */
export function useUiScale(): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const apply = () => root.style.setProperty("--ui-scale", String(uiScaleFor(window.innerWidth, window.innerHeight)));
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      root.style.removeProperty("--ui-scale");
    };
  }, []);
}
