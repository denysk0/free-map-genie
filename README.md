<h1 align="center">Free Map Genie</h1>

<p align="center">
  <img src="https://img.shields.io/badge/browser-Firefox-FF7139?logo=firefox&logoColor=white" alt="Firefox">
  <img src="https://img.shields.io/badge/browser-Orion-8A2BE2" alt="Orion">
  <img src="https://img.shields.io/badge/engine-WebKit-0B7EC8?logo=webkit&logoColor=white" alt="WebKit">
  <img src="https://img.shields.io/badge/built%20with-WXT-67D74E?logo=vite&logoColor=white" alt="WXT">
</p>

Fork of Free Map Genie with a substantial rework of the extension internals.
Storage, messaging, data safety and startup behavior were reworked. Orion
(WebKit) support is one of the results, not the whole scope.

Fork of [NR2BJ/free-map-genie](https://github.com/NR2BJ/free-map-genie), itself
a fork of [V1P3R-FMG/free-map-genie](https://github.com/V1P3R-FMG/free-map-genie).
This fork lives at
[denysk0/free-map-genie](https://github.com/denysk0/free-map-genie).

The code currently targets Firefox and Orion. Firefox needs a signed package.
Orion can load a built package directly.

What is different in this fork:

- Storage lives in the extension origin, not in a MapGenie site origin iframe.
- One Dexie database named `fmg:database` is shared across all supported
  MapGenie domains.
- The Firefox extension ID is fixed to
  `free-map-genie@denysk0.github.io` so the storage origin stays stable.
- The extension uses only the `storage` permission.
- The code does not use `declarativeNetRequest`, `webRequest`, or offscreen
  documents.

Documentation:

- [Storage, profiles, import, export, and recovery](docs/storage-and-data.md)
- [Manual move from an existing NR2BJ install](docs/manual-migration.md)
- [Compatibility and known issues](docs/compatibility.md)
- [Build and release verification](docs/build-and-release.md)
- [Privacy](docs/privacy.md)

## Install

- Firefox requires a signed `.xpi`.
- Orion does not require signing. A built package can be loaded directly.

## Build

The current repo scripts are:

```sh
npm run build
npm run build:firefox
npm run zip
npm run zip:firefox
npm run verify:package
```

Notes:

- `build` and `zip` are the non-Firefox targets currently defined in
  `package.json`.
- `build:firefox` and `zip:firefox` build the Firefox package.
- There is no dedicated `build:orion` or `zip:orion` script today.
- A specific Node.js version is not declared in `package.json`. Verification is
  pending.

## Current limits

- Automatic migration from an existing NR2BJ install is not implemented.
- The popup `connected` label is only a page ping. It is not a full health
  report.
- The data manager `Storage check` reports storage self-test status and whether
  the browser reports persistent or best effort storage. It does not export a
  diagnostic report.
- Verified browser and OS version numbers are not documented in source. Version
  verification is pending.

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
