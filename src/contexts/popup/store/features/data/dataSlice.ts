import { createSlice } from "@reduxjs/toolkit";
import { createAsyncFailure, type AsyncFailure } from "@/common/errors/async";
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

const readDataStatus = async (
  services: {
    backend: any;
  }
) => {
  let mapgenieLoggedIn = false;
  let hasActiveProfile = false;
  let backupCount = 0;

  mapgenieLoggedIn = await services.backend.isLoggedIn();
  hasActiveProfile = (await services.backend.getActiveProfile()) !== null;
  if (hasActiveProfile) {
    backupCount = (await services.backend.getActiveBackups()).length;
  }

  return { mapgenieLoggedIn, hasActiveProfile, backupCount };
};

export const fetchDataStatusAsync = createAppAsyncThunk<
  DataStatus,
  void,
  { rejectValue: AsyncFailure }
>(
  "data/fetchDataStatus",
  async (_, { extra: { services }, rejectWithValue }) => {
    try {
      return await readDataStatus(services);
    } catch (e) {
      toastr.error("Error", "Failed to fetch FMG profile status");
      logger.error("Failed to fetch FMG profile status", e);
      return rejectWithValue(
        createAsyncFailure(e, "Failed to fetch FMG profile status")
      );
    }
  }
);

export const fetchPageTypeAsync = createAppAsyncThunk<
  PageType,
  void,
  { rejectValue: AsyncFailure }
