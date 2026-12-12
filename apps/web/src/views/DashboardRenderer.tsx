import { useSyncExternalStore } from "react";
import { ThemeProvider, type ThemeProviderProps } from "@openuidev/dashboard-library";
import { Renderer, type RendererProps } from "@openuidev/react-lang";
import { dashboardLibrary } from "@aihub/views/dashboard-library";

// A dashboard written with OpenUI's dashboard library (DESIGN.md › Views), drawn in Kontor's colours.
// The library and its charts load the first time a dashboard shows, apart from views under messages.
// Everything it draws comes from this install: it fetches nothing but Kontor's own data tools.

/** The library's colours, as Kontor's: its theme variables, which follow the light or dark theme. */
const AIHUB_TOKENS: ThemeProviderProps["lightTheme"] = {
  page: "transparent",
  surface: "var(--surface)",
  surfaceSubtle: "var(--surface-2)",
  border: "var(--border)",
  borderStrong: "var(--border-strong)",
  ink: "var(--text)",
  inkSecondary: "var(--muted)",
  inkMuted: "var(--muted)",
  accent: "var(--accent)",
  accentInk: "var(--on-accent)",
  shadow: "var(--shadow-sm)",
  shadowPop: "var(--shadow)",
};

type Mode = "light" | "dark";

function readMode(): Mode {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function onModeChange(changed: () => void): () => void {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export function DashboardRenderer(props: Omit<RendererProps, "library">) {
  const mode = useSyncExternalStore(onModeChange, readMode, (): Mode => "dark");
  return (
    <ThemeProvider mode={mode} lightTheme={AIHUB_TOKENS} darkTheme={AIHUB_TOKENS}>
      <Renderer {...props} library={dashboardLibrary} />
    </ThemeProvider>
  );
}
