import { createSlice } from "@reduxjs/toolkit";
import { SaveHelper } from "@/common/storage/saves";
import { createAppAsyncThunk } from "../../typed";
import { toastr } from "react-redux-toastr";

import type { PageType } from "@/common/mapgenie";
import type { PreparedExport } from "./ExportAction";

const saveHelper = new SaveHelper();

const actionError = (error: unknown, fallback: string) => {
  if (!(error instanceof Error)) return fallback;
  const marker = "StorageOperationError: ";
  const offset = error.message.lastIndexOf(marker);
  return offset === -1 ? fallback : error.message.slice(offset + marker.length);
};

export interface DataState {
  busy: boolean;
  mapgenieLoggedIn: boolean;
  hasActiveProfile: boolean;
  backupCount: number;
  pageType: PageType;
}

const initialState: DataState = {
  busy: false,
  mapgenieLoggedIn: false,
  hasActiveProfile: false,
  backupCount: 0,
  pageType: "unknown",
};

export interface DataStatus {
  mapgenieLoggedIn: boolean;
  hasActiveProfile: boolean;
  backupCount: number;
}

export const fetchDataStatusAsync = createAppAsyncThunk<DataStatus, void>(
  "data/fetchDataStatus",
  async (_, { extra: { services } }) => {
    let mapgenieLoggedIn = false;
    let hasActiveProfile = false;
    let backupCount = 0;

    try {
      mapgenieLoggedIn = await services.backend.isLoggedIn();
    } catch (e) {
      logger.debug("Failed to fetch MapGenie logged in status.", e);
    }

    try {
      hasActiveProfile = (await services.backend.getActiveProfile()) !== null;
      if (hasActiveProfile) {
        backupCount = (await services.backend.getActiveBackups()).length;
      }
    } catch (e) {
      toastr.error("Error", "Failed to fetch FMG profile status");
      logger.error("Failed to fetch FMG profile status", e);
    }

    return { mapgenieLoggedIn, hasActiveProfile, backupCount };
  }
);

export const fetchPageTypeAsync = createAppAsyncThunk<PageType, void>(
  "data/fetchPageType",
  async (_, { extra: { services } }) => {
    try {
      return services.page.getPageType();
    } catch (e) {
      toastr.error("Error", "Failed to fetch page type");
      logger.error("Failed to fetch page type", e);
      return "unknown";
    }
  }
);

export const openDataManagerAsync = createAppAsyncThunk<void, void>(
  "data/openDataManager",
  async (_, { extra: { services } }) => {
    try {
      await services.background.openDataManager();
    } catch (e) {
      toastr.error("Error", "Failed to open data manager");
      logger.error("Failed to open data manager", e);
    }
  }
);

export const importFromMapgenieAccountAsync = createAppAsyncThunk<void, void>(
  "data/importFromMapgenieAccount",
  async (_, { extra: { services } }) => {
    try {
      const { gameId } = await services.page.getDataScope();
      await services.backend.importActiveGameFromMapgenieAccount(gameId);
      await services.background.reloadActiveTab();
      toastr.success("Success", "Imported data from Mapgenie account");
    } catch (e) {
      toastr.error(
        "Error",
        actionError(e, "Failed to import from Mapgenie account")
      );
      logger.error("Failed to import from Mapgenie account", e);
    }
  }
);

export const clearMapDataAsync = createAppAsyncThunk<void, void>(
  "data/clearMapData",
  async (_, { extra: { services } }) => {
    try {
      const { gameId, locationIds } = await services.page.getDataScope();
      await services.backend.deleteActiveMapLocations(gameId, locationIds);
      await services.background.reloadActiveTab();
      toastr.success("Success", "Map data cleared");
    } catch (e) {
      toastr.error("Error", actionError(e, "Failed to clear map data"));
      logger.error("Failed to clear map data", e);
    }
  }
);

