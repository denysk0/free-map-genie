<h1 align="center">Free Map Genie</h1>

<p align="center">
  <img src="https://img.shields.io/badge/browser-Firefox-FF7139?logo=firefox&logoColor=white" alt="Firefox">
  <img src="https://img.shields.io/badge/browser-Orion-8A2BE2" alt="Orion">
  <img src="https://img.shields.io/badge/engine-WebKit-0B7EC8?logo=webkit&logoColor=white" alt="WebKit">
  <img src="https://img.shields.io/badge/built%20with-WXT-67D74E?logo=vite&logoColor=white" alt="WXT">
</p>

Fork of Free Map Genie. The reason this fork exists is the Orion browser on
iPadOS: the upstream extension relies on `declarativeNetRequest`, `webRequest`
and offscreen documents, none of which Orion has. Making it work there meant
reworking storage, messaging and startup, so those changed too.

Fork of [NR2BJ/free-map-genie](https://github.com/NR2BJ/free-map-genie), itself
a fork of [V1P3R-FMG/free-map-genie](https://github.com/V1P3R-FMG/free-map-genie).
This fork lives at
[denysk0/free-map-genie](https://github.com/denysk0/free-map-genie).

What is different:

- Storage lives in the extension origin, not in a MapGenie site origin iframe,
  so one database is shared across all supported MapGenie domains.
- The extension uses only the `storage` and `tabs` permissions.
- No `declarativeNetRequest`, `webRequest` or offscreen documents.

## Install

Releases contain a package for each browser.

**Orion (iPadOS)**: load `-orion.xpi` directly. Orion does not require signing.

**Chrome**: unpack `-chrome.zip` and load it at `chrome://extensions` with
developer mode enabled.

**Firefox**: the `-firefox.xpi` is not signed, and release Firefox refuses
unsigned add-ons. Either load it temporarily at
`about:debugging#/runtime/this-firefox`, which lasts until the browser is
restarted, or sign your own build through
[addons.mozilla.org](https://addons.mozilla.org/developers/) and install that.

## Build

Needs Node 20.

```sh
npm install
npm run release:build
```

Packages, a source archive and checksums land in `release-assets/`.
Use `npm run ci` for lint, typecheck, tests and builds.

## Documentation

- [Storage, profiles, import, export, and recovery](docs/storage-and-data.md)
- [Manual move from an existing NR2BJ install](docs/manual-migration.md)
- [Compatibility and known issues](docs/compatibility.md)
- [Build and release verification](docs/build-and-release.md)
- [Privacy](docs/privacy.md)

## Current limits

- Automatic migration from an existing NR2BJ install is not implemented.
  Manual export and import is the supported path.
- Tested browser and OS versions are not recorded yet.
- On Chrome the extension ID is not pinned, so a reinstall can change the
  storage origin. Firefox and Orion use a fixed ID.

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
