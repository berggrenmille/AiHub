// Which language a view is written in (DESIGN.md › Views). Views under messages and older dashboards
// use AiHub's own components, under root = Stack([...]). Dashboards use OpenUI's dashboard library,
// under root = Dashboard([...]).

export const DASHBOARD_ROOT = "Dashboard";
export const DASHBOARD_ID = "aihub-dashboard";

export type ViewLanguage = "view" | "dashboard";

const DASHBOARD_START = /^\s*root\s*=\s*Dashboard\s*\(/m;

/** The language a program is written in, by what its root is. */
export function viewLanguage(program: string): ViewLanguage {
  return DASHBOARD_START.test(program) ? "dashboard" : "view";
}
