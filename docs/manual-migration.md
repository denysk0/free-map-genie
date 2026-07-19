# Manual move from an existing NR2BJ install

Automatic migration is not implemented in this fork.

The supported path today is manual file export from the old install, then manual
file import into this fork.

## What this fork can import

- Version 1 save files
- Version 2 save files
- Version 3 save files

Unsupported or invalid files are rejected during import.

## Export from the existing install

- Open the existing NR2BJ-based extension install.
- Use its export action if that install exposes one.
- Save the exported JSON file or files.

This repo does not contain the old install's UI, so browser-specific export
screens from that older install are not documented here.

## Import into this fork

- Open this fork's popup.
- Select `Open data manager`.
- Add one or more exported JSON files.
- Select the save entry you want to import.
- Select or clear individual game entries as needed.
- Run `Import`.

The import writes into the active profile in this fork.

## What happens during import

- The backend requires an active profile. If none exists, it creates one.
- The backend creates a backup for the affected game IDs before importing.
- Imported game data replaces stored data for those same games in the active
  profile.
- A failed file parse or validation does not import that file.

## Recovery

- Use `Restore latest` in the data manager if you need to undo the last import
  into the active profile.
- Restore validates the backup before writing it back.

## Orion notes

- Orion does not need a signed package for this fork.
- Import is still manual. There is no automatic move from another extension
  install into Orion storage.
