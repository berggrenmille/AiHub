// Whether and where the app looks for updates. electron-builder writes app-update.yml into the
// installed app when the build names a feed (KONTOR_UPDATE_URL or KONTOR_GITHUB_OWNER/REPO, see
// electron-builder.config.cjs). Without one, or in development, the app never looks: no requests,
// no errors in the log.

export type UpdateFeed = { kind: "off"; why: string } | { kind: "built-in" } | { kind: "generic"; url: string };

export interface UpdateInput {
  packaged: boolean;
  /** Whether the build wrote app-update.yml. */
  hasUpdateConfig: boolean;
  /** KONTOR_UPDATE_URL at run time: points an installed app at another generic feed, for testing a release. */
  overrideUrl: string | undefined;
}

export function updateFeed(input: UpdateInput): UpdateFeed {
  if (!input.packaged) return { kind: "off", why: "development build" };
  const url = input.overrideUrl?.trim();
  if (url) {
    if (!/^https:\/\//.test(url)) return { kind: "off", why: "KONTOR_UPDATE_URL must be an https address" };
    return { kind: "generic", url };
  }
  if (!input.hasUpdateConfig) return { kind: "off", why: "no update feed was configured for this build" };
  return { kind: "built-in" };
}
