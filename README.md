<h1 align="center">Free Map Genie</h1>

<p align="center">
  <img src="https://img.shields.io/badge/browser-Firefox-FF7139?logo=firefox&logoColor=white" alt="Firefox">
  <img src="https://img.shields.io/badge/browser-Orion-8A2BE2" alt="Orion">
  <img src="https://img.shields.io/badge/engine-WebKit-0B7EC8?logo=webkit&logoColor=white" alt="WebKit">
  <img src="https://img.shields.io/badge/built%20with-WXT-67D74E?logo=vite&logoColor=white" alt="WXT">
</p>

Fork of Free Map Genie with a substantial rework of the extension internals.
Orion (WebKit) support on iPadOS is one of the results, not the whole scope.

Main areas of work:

- Storage. The dexie backend runs in the background script, so a single database
  is shared across all MapGenie domains instead of a per site database behind an
  iframe.
- Messaging. The page bridge is a narrow validated protocol with session binding
  and replay rejection. Privileged actions stay out of the page context.
- Data safety. Backups carry revision metadata, restore is verified, and
  destructive operations are scoped to a profile, game or map.
- Reliability. Deterministic startup and teardown, bounded reconnect, explicit
  database open and close handling, quota and transaction error reporting.
- Browser support. No `declarativeNetRequest`, `webRequest` or offscreen
  documents are required. Only the `storage` permission is used, which is what
  makes the WebKit build possible.

## Install

Firefox needs a signed package. Orion does not require signing, so the built
package can be loaded directly.

## Build

Needs Node 20.

```sh
npm install --legacy-peer-deps
npx wxt zip -b firefox
```

The package lands in `.output/fmg-<version>-firefox.zip`. Rename it to `.xpi`.

## Orion quirks

WebKit things that bit us, in case they come back:

- `injectScript` must use `{ keepInDom: true }`, or Orion cancels a `<script>`
  that is removed right after insertion.
- Runtime CSS fetches must not throw or hang (see `src/common/ui/css.ts`).
  `res.url` is empty for extension resources on WebKit.
- Pro flags are locked before the page scripts run, from an injected script
  (`earlylock-inject.ts`) that keeps its tag in the DOM.
- On a cold load the category selector can render before pro applies. A
  focus and visibility refresh after the map loads fixes it.

Fork of [NR2BJ/free-map-genie](https://github.com/NR2BJ/free-map-genie), itself
a fork of [V1P3R-FMG/free-map-genie](https://github.com/V1P3R-FMG/free-map-genie).

---

The rest of this file is the upstream README, kept for attribution.

# Free Map Genie - NR2BJ Fork

This is a maintained fork of Free Map Genie for the current MapGenie v3 site.

The fork is based on the FMG 3.0.0 beta codebase and includes compatibility fixes for the newer MapGenie page boot flow, Firefox add-on signing requirements, and Chrome/Firefox package builds.

## Status

- MapGenie v3 map pages boot correctly again.
- Pro UI restrictions are unlocked by the extension.
- Saved FMG checklist data is loaded from the local FMG IndexedDB database.
- Chrome and Firefox packages are built from the same source tree.
- Firefox uses a fork-specific add-on ID: `free-map-genie-nr2bj@nr2bj.github.io`.

Tested manually on:

- `https://mapgenie.io/cloudheim/maps/world`

## Downloads

Use the latest GitHub release assets:

- `fmg-3.0.0-chrome.zip` for Chrome / Chromium browsers.
- `fmg-3.0.0-firefox.xpi` for Firefox.

The Firefox XPI in the release is signed by Mozilla for the fork-specific add-on ID.

## Firefox Notes

The Firefox manifest declares:

```json
{
  "browser_specific_settings": {
    "gecko": {
      "id": "free-map-genie-nr2bj@nr2bj.github.io",
      "data_collection_permissions": {
        "required": ["none"]
      }
    }
  }
}
```

AMO may show warnings such as `Unsafe assignment to innerHTML` or `The Function constructor is eval` for bundled/minified dependency code. The current package passes validation with zero errors; those warnings are not signing blockers.

## Local Data

FMG save data is stored in the MapGenie page's IndexedDB database named `fmg:database`.

Temporary add-on reloads should not erase this data. Clearing site data, using a different Firefox profile/container, or deleting the browser profile can remove or hide it.

## Build

This project uses WXT.

```powershell
node .\node_modules\wxt\bin\wxt.mjs zip -b chrome
node .\node_modules\wxt\bin\wxt.mjs zip -b firefox
```

The build reads MapGenie domains during packaging.

## Credits

Original project: [V1P3R-FMG/free-map-genie](https://github.com/V1P3R-FMG/free-map-genie)

Chrome compatibility patch reference: [HicH987/free-map-genie](https://github.com/HicH987/free-map-genie)