>(
  "data/fetchPageType",
  async (_, { extra: { services }, rejectWithValue }) => {
    try {
      return await services.page.getPageType();
    } catch (e) {
      toastr.error("Error", "Failed to fetch page type");
      logger.error("Failed to fetch page type", e);
      return rejectWithValue(createAsyncFailure(e, "Failed to fetch page type"));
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

export const describeAccountImportAsync = createAppAsyncThunk<string, void>(
  "data/describeAccountImport",
  async (_, { extra: { services } }) => {
    const { gameId } = await services.page.getDataScope();
    const preview = await services.backend.previewActiveGame(gameId);
    return [
      "Import data from your Mapgenie account?",
      `Profile: ${preview.profile.name} (${preview.profile.id})`,
      `Game: ${preview.gameId}`,
      `Existing records to overwrite: ${preview.recordCount}`,
    ].join("\n");
  }
);

export const describeClearMapAsync = createAppAsyncThunk<string, void>(
  "data/describeClearMap",
  async (_, { extra: { services } }) => {
    const { gameId, mapId, locationIds } = await services.page.getDataScope();
    const preview = await services.backend.previewActiveMap(
      gameId,
      mapId,
      locationIds
    );
    return [
      "Clear all locations for the current map?",
      `Profile: ${preview.profile.name} (${preview.profile.id})`,
      `Game: ${preview.gameId}`,
      `Map: ${preview.mapId ?? "unknown"}`,
      `Location records to remove: ${preview.recordCount}`,
    ].join("\n");
  }
);

export const describeClearGameAsync = createAppAsyncThunk<string, void>(
  "data/describeClearGame",
  async (_, { extra: { services } }) => {
    const { gameId } = await services.page.getDataScope();
    const preview = await services.backend.previewActiveGame(gameId);
    return [
      "Clear all data for the current game?",
      `Profile: ${preview.profile.name} (${preview.profile.id})`,
      `Game: ${preview.gameId}`,
      `Records to remove: ${preview.recordCount}`,
    ].join("\n");
  }
);

export const describeLatestBackupRestoreAsync = createAppAsyncThunk<string, void>(
  "data/describeLatestBackupRestore",
  async (_, { extra: { services } }) => {
    const preview = await services.backend.previewLatestBackupRestore();
    return [
      "Restore the latest automatic backup?",
      `Profile: ${preview.profile.name} (${preview.profile.id})`,
      `Games: ${preview.gameIds.join(", ") || "none"}`,
      `Records to restore: ${preview.recordCount}`,
      "Current data for those games will be backed up first.",
    ].join("\n");
  }
);

export const importFromMapgenieAccountAsync = createAppAsyncThunk<
  DataStatus,
  void,
  { rejectValue: AsyncFailure }
>(
  "data/importFromMapgenieAccount",
  async (_, { extra: { services }, rejectWithValue }) => {
    try {
      const { gameId } = await services.page.getDataScope();
      await services.backend.importActiveGameFromMapgenieAccount(gameId);
      await services.background.reloadActiveTab();
      toastr.success("Success", "Imported data from Mapgenie account");
      return await readDataStatus(services);
    } catch (e) {
      toastr.error(
        "Error",
        actionError(e, "Failed to import from Mapgenie account")
      );
      logger.error("Failed to import from Mapgenie account", e);
      return rejectWithValue(
        createAsyncFailure(e, "Failed to import from Mapgenie account")
      );
    }
  }
);

export const clearMapDataAsync = createAppAsyncThunk<
  DataStatus,
  void,
  { rejectValue: AsyncFailure }
>(
  "data/clearMapData",
  async (_, { extra: { services }, rejectWithValue }) => {
    try {
      const { gameId, locationIds } = await services.page.getDataScope();
      await services.backend.deleteActiveMapLocations(gameId, locationIds);
      await services.background.reloadActiveTab();
      toastr.success("Success", "Map data cleared");
      return await readDataStatus(services);
    } catch (e) {
      toastr.error("Error", actionError(e, "Failed to clear map data"));
      logger.error("Failed to clear map data", e);
      return rejectWithValue(createAsyncFailure(e, "Failed to clear map data"));
    }
  }
);

export const clearGameDataAsync = createAppAsyncThunk<
  DataStatus,
  void,
  { rejectValue: AsyncFailure }
>(
  "data/clearGameData",
  async (_, { extra: { services }, rejectWithValue }) => {
    try {
      const { gameId } = await services.page.getDataScope();
      await services.backend.removeActiveGame(gameId);
      await services.background.reloadActiveTab();
      toastr.success("Success", "Game data cleared");
      return await readDataStatus(services);
    } catch (e) {
      toastr.error("Error", actionError(e, "Failed to clear game data"));
      logger.error("Failed to clear game data", e);
      return rejectWithValue(createAsyncFailure(e, "Failed to clear game data"));
    }
  }
);

export const restoreLatestBackupAsync = createAppAsyncThunk<
  DataStatus,
  void,
  { rejectValue: AsyncFailure }
>(
  "data/restoreLatestBackup",
  async (_, { extra: { services }, rejectWithValue }) => {
    try {
      const backups = await services.backend.getActiveBackups();
      const backup = backups[0];
      if (!backup) throw new Error("No backup available");
      await services.backend.restoreActiveBackup(backup.id);
      await services.background.reloadActiveTab();
      toastr.success("Success", "Latest backup restored");
      return await readDataStatus(services);
    } catch (e) {
      toastr.error(
        "Error",
        actionError(e, "Failed to restore latest backup")
      );
      logger.error("Failed to restore latest backup", e);
      return rejectWithValue(
        createAsyncFailure(e, "Failed to restore latest backup")
      );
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
      .addCase(fetchDataStatusAsync.rejected, (state) => {
        state.mapgenieLoggedIn = false;
        state.hasActiveProfile = false;
        state.backupCount = 0;
      })
      .addCase(fetchPageTypeAsync.fulfilled, (state, action) => {
        state.pageType = action.payload;
      })
      .addCase(fetchPageTypeAsync.rejected, (state) => {
        state.pageType = "unknown";
      })
      .addCase(importFromMapgenieAccountAsync.pending, (state) => {
        state.busy = true;
      })
      .addCase(importFromMapgenieAccountAsync.fulfilled, (state, action) => {
        state.busy = false;
        state.mapgenieLoggedIn = action.payload.mapgenieLoggedIn;
        state.hasActiveProfile = action.payload.hasActiveProfile;
        state.backupCount = action.payload.backupCount;
      })
      .addCase(importFromMapgenieAccountAsync.rejected, (state) => {
        state.busy = false;
      })
      .addCase(clearMapDataAsync.pending, (state) => {
        state.busy = true;
      })
      .addCase(clearMapDataAsync.fulfilled, (state, action) => {
        state.busy = false;
        state.mapgenieLoggedIn = action.payload.mapgenieLoggedIn;
        state.hasActiveProfile = action.payload.hasActiveProfile;
        state.backupCount = action.payload.backupCount;
      })
      .addCase(clearMapDataAsync.rejected, (state) => {
        state.busy = false;
      })
      .addCase(clearGameDataAsync.pending, (state) => {
        state.busy = true;
      })
      .addCase(clearGameDataAsync.fulfilled, (state, action) => {
        state.busy = false;
        state.mapgenieLoggedIn = action.payload.mapgenieLoggedIn;
        state.hasActiveProfile = action.payload.hasActiveProfile;
        state.backupCount = action.payload.backupCount;
      })
      .addCase(clearGameDataAsync.rejected, (state) => {
        state.busy = false;
      })
      .addCase(restoreLatestBackupAsync.pending, (state) => {
        state.busy = true;
      })
      .addCase(restoreLatestBackupAsync.fulfilled, (state, action) => {
        state.busy = false;
        state.mapgenieLoggedIn = action.payload.mapgenieLoggedIn;
        state.hasActiveProfile = action.payload.hasActiveProfile;
        state.backupCount = action.payload.backupCount;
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
