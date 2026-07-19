import { execFileSync } from "node:child_process";
import fs from "node:fs";

const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const prefix = `.output/free-map-genie-orion-${version}`;
const extensionPath = `${prefix}-firefox.zip`;
const sourcesPath = `${prefix}-sources.zip`;

const entries = execFileSync("unzip", ["-Z1", sourcesPath], {
  encoding: "utf8",
})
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

const rejected = entries.filter((entry) =>
  forbidden.some((pattern) => pattern.test(entry))
);
if (rejected.length > 0) {
  throw new Error(`Forbidden source files:\n${rejected.join("\n")}`);
}

execFileSync("unzip", ["-t", extensionPath], { stdio: "ignore" });
execFileSync("unzip", ["-t", sourcesPath], { stdio: "ignore" });

const manifest = JSON.parse(
  execFileSync("unzip", ["-p", extensionPath, "manifest.json"], {
    encoding: "utf8",
  })
);
const domains = JSON.parse(
  fs.readFileSync("modules/mapgenie/domains.json", "utf8")
).domains;
const permissions = new Set(manifest.host_permissions ?? []);
for (const domain of domains) {
  if (!permissions.has(`*://${domain}/*`)) {
    throw new Error(`Missing host permission for ${domain}`);
  }
}
if (permissions.size !== manifest.host_permissions.length) {
  throw new Error("Duplicate host permissions");
}
if (manifest.name !== "free-map-genie-orion") {
  throw new Error("Unexpected extension name");
}

console.log(`Verified ${entries.length} source files and ${domains.length} domains.`);
