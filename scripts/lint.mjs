import fs from "node:fs";

const fail = (message) => {
  throw new Error(message);
};

if (fs.existsSync("yarn.lock")) fail("yarn.lock must not be present");
if (!fs.existsSync("package-lock.json")) fail("package-lock.json is required");
if (!fs.existsSync("NOTICE")) fail("NOTICE is required");
if (!fs.existsSync("docs/targets.md")) fail("docs/targets.md is required");
if (!fs.existsSync(".github/workflows/ci.yml")) fail("CI workflow is required");
if (!fs.existsSync(".github/workflows/release.yml")) {
  fail("Release workflow is required");
}

const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
if (pkg.packageManager !== "npm@10.8.2") {
  fail("package.json must pin npm@10.8.2");
}

console.log("Repository checks passed.");
