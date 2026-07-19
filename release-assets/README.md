# Release assets

`npm run release:build` writes the current release files into this directory:

- `free-map-genie-<version>-orion.zip`
- `free-map-genie-<version>-firefox.xpi`
- `free-map-genie-<version>-sources.zip`
- `SHA256SUMS.txt`

The Firefox package keeps the add-on ID `free-map-genie@denysk0.github.io`.

Orion release artifacts are built from WXT's Safari target and are intended for manual import into Orion on iPadOS.

Fork documentation, browser notes, and storage behavior are described in `../README.md` and `../docs/`.
