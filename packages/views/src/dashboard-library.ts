import { componentGroups, dashboardComponents } from "@openuidev/dashboard-library";
import { createLibrary } from "@openuidev/react-lang";
import { DASHBOARD_ID, DASHBOARD_ROOT } from "./dashboard.ts";
import { VIEW_FUNCTIONS } from "./library.ts";

// The dashboard library with its React components, for the web app that draws dashboards
// (DESIGN.md › Views). Its components come from OpenUI's dashboard library, installed with AiHub and
// pinned: nothing here reaches OpenUI's or anyone's service. AiHub adds its @Time function.
//
// It loads React, charts and their styles, which the daemon doesn't need, so the daemon checks
// programs against dashboard-spec.json, written from this library by `npm run dashboard-spec`.
// A test fails when the two differ.

export const dashboardLibrary = createLibrary({
  components: dashboardComponents,
  componentGroups,
  functions: VIEW_FUNCTIONS,
  root: DASHBOARD_ROOT,
  id: DASHBOARD_ID,
});
