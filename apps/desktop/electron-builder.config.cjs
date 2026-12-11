// Packaging for Kontor's desktop shell: NSIS on Windows, dmg and zip on macOS.
// `npm run desktop:build` builds for the operating system it runs on.
//
// Signing, notarization and updates are configuration only. Each reads its secrets from the
// environment and is skipped when they are absent, so an unsigned build works today; the company
// and its certificates don't exist yet (docs/v2/05-prerequisites.md).
//
// Identity
//   KONTOR_APP_ID            overrides the placeholder app id "app.kontor.desktop"
//
// Windows signing, one of:
//   Azure Trusted Signing:   KONTOR_AZURE_ENDPOINT, KONTOR_AZURE_ACCOUNT, KONTOR_AZURE_PROFILE,
//                            KONTOR_AZURE_PUBLISHER (the certificate's subject name), with the
//                            service principal in AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET
//   A .pfx certificate:      WIN_CSC_LINK (path or base64) and WIN_CSC_KEY_PASSWORD
//
// macOS signing and notarization:
//   Developer ID certificate: CSC_LINK (path or base64 of the .p12) and CSC_KEY_PASSWORD
//   Notarization, one of:    APPLE_API_KEY (path to the .p8), APPLE_API_KEY_ID, APPLE_API_ISSUER
//                            or APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID
//
// Updates (electron-updater), one of; without either the app never looks for updates:
//   KONTOR_UPDATE_URL        a generic feed: an https folder holding latest.yml / latest-mac.yml
//   KONTOR_GITHUB_OWNER and KONTOR_GITHUB_REPO   GitHub releases (GH_TOKEN to publish)

const env = process.env;
const has = (...names) => names.every((name) => Boolean(env[name]));

const azure = has("KONTOR_AZURE_ENDPOINT", "KONTOR_AZURE_ACCOUNT", "KONTOR_AZURE_PROFILE", "KONTOR_AZURE_PUBLISHER")
  ? {
      endpoint: env.KONTOR_AZURE_ENDPOINT,
      codeSigningAccountName: env.KONTOR_AZURE_ACCOUNT,
      certificateProfileName: env.KONTOR_AZURE_PROFILE,
      publisherName: env.KONTOR_AZURE_PUBLISHER,
    }
  : undefined;
const macSigned = has("CSC_LINK") || has("CSC_NAME");
const notarize = macSigned && (has("APPLE_API_KEY", "APPLE_API_KEY_ID", "APPLE_API_ISSUER") || has("APPLE_ID", "APPLE_APP_SPECIFIC_PASSWORD", "APPLE_TEAM_ID"));

const publish = env.KONTOR_UPDATE_URL
  ? [{ provider: "generic", url: env.KONTOR_UPDATE_URL }]
  : has("KONTOR_GITHUB_OWNER", "KONTOR_GITHUB_REPO")
    ? [{ provider: "github", owner: env.KONTOR_GITHUB_OWNER, repo: env.KONTOR_GITHUB_REPO }]
    : null;

/** @type {import("electron-builder").Configuration} */
module.exports = {
  appId: env.KONTOR_APP_ID || "app.kontor.desktop",
  productName: "Kontor",
  copyright: "Copyright © Kontor",
  directories: { output: "release", buildResources: "build" },
  // The shell is one bundle (scripts/build-main.mjs) and its icons; it needs no node_modules.
  files: ["package.json", "dist/main/**", "assets/**"],
  // What the daemon runs on, staged by scripts/stage-daemon.mjs.
  extraResources: [{ from: "dist/kontor", to: "kontor", filter: ["**/*"] }],
  npmRebuild: false,
  icon: "assets/icon.png",
  // Without a feed, no app-update.yml is written and the app doesn't look for updates (src/updates.ts).
  publish,
  win: {
    target: ["nsis"],
    ...(azure ? { azureSignOptions: azure } : {}),
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    shortcutName: "Kontor",
    // The office lives in the user data folder; uninstalling leaves it.
    deleteAppDataOnUninstall: false,
    // Removes the daemon's wake task on uninstall (build/installer.nsh).
    include: "build/installer.nsh",
  },
  mac: {
    target: ["dmg", "zip"],
    category: "public.app-category.productivity",
    hardenedRuntime: true,
    entitlements: "build/entitlements.mac.plist",
    entitlementsInherit: "build/entitlements.mac.plist",
    // Unsigned unless a Developer ID certificate is given; never whatever happens to be in the keychain.
    ...(macSigned ? {} : { identity: null }),
    notarize,
  },
  dmg: { title: "Kontor" },
  linux: { target: ["AppImage"], category: "Office" },
};
