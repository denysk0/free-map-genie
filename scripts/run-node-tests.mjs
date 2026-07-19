import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "esbuild";

const roots = process.argv.slice(2);

if (roots.length === 0) {
  throw new Error("Expected one or more test directories");
}

const walk = (dir) => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(fullPath);
    return fullPath.endsWith(".test.ts") ? [fullPath] : [];
  });
};

const entryPoints = roots.flatMap(walk).sort();
if (entryPoints.length === 0) {
  throw new Error("No test files found");
}

const outdir = fs.mkdtempSync(path.join(os.tmpdir(), "fmg-tests-"));
fs.cpSync("src", path.join(outdir, "src"), { recursive: true });

for (const entryPoint of entryPoints) {
  const relative = path.relative(process.cwd(), entryPoint);
  const outfile = path.join(
    outdir,
    relative.replace(/\.ts$/, ".mjs")
  );
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  await build({
    entryPoints: [entryPoint],
    bundle: true,
    format: "esm",
    outfile,
    platform: "node",
    sourcemap: "inline",
    target: "node20",
    tsconfig: "tsconfig.app.json",
  });
}

const builtTests = entryPoints.map((entryPoint) =>
  path.join(outdir, path.relative(process.cwd(), entryPoint).replace(/\.ts$/, ".mjs"))
);

execFileSync(process.execPath, ["--test", ...builtTests], {
  stdio: "inherit",
});
