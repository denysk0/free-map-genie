import { createSlice } from "@reduxjs/toolkit";
import { SerializedFile } from "@/common/storage/saves/file";
import { createAsyncFailure, type AsyncFailure } from "@/common/errors/async";
import {
  mergeHealthSnapshots,
  resolveOptionalPageHealth,
  createEmptyHealthSnapshot,
  type DiagnosticReport,
  type HealthSnapshot,
} from "@/common/diagnostics";
import {
  createAppAsyncThunk,
  createAppSelector,
} from "@/contexts/dataManager/store/typed";
import { toastr } from "react-redux-toastr";

export interface AppState {
  loadingCount: number;
  games: MG.Api.Game[];
  backupCount: number;
  health: HealthSnapshot;
  reportReady: SerializedFile | null;
  error: string | null;
}

const initialState: AppState = {
  loadingCount: 0,
  games: [],
  backupCount: 0,
  health: createEmptyHealthSnapshot(),
  reportReady: null,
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

export const fetchHealthAsync = createAppAsyncThunk<
  HealthSnapshot,
  void,
  { rejectValue: AsyncFailure }
>("app/fetchHealth", async (_, { extra: { services }, rejectWithValue }) => {
  const backgroundPortAt = Date.now();
  const backgroundPort = createEmptyHealthSnapshot();
  backgroundPort.components.backgroundPort = {
    state: "healthy",
    detail: "Background runtime port is available",
    updatedAt: backgroundPortAt,
  };

  try {
    const [pageHealth, backendHealth] = await Promise.all([
      resolveOptionalPageHealth(() => services.page.getHealthSnapshot()),
      services.backend.getHealthSnapshot(),
    ]);
    return mergeHealthSnapshots(backgroundPort, pageHealth, backendHealth);
  } catch (error) {
    return rejectWithValue(
      createAsyncFailure(error, "Diagnostics are unavailable")
    );
  }
});

export const runStorageDiagnosticAsync = createAppAsyncThunk<
  { persisted: boolean; usage: number | null; quota: number | null },
  void,
  { rejectValue: AsyncFailure }
>(
  "app/storageDiagnostic",
  async (_, { extra: { services }, rejectWithValue }) => {
    try {
      return await services.backend.storageDiagnostic();
    } catch (error) {
      return rejectWithValue(
        createAsyncFailure(error, "Storage check failed")
      );
    }
  }
);

export const exportDiagnosticReportAsync = createAppAsyncThunk<
  SerializedFile,
  void,
  { rejectValue: AsyncFailure }
>("app/exportDiagnosticReport", async (_, { extra: { services }, rejectWithValue }) => {
  try {
    const [backendReport, pageHealth] = await Promise.all([
      services.backend.getDiagnosticReport(),
      resolveOptionalPageHealth(() => services.page.getHealthSnapshot()),
    ]);

    const report: DiagnosticReport = {
      ...backendReport,
      health: mergeHealthSnapshots(backendReport.health, pageHealth),
    };
    const timestamp = new Date(report.createdAt).toISOString().replace(/[:.]/g, "-");
    return new SerializedFile(
      `fmg-diagnostics-${timestamp}.json`,
      JSON.stringify(report, null, 2)
    );
  } catch (error) {
    return rejectWithValue(
      createAsyncFailure(error, "Failed to export diagnostics")
    );
  }
});

export const restoreLatestBackupAsync = createAppAsyncThunk<
  number,
  void,
  { rejectValue: AsyncFailure }
>(
  "app/restoreLatestBackup",
  async (_, { extra: { services }, rejectWithValue }) => {
    try {
      const [backup] = await services.backend.getActiveBackups();
      if (!backup) throw new Error("No backup available");
      await services.backend.restoreActiveBackup(backup.id);
      await services.background.reloadMapgenieTabs();
      return (await services.backend.getActiveBackups()).length;
    } catch (error) {
      return rejectWithValue(
        createAsyncFailure(error, "Restore failed")
      );
    }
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
      .addCase(fetchHealthAsync.fulfilled, (state, action) => {
        state.health = action.payload;
      })
      .addCase(fetchHealthAsync.rejected, (state, action) => {
        state.health = createEmptyHealthSnapshot();
        state.health.components.backgroundPort = {
          state: "offline",
          detail: action.payload?.message ?? "Diagnostics are unavailable",
          updatedAt: Date.now(),
        };
        state.health.overall = "offline";
        state.health.updatedAt = Date.now();
      })
      .addCase(fetchRecoveryAsync.fulfilled, (state, action) => {
        state.backupCount = action.payload;
      })
      .addCase(runStorageDiagnosticAsync.fulfilled, (state, action) => {
        state.health.components.persistence = {
          state: action.payload.persisted ? "healthy" : "degraded",
          detail: action.payload.persisted
            ? "Persistent storage granted"
            : "Persistence is best effort",
          updatedAt: Date.now(),
        };
      })
      .addCase(runStorageDiagnosticAsync.rejected, (state, action) => {
        state.error = action.payload?.message ?? "Storage check failed";
      })
      .addCase(restoreLatestBackupAsync.fulfilled, (state, action) => {
        state.backupCount = action.payload;
        state.error = null;
      })
      .addCase(restoreLatestBackupAsync.rejected, (state, action) => {
        state.error = action.payload?.message ?? "Restore failed";
      })
      .addCase(fetchRecoveryAsync.rejected, (state) => {
        state.backupCount = 0;
        state.error = "Recovery status unavailable";
      })
      .addCase(exportDiagnosticReportAsync.fulfilled, (state, action) => {
        state.reportReady = action.payload;
        state.error = null;
      })
      .addCase(exportDiagnosticReportAsync.rejected, (state, action) => {
        state.reportReady = null;
        state.error = action.payload?.message ?? "Failed to export diagnostics";
      })
      .addMatcher(
        (action) =>
          [
            fetchHealthAsync.pending.type,
            fetchRecoveryAsync.pending.type,
            runStorageDiagnosticAsync.pending.type,
            restoreLatestBackupAsync.pending.type,
            exportDiagnosticReportAsync.pending.type,
          ].includes(action.type),
        (state) => {
          state.loadingCount += 1;
        }
      )
      .addMatcher(
        (action) =>
          [
            fetchHealthAsync.fulfilled.type,
            fetchHealthAsync.rejected.type,
            fetchRecoveryAsync.fulfilled.type,
            fetchRecoveryAsync.rejected.type,
            runStorageDiagnosticAsync.fulfilled.type,
            runStorageDiagnosticAsync.rejected.type,
            restoreLatestBackupAsync.fulfilled.type,
            restoreLatestBackupAsync.rejected.type,
            exportDiagnosticReportAsync.fulfilled.type,
            exportDiagnosticReportAsync.rejected.type,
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
    selectHealth: (state) => state.health,
    selectDiagnostic: (state) => state.health.overall,
    selectReportReady: (state) => state.reportReady,
    selectAppError: (state) => state.error,
  },
});

export const {} = appSlice.actions;

export const {
  selectAppLoading,
  selectGames,
  selectBackupCount,
  selectHealth,
  selectDiagnostic,
  selectReportReady,
  selectAppError,
} = appSlice.selectors;

export const selectGameById = createAppSelector(
  [(state) => selectGames(state), (_, gameId: Id) => gameId],
  (game, gameId) => game.find((g) => g.id == gameId)
);

export default appSlice.reducer;
