import { execFileSync } from "node:child_process";
import fs from "node:fs";

const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const version = pkg.version;
const prefix = `release-assets/${pkg.name}-${version}`;
const packages = [
  {
    label: "orion",
    archive: `${prefix}-orion.xpi`,
    background: "scripts",
    geckoId: true,
  },
  {
    label: "chrome",
    archive: `${prefix}-chrome.zip`,
    background: "service_worker",
    geckoId: false,
  },
  {
    label: "firefox",
    archive: `${prefix}-firefox.xpi`,
    background: "scripts",
    geckoId: true,
  },
];
const sourcesPath = `${prefix}-sources.zip`;

const listEntries = (archivePath) =>
  execFileSync("unzip", ["-Z1", archivePath], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);

const forbidden = [
  /(^|\/)PLAN\.md$/,
  /(^|\/)CHECKLIST\.md$/,
  /\.xpi$/,
  /\.tsbuildinfo$/,
  /(^|\/)\.env($|\.)/,
  /src\/common\/diag\.ts$/,
  /src\/services\/(offscreen|storage)\.service\.ts$/,
];

const sourceEntries = listEntries(sourcesPath);
const rejected = sourceEntries.filter((entry) =>
  forbidden.some((pattern) => pattern.test(entry))
);
if (rejected.length > 0) {
  throw new Error(`Forbidden source files:\n${rejected.join("\n")}`);
}

execFileSync("unzip", ["-t", sourcesPath], { stdio: "ignore" });

const domains = JSON.parse(
  fs.readFileSync("modules/mapgenie/domains.json", "utf8")
).domains;
const expectedPermissions = new Set(["storage", "tabs"]);
const expectedHosts = new Set(
  [...domains.map((domain) => `*://${domain}/*`), "*://www.mapgenie.io/*"].sort()
);

for (const extension of packages) {
  execFileSync("unzip", ["-t", extension.archive], { stdio: "ignore" });
  const manifest = JSON.parse(
    execFileSync("unzip", ["-p", extension.archive, "manifest.json"], {
      encoding: "utf8",
    })
  );
  const permissions = new Set(manifest.permissions ?? []);
  if (manifest.manifest_version !== 3) {
    throw new Error(`${extension.label}: manifest_version must be 3`);
  }
  if (
    extension.background === "service_worker" &&
    !manifest.background?.service_worker
  ) {
    throw new Error(`${extension.label}: missing background service worker`);
  }
  if (
    extension.background === "scripts" &&
    !Array.isArray(manifest.background?.scripts)
  ) {
    throw new Error(`${extension.label}: missing background scripts`);
  }
  if (permissions.size !== expectedPermissions.size) {
    throw new Error(`${extension.label}: unexpected permission count`);
  }
  for (const permission of expectedPermissions) {
    if (!permissions.has(permission)) {
      throw new Error(`${extension.label}: missing permission ${permission}`);
    }
  }
  const hosts = new Set(manifest.host_permissions ?? []);
  for (const host of expectedHosts) {
    if (!hosts.has(host)) {
      throw new Error(`${extension.label}: missing host permission ${host}`);
    }
  }
  if (hosts.size !== expectedHosts.size) {
    throw new Error(`${extension.label}: unexpected host permissions`);
  }
  if (extension.geckoId) {
    const geckoId = manifest.browser_specific_settings?.gecko?.id;
    if (geckoId !== "free-map-genie@denysk0.github.io") {
      throw new Error(`${extension.label}: unexpected Firefox add-on ID`);
    }
  } else if (manifest.browser_specific_settings?.gecko?.id) {
    throw new Error(`${extension.label}: unexpected Firefox add-on ID`);
  }
}

console.log(
  `Verified ${sourceEntries.length} source files and ${packages.length} release packages.`
);
