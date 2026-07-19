# Compatibility

| Target | Manifest | Background | Notes |
| --- | --- | --- | --- |
| Orion | MV3 | service worker | Built from WXT's Safari target for Orion on iPadOS |
| Firefox | MV3 | background scripts | Uses add-on ID `free-map-genie@denysk0.github.io` |

# Known issues

- Orion packaging can be built in CI, but browser automation and physical-device smoke testing remain manual.
- Firefox release packages still need the normal signing and distribution path used by the maintainer.

# Upgrade notes

- The Firefox add-on ID stays fixed at `free-map-genie@denysk0.github.io`.
- Manual import remains the migration path for Orion installs.
