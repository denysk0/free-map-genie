# Compatibility and known issues

## Target browsers

- Firefox
- Orion

The current code is written around those targets.

## Browser capabilities the code does not require

- `declarativeNetRequest`
- `webRequest`
- offscreen documents

The manifest uses only the `storage` permission.

## Browser-specific behavior in the current code

- Firefox uses the fixed extension ID
  `free-map-genie@denysk0.github.io`.
- Orion can load a built package directly. Firefox requires a signed `.xpi`.
- When opening the data manager, the extension first tries a popup-style window.
  If that fails, it falls back to opening a normal browser tab.
- Export first tries the Share API when the browser supports sharing files. If
  sharing is not available or fails, it falls back to a blob URL download.

## Known limits

- Automatic migration from an older NR2BJ install is not implemented.
- Manual import is the only validated move path in this fork.
- The popup `connected` label is only a page ping, not a full component health
  view.
- The data manager storage diagnostic is limited to a storage self-test and the
  browser's persistence status.
- There is no exported diagnostic report file in the current UI.
- There is no documented browser or OS version matrix in source yet.

## WebKit implementation notes

Constraints the code works around. They are easy to reintroduce by accident, so
keep them in mind when changing injection or styling.

- `injectScript` must be called with `{ keepInDom: true }`. WebKit cancels a
  `<script>` element that is removed right after insertion, so the injected
  code never runs.
- Runtime CSS fetches must not throw or hang. On WebKit `res.url` is empty for
  extension resources, so URL resolution has to fall back to the requested URL.
  See `src/common/ui/css.ts`.
- Pro flags are locked before the page scripts run, from an injected script
  (`src/contexts/earlylock-inject.ts`) whose tag stays in the DOM.
- On a cold load the category selector can render before the pro state applies.
  The map page triggers a refresh after load to resync the page UI.

## Verified versions

Verified browser and OS version numbers are pending. This repo does not contain
source-backed test records for specific Firefox, Orion, iPadOS, macOS, or iOS
version numbers.
