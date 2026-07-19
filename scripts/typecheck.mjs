import { execFileSync } from "node:child_process";

const run = (args) => {
  execFileSync(process.execPath, args, { stdio: "inherit" });
};

run(["node_modules/wxt/bin/wxt.mjs", "prepare"]);
run(["node_modules/typescript/bin/tsc", "-p", "tsconfig.app.json"]);
run(["node_modules/typescript/bin/tsc", "-p", "tsconfig.node.json"]);
