import type { LibraryJSONSchema, LibrarySpec } from "@openuidev/lang-core";
import spec from "./dashboard-spec.json" with { type: "json" };

// The dashboard library as plain data (dashboard-library.ts says why), for checking programs and
// writing the guide without loading React.

export const dashboardSpec = spec as unknown as LibrarySpec & { schema: LibraryJSONSchema };
