# Privacy

- The extension stores its own data in the browser's extension storage origin.
- Stored data includes profiles, found markers, tracked categories, presets,
  notes, bookmarks, and recovery backups.
- The extension uses only the `storage` permission.
- Exported files are written only when you choose an export action.
- Imported files are read only when you choose files in the data manager.

Network requests made by the extension code:

- requests to MapGenie API endpoints for game data and account import
- a request to GitHub's releases API when the popup checks the latest version

The code reviewed here does not define telemetry, analytics, or remote sync of
local extension data outside the explicit import and export features and the
user-triggered MapGenie account import flow.
