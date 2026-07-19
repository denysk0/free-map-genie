import { defineConfig } from "wxt";
import "dotenv/config";

import { author, version, homepage } from "./package.json";

const localPlan = ["PL", "AN.md"].join("");

export default defineConfig({
  browser: "safari",
  targetBrowsers: ["safari", "firefox", "chrome"],
  zip: {
    excludeSources: [localPlan, "**/*.xpi", "**/*.tsbuildinfo"],
  },
  manifestVersion: 3,
  srcDir: "src",
  entrypointsDir: "contexts",
  modules: ["@wxt-dev/module-react"],
  imports: {
    imports: [
      { name: "logger", from: "@/common/logger" },
      { name: "default", as: "clsx", from: "clsx" },
      { name: "default", as: "React", from: "react" },
      { name: "default", as: "$", from: "jquery" },
    ],
  },
  vite: ({ mode }) => ({
    css: {
      modules: {
        localsConvention: "camelCase",
      },
    },
    esbuild: {
      target: "es2020",
    },
    build: {
      minify: mode === "production" ? "terser" : false,
    },
    define:
      mode === "production"
        ? {}
        : {
            "import.meta.env.MG_EMAIL": JSON.stringify(process.env.MG_EMAIL),
            "import.meta.env.MG_PASSWORD": JSON.stringify(
              process.env.MG_PASSWORD
            ),
          },
  }),
  define: {
    "import.meta.env.PKG_VERSION": JSON.stringify(version),
    "import.meta.env.PKG_HOMEPAGE": JSON.stringify(homepage),
    "import.meta.env.PKG_AUTHOR": JSON.stringify(author),
    "import.meta.env.SERVICE_TIMEOUT": JSON.stringify(
      process.env.FMG_SERVICE_TIMEOUT ?? 60000
    ),
  },
  fantasticon: {
    name: "fmg-icons",
    fontTypes: ["ttf", "woff", "woff2"],
    assetTypes: ["ts", "css"],
    pathOptions: {
      ts: "src/common/icons.ts",
    },
    prefix: "fmg-icon",
    normalize: true,
    inputDir: "icons",
  },
  manifest: ({ browser }) => ({
    host_permissions: [
      "<mapgenie_domains>",
      "*://www.mapgenie.io/*",
    ],
    web_accessible_resources: [
      {
        matches: ["<mapgenie_domains>"],
        resources: [
          "page.js",
          "earlylock-inject.js",
          "popup.html",
          "logo.svg",
          "content-scripts/*.css",
          "assets/*",
        ],
      },
    ],
    permissions: ["storage", "tabs"],
    browser_specific_settings:
      browser === "firefox"
        ? {
            gecko: {
              id: "free-map-genie@denysk0.github.io",
              data_collection_permissions: {
                required: ["none"],
              },
            },
          }
        : undefined,
  }),
});
