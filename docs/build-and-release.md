# Build and release verification

## Build scripts

The current `package.json` scripts are:

```sh
npm run build
npm run build:firefox
npm run zip
npm run zip:firefox
npm run verify:package
```

There is no dedicated Orion build script today.

## Domain list input

- Supported MapGenie domains are read from `modules/mapgenie/domains.json`.
- The checked-in file is validated when loaded.
- The update script fetches the MapGenie games list, extracts hostnames,
  removes duplicates, sorts them, and writes the result back to
  `modules/mapgenie/domains.json`.
- Updating the domain list is an explicit script step, not an automatic build
  side effect.

## Package verification

`npm run verify:package` currently checks:

- the packaged extension archive can be read by `unzip -t`
- the packaged source archive can be read by `unzip -t`
- forbidden files such as `PLAN.md`, `.env` files, `.xpi`, and `.tsbuildinfo`
  are not present in the source archive
- every generated MapGenie domain has a matching host permission
- host permissions do not contain duplicates
- the packaged manifest name is `free-map-genie-orion`

## Release notes

- Firefox signing is still required for Firefox distribution.
- Source-backed browser version verification is still pending.
- This repo contains `release-assets/SHA256SUMS.txt`, but the release checksum
  publication flow is not documented by code in the files reviewed here.
