# Storage and data

## Storage origin

- The Firefox extension ID is fixed to `free-map-genie@denysk0.github.io`.
- Extension storage lives in the extension origin, so all supported MapGenie
  domains share one database.
- The database name is `fmg:database`.
- If the extension ID changes, the storage origin changes too. Existing data in
  the old origin is not visible to the new install.

## Reload and reinstall

- Temporary reloads that keep the same extension ID continue to use the same
  storage origin.
- Full uninstall and reinstall handling is browser-managed. This repo does not
  contain verified browser-specific retention results yet.

## Profiles

- Data is stored per profile and per game.
- If there is no active profile, the backend creates a guest profile when it
  needs one.
- Guest profiles use negative IDs.
- Account-linked profiles use the stable MapGenie user ID.
- Deleting a guest profile removes that profile's stored data and creates a
  backup first.
- Logging out does not delete local profiles or their data.

## Game and map scope

- Found markers, tracked categories, presets, preset ordering, and notes are
  keyed by profile and game.
- Notes also keep their `map_id`.
- `Clear current map` removes only the current map's location markers for the
  active profile and current game.
- `Clear current game` removes all stored data for the active profile and
  current game.
- `Clear profile` and `Clear all` are not available in the current UI.

## Import and export

- `Export all games` writes one JSON file for the active profile.
- `Export current game` writes one JSON file containing only the current game.
- Export filenames use the format
  `fmg_user_<userId>_v3_<timestamp>.json`.
- The current export format is version 3.
- The importer accepts version 1, version 2, and version 3 save files.
- Import replaces stored data for each imported game in the active profile.
- Import works from the data manager, not from the popup.

## Backups and recovery

- The extension creates a backup before file import.
- The extension creates a backup before account import.
- The extension creates a backup before `Clear current map`.
- The extension creates a backup before `Clear current game`.
- The extension creates a backup before guest profile deletion.
- `Restore latest backup` creates another backup before restoring.
- Backup validation checks the stored format version, schema version, record
  count, and checksum before restore.

## Diagnostics

- The data manager has a `Storage check` action.
- `Storage check` runs a write and read self-test against the backup table.
- The result shown in the UI is either `Storage healthy, persistent`,
  `Storage healthy, best effort`, or `Storage check failed`.
- The popup reports per component health covering the page bridge, background
  port, database, active profile, client key, interceptor, last read, last
  write, and persistence.
- The data manager can export a diagnostic report. The report is sanitized and
  does not contain credentials, tokens, personal identifiers, or imported data.
