import { createSlice } from "@reduxjs/toolkit";
import {
  createAppAsyncThunk,
  createAppSelector,
} from "@/contexts/dataManager/store/typed";
import { toastr } from "react-redux-toastr";

export interface AppState {
  loadingCount: number;
  games: MG.Api.Game[];
  backupCount: number;
  diagnostic: string | null;
  error: string | null;
}

const initialState: AppState = {
  loadingCount: 0,
  games: [],
  backupCount: 0,
  diagnostic: null,
  error: null,
};

export const injectIconFontAsync = createAppAsyncThunk(
  "app/injectIconFont",
  async (_) => injectStyle("/assets/fmg-icons.css")
);

export const fetchGamesAsync = createAppAsyncThunk(
  "app/fetchGames",
  async (_, { extra: { services } }) => {
    try {
      return services.mapgenie.fetchGames();
    } catch (error) {
      toastr.error("Error", "Failed to fetch games from MapGenie.");
      logger.error("Failed to fetch games", error);
      return [];
    }
  }
);

export const fetchRecoveryAsync = createAppAsyncThunk(
  "app/fetchRecovery",
  async (_, { extra: { services } }) => {
    const profile = await services.backend.getActiveProfile();
    if (!profile) return 0;
    return (await services.backend.getActiveBackups()).length;
  }
);

export const runStorageDiagnosticAsync = createAppAsyncThunk(
  "app/storageDiagnostic",
  async (_, { extra: { services } }) => services.backend.storageDiagnostic()
);

export const restoreLatestBackupAsync = createAppAsyncThunk(
  "app/restoreLatestBackup",
  async (_, { extra: { services } }) => {
    const [backup] = await services.backend.getActiveBackups();
    if (!backup) throw new Error("No backup available");
    await services.backend.restoreActiveBackup(backup.id);
    await services.background.reloadMapgenieTabs();
    return (await services.backend.getActiveBackups()).length;
  }
);

export const appSlice = createSlice({
  name: "app",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(injectIconFontAsync.pending, (state, action) => {
        state.loadingCount += 1;
        state.error = null;
      })
      .addCase(injectIconFontAsync.fulfilled, (state) => {
        state.loadingCount -= 1;
      })
      .addCase(injectIconFontAsync.rejected, (state) => {
        state.loadingCount -= 1;
        state.error = "Required icon styles could not be loaded.";
      })
      .addCase(fetchGamesAsync.pending, (state) => {
        state.loadingCount += 1;
      })
      .addCase(fetchGamesAsync.fulfilled, (state, action) => {
        state.loadingCount -= 1;
        state.games = action.payload;
      })
      .addCase(fetchRecoveryAsync.fulfilled, (state, action) => {
        state.backupCount = action.payload;
      })
      .addCase(runStorageDiagnosticAsync.fulfilled, (state, action) => {
        const persistence = action.payload.persisted
          ? "persistent"
          : "best effort";
        state.diagnostic = `Storage healthy, ${persistence}`;
      })
      .addCase(runStorageDiagnosticAsync.rejected, (state) => {
        state.diagnostic = "Storage check failed";
      })
      .addCase(restoreLatestBackupAsync.fulfilled, (state, action) => {
        state.backupCount = action.payload;
      })
      .addCase(restoreLatestBackupAsync.rejected, (state) => {
        state.diagnostic = "Restore failed";
      })
      .addCase(fetchRecoveryAsync.rejected, (state) => {
        state.backupCount = 0;
        state.diagnostic = "Recovery status unavailable";
      })
      .addMatcher(
        (action) =>
          [
            fetchRecoveryAsync.pending.type,
            runStorageDiagnosticAsync.pending.type,
            restoreLatestBackupAsync.pending.type,
          ].includes(action.type),
        (state) => {
          state.loadingCount += 1;
        }
      )
      .addMatcher(
        (action) =>
          [
            fetchRecoveryAsync.fulfilled.type,
            fetchRecoveryAsync.rejected.type,
            runStorageDiagnosticAsync.fulfilled.type,
            runStorageDiagnosticAsync.rejected.type,
            restoreLatestBackupAsync.fulfilled.type,
            restoreLatestBackupAsync.rejected.type,
          ].includes(action.type),
        (state) => {
          state.loadingCount = Math.max(0, state.loadingCount - 1);
        }
      );
  },
  selectors: {
    selectAppLoading: (state) => state.loadingCount > 0,
    selectGames: (state) => state.games,
    selectBackupCount: (state) => state.backupCount,
    selectDiagnostic: (state) => state.diagnostic,
    selectAppError: (state) => state.error,
  },
});

export const {} = appSlice.actions;

export const {
  selectAppLoading,
  selectGames,
  selectBackupCount,
  selectDiagnostic,
  selectAppError,
} = appSlice.selectors;

export const selectGameById = createAppSelector(
  [(state) => selectGames(state), (_, gameId: Id) => gameId],
  (game, gameId) => game.find((g) => g.id == gameId)
);

export default appSlice.reducer;