export const clearGameDataAsync = createAppAsyncThunk<void, void>(
  "data/clearGameData",
  async (_, { extra: { services } }) => {
    try {
      const { gameId } = await services.page.getDataScope();
      await services.backend.removeActiveGame(gameId);
      await services.background.reloadActiveTab();
      toastr.success("Success", "Game data cleared");
    } catch (e) {
      toastr.error("Error", actionError(e, "Failed to clear game data"));
      logger.error("Failed to clear game data", e);
    }
  }
);

export const restoreLatestBackupAsync = createAppAsyncThunk<void, void>(
  "data/restoreLatestBackup",
  async (_, { extra: { services } }) => {
    try {
      const backups = await services.backend.getActiveBackups();
      const backup = backups[0];
      if (!backup) throw new Error("No backup available");
      await services.backend.restoreActiveBackup(backup.id);
      await services.background.reloadActiveTab();
      toastr.success("Success", "Latest backup restored");
    } catch (e) {
      toastr.error(
        "Error",
        actionError(e, "Failed to restore latest backup")
      );
      logger.error("Failed to restore latest backup", e);
      throw e;
    }
  }
);

export const exportUserDataAsync = createAppAsyncThunk<PreparedExport, void>(
  "data/exportUserData",
  async (_, { extra: { services } }) => {
    const { userId, games } = await services.backend.exportActiveUser();
    const file = saveHelper.write(userId, games);
    return { filename: file.filename, content: file.content };
  }
);

export const exportGameDataAsync = createAppAsyncThunk<PreparedExport, void>(
  "data/exportGameData",
  async (_, { extra: { services } }) => {
    const { gameId } = await services.page.getDataScope();
    const { userId, games } = await services.backend.exportActiveUser(gameId);
    const file = saveHelper.write(userId, games);
    return { filename: file.filename, content: file.content };
  }
);

export const infoSlice = createSlice({
  name: "data",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchDataStatusAsync.fulfilled, (state, action) => {
        state.mapgenieLoggedIn = action.payload.mapgenieLoggedIn;
        state.hasActiveProfile = action.payload.hasActiveProfile;
        state.backupCount = action.payload.backupCount;
      })
      .addCase(fetchPageTypeAsync.fulfilled, (state, action) => {
        state.pageType = action.payload;
      })
      .addCase(importFromMapgenieAccountAsync.pending, (state) => {
        state.busy = true;
      })
      .addCase(importFromMapgenieAccountAsync.fulfilled, (state) => {
        state.busy = false;
      })
      .addCase(importFromMapgenieAccountAsync.rejected, (state) => {
        state.busy = false;
      })
      .addCase(clearMapDataAsync.pending, (state) => {
        state.busy = true;
      })
      .addCase(clearMapDataAsync.fulfilled, (state) => {
        state.busy = false;
      })
      .addCase(clearMapDataAsync.rejected, (state) => {
        state.busy = false;
      })
      .addCase(clearGameDataAsync.pending, (state) => {
        state.busy = true;
      })
      .addCase(clearGameDataAsync.fulfilled, (state) => {
        state.busy = false;
      })
      .addCase(clearGameDataAsync.rejected, (state) => {
        state.busy = false;
      })
      .addCase(restoreLatestBackupAsync.pending, (state) => {
        state.busy = true;
      })
      .addCase(restoreLatestBackupAsync.fulfilled, (state) => {
        state.busy = false;
      })
      .addCase(restoreLatestBackupAsync.rejected, (state) => {
        state.busy = false;
      });
  },
  selectors: {
    isBusy: (state) => state.busy,
    isMapgenieLoggedIn: (state) => state.mapgenieLoggedIn,
    hasActiveProfile: (state) => state.hasActiveProfile,
    getBackupCount: (state) => state.backupCount,
    getPageType: (state) => state.pageType,
  },
});

export const {} = infoSlice.actions;

export const {
  isBusy,
  isMapgenieLoggedIn,
  hasActiveProfile,
  getBackupCount,
  getPageType,
} = infoSlice.selectors;

export default infoSlice.reducer;
