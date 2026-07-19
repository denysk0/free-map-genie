import path from "node:path";
import fs from "node:fs";

import { addViteConfig, defineWxtModule } from "wxt/modules";

import setupServer from "./server";
import define from "./defines";

const loadDomains = () => {
  const value = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "domains.json"), "utf8")
  ) as unknown;
  if (
    typeof value !== "object" ||
    value === null ||
    (value as { version?: unknown }).version !== 1 ||
    !Array.isArray((value as { domains?: unknown }).domains)
  ) {
    throw new Error("Invalid MapGenie domain cache");
  }
  const domains = (value as { domains: unknown[] }).domains;
  if (
    domains.length === 0 ||
    !domains.every((domain) => {
      if (typeof domain !== "string" || domain.length > 253) return false;
      try {
        const url = new URL(`https://${domain}`);
        return url.hostname === domain && url.pathname === "/";
      } catch {
        return false;
      }
    })
  ) {
    throw new Error("Invalid MapGenie domain cache");
  }
  return Array.from(new Set(domains as string[])).sort();
};

const replaceAllUrls = (arr: string[] | null | undefined, domains: string[]) => {
  if (!arr) return;
  const idx = arr.findIndex((url) => url === "<mapgenie_domains>") ?? -1;
  if (idx === -1) return;
  const generated = domains.map((domain) => `*://${domain}/*`);
  arr.splice(
    0,
    arr.length,
    ...new Set([
      ...arr.slice(0, idx),
      ...arr.slice(idx + 1),
      ...generated,
    ])
  );
};

export default defineWxtModule({
  setup(wxt) {
    const domains = loadDomains();

    addViteConfig(wxt, () => ({ define }));
    addViteConfig(wxt, () => ({
      define: {
        "import.meta.env.MAPGENIE_DOMAINS": JSON.stringify(domains),
      },
    }));

    wxt.hook("entrypoints:resolved", (_wxt, entrypoints) => {
      for (const ep of entrypoints) {
        if ("matches" in ep.options) {
          replaceAllUrls(ep.options.matches, domains);
        }
      }
    });

    wxt.hook("build:manifestGenerated", (_wxt, manifest) => {
      replaceAllUrls(manifest.host_permissions, domains);
      if (!manifest.web_accessible_resources) return;
      for (const resource of manifest.web_accessible_resources) {
        if (typeof resource === "string") continue;
        replaceAllUrls(resource.matches, domains);
      }
    });

    const mapgenieDevPort = process.env.MAPGENIE_DEV_PORT ?? 3001;
    const mapgenieDevHost = process.env.MAPGENIE_DEV_HOST ?? "localhost";
    const mapgenieDevOrigin = `http://${mapgenieDevHost}:${mapgenieDevPort}`;
    const mapgenieApiUrl = mapgenieDevOrigin + "/api/v1";

    addViteConfig(wxt, (env) => ({
      define: {
        "import.meta.env.MAPGENIE_API_URL":
          env.mode === "development"
            ? JSON.stringify(mapgenieApiUrl)
            : JSON.stringify("https://www.mapgenie.io/api/v1"),
      },
    }));

    wxt.hook("server:created", (wxt) => {
      setupServer(wxt, Number(mapgenieDevPort), mapgenieDevHost);
    });

    wxt.hook("prepare:types", (_wxt, types) => {
      types.push({
        path: "mapgenie.d.ts",
        text: fs.readFileSync(
          path.resolve(__dirname, "mapgenie.d.ts"),
          "utf8"
        ),
        tsReference: true,
      });
    });
  },
});
