import { createSlice } from "@reduxjs/toolkit";
import { createAsyncFailure, type AsyncFailure } from "@/common/errors/async";
import {
  createEmptyHealthSnapshot,
  mergeHealthSnapshots,
  resolveOptionalPageHealth,
  type HealthSnapshot,
  type HealthState,
} from "@/common/diagnostics";
import { displayVersion } from "@/common/version";
import { createAppAsyncThunk } from "../../typed";
import { toastr } from "react-redux-toastr";

export interface AppState {
  version: string;
  displayVersion: string;
  isDevBuild: boolean;
  author: string;
  homepage: string;
  health: HealthSnapshot;
  healthError: string | null;
  loading: boolean;
  enabled: boolean;
  enablePending: boolean;
}

const initialState: AppState = {
  version: import.meta.env.PKG_VERSION,
  displayVersion: displayVersion(
    import.meta.env.PKG_VERSION,
    import.meta.env.DEV
  ),
  isDevBuild: import.meta.env.DEV,
  author: import.meta.env.PKG_AUTHOR,
  homepage: import.meta.env.PKG_HOMEPAGE,
  health: createEmptyHealthSnapshot(),
  healthError: null,
  loading: true,
  enabled: true,
  enablePending: false,
};

export const fetchIsAppEnabledAsync = createAppAsyncThunk<boolean>(
  "app/fetchIsAppEnabled",
  async (_, { extra: { services } }) => {
    try {
      return services.background.getExtensionEnabled();
    } catch (e) {
      toastr.error("Error", "Failed to get extension enabled status");
      logger.error("Failed to get is extension enabled status", e);
      return false;
    }
  }
);

export const setIsAppEnabledAsync = createAppAsyncThunk<boolean, boolean>(
  "app/setIsAppEnabled",
  async (enabled, { extra: { services } }) => {
    try {
      await services.background.setExtensionEnabled(enabled);
      return enabled;
    } catch (e) {
      toastr.error("Error", "Failed to set extension enabled status");
      logger.error("Failed to set is extension enabled status", e);
      throw e;
    }
  }
);

export const reloadActiveTabAsync = createAppAsyncThunk<void>(
  "app/reloadActiveTab",
  async (_, { extra: { services } }) => {
    try {
      await services.background.reloadActiveTab();
    } catch (e) {
      toastr.error("Error", "Failed to reload active tab");
      logger.error("Failed to reload active tab", e);
    }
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
  } catch (e) {
    toastr.error("Error", "Failed to update extension status");
    logger.error("Failed to update extension status", e);
    backgroundPort.components.backgroundPort = {
      state: "offline",
      detail: "Background runtime port is unavailable",
      updatedAt: Date.now(),
    };
    backgroundPort.overall = "offline";
    backgroundPort.updatedAt = Date.now();
    return rejectWithValue(
      createAsyncFailure(e, "Extension status is unavailable")
    );
  }
});

const getHealthLabel = (state: HealthState) => {
  switch (state) {
    case "healthy":
      return "Healthy";
    case "initializing":
      return "Initializing";
    case "degraded":
      return "Degraded";
    case "offline":
      return "Offline";
    case "failed":
      return "Failed";
    default:
      return "Unavailable";
  }
};

export const injectIconFontAsync = createAppAsyncThunk(
  "app/injectIconFont",
  async (_) => {
    try {
      await injectStyle("/assets/fmg-icons.css");
    } catch (e) {
      toastr.error("Error", "Failed to inject icon font");
      logger.error("Failed to inject icon font", e);
    }
  }
);

export const closeWindowAsync = createAppAsyncThunk(
  "app/closeWindow",
  async (_, { extra: { services } }) => {
    if (window.self !== window.top) {
      await services.extension.closePopup();
    } else {
      window.close();
    }
  }
);

export const appSlice = createSlice({
  name: "app",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchIsAppEnabledAsync.fulfilled, (state, action) => {
        state.enabled = action.payload;
      })
      .addCase(setIsAppEnabledAsync.pending, (state) => {
        state.enablePending = true;
      })
      .addCase(setIsAppEnabledAsync.fulfilled, (state, action) => {
        state.enabled = action.payload;
        state.enablePending = false;
      })
      .addCase(setIsAppEnabledAsync.rejected, (state) => {
        state.enablePending = false;
      })
      .addCase(fetchHealthAsync.pending, (state) => {
        state.healthError = null;
      })
      .addCase(fetchHealthAsync.fulfilled, (state, action) => {
        state.health = action.payload;
      })
      .addCase(fetchHealthAsync.rejected, (state, action) => {
        state.health = createEmptyHealthSnapshot();
        state.health.components.backgroundPort = {
          state: "offline",
          detail: action.payload?.message ?? "Background runtime port is unavailable",
          updatedAt: Date.now(),
        };
        state.health.overall = "offline";
        state.health.updatedAt = Date.now();
        state.healthError = action.payload?.message ?? "Extension status is unavailable";
      })
      .addCase(injectIconFontAsync.fulfilled, (state) => {
        state.loading = false;
      });
  },
  selectors: {
    selectAppEnabled: (state) => state.enabled,
    selectAppEnablePending: (state) => state.enablePending,
    selectAppVersion: (state) => state.version,
    selectAppDisplayVersion: (state) => state.displayVersion,
    selectAppIsDevBuild: (state) => state.isDevBuild,
    selectAppAuthor: (state) => state.author,
    selectAppHomepage: (state) => state.homepage,
    selectAppConnected: (state) => state.health.overall === "healthy",
    selectAppHealth: (state) => state.health,
    selectAppHealthLabel: (state) => getHealthLabel(state.health.overall),
    selectAppHealthError: (state) => state.healthError,
    selectAppLoading: (state) => state.loading,
  },
});

export const {} = appSlice.actions;

export const {
  selectAppEnabled,
  selectAppEnablePending,
  selectAppVersion,
  selectAppDisplayVersion,
  selectAppIsDevBuild,
  selectAppAuthor,
  selectAppHomepage,
  selectAppConnected,
  selectAppHealth,
  selectAppHealthLabel,
  selectAppHealthError,
  selectAppLoading,
} = appSlice.selectors;

export default appSlice.reducer;
