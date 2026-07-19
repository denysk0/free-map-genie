# Build targets

## Browser matrix

| Target | Command | WXT browser | Manifest | Background |
| --- | --- | --- | --- | --- |
| Orion | `npm run build:orion` | `safari` | MV3 | service worker |
| Firefox | `npm run build:firefox` | `firefox` | MV3 | background scripts |

Orion builds use WXT's Safari target because Orion runs the WebKit extension model on iPadOS.

## Version channels

- Stable: `x.y.z`
- Beta: `x.y.z-beta.N`
- Development: `x.y.z-dev.N`

## Release artifacts

- `free-map-genie-<version>-orion.zip`
- `free-map-genie-<version>-firefox.xpi`
- `free-map-genie-<version>-sources.zip`
- `release-assets/SHA256SUMS.txt`

`npm run release:check` builds both targets, creates the release archives, writes checksums, and verifies package contents.
