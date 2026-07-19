import { createSlice } from "@reduxjs/toolkit";
import { createAppAsyncThunk } from "../../typed";
import { toastr } from "react-redux-toastr";

import type { Profile as ProfileInfo } from "@/common/profile";

export type { ProfileInfo };

export interface ProfilesState {
  list: any[];
  loading: boolean;
}

const initialState: ProfilesState = {
  list: [],
  loading: true,
};

export const getProfilesAsync = createAppAsyncThunk<ProfileInfo[], void>(
  "profiles/getProfiles",
  async (_, { extra: { services } }) => {
    try {
      return await services.backend.getProfiles();
    } catch (e) {
      toastr.error("Error", "Failed to get profiles");
      logger.error("Failed to get profiles", e);
      return [];
    }
  }
);

export const addGuestProfileAsync = createAppAsyncThunk<
  ProfileInfo,
  void
>("profiles/addGuestProfile", async (_, { extra: { services } }) => {
  try {
    return await services.backend.addGuestProfile();
  } catch (e) {
    toastr.error("Error", "Failed to add guest profile");
    logger.error("Failed to add guest profile", e);
    throw e;
  }
});

export const deleteGuestProfileAsync = createAppAsyncThunk<
  ProfileInfo[],
  number
>("profiles/deleteGuestProfile", async (id, { extra: { services } }) => {
  try {
    const profiles = await services.backend.deleteGuestProfile(id);
    await services.background.reloadMapgenieTabs();
    return profiles;
  } catch (e) {
    toastr.error("Error", "Failed to delete guest profile");
    logger.error("Failed to delete guest profile", e);
    throw e;
  }
});

export const activateProfileAsync = createAppAsyncThunk<number, number>(
  "profiles/activateProfile",
  async (profileId, { extra: { services } }) => {
    try {
      await services.backend.setActiveProfile(profileId);
      await services.background.reloadMapgenieTabs();
      return profileId;
    } catch (e) {
      toastr.error("Error", "Failed to activate profile");
      logger.error("Failed to activate profile", e);
      throw e;
    }
  }
);

export const profilesSlice = createSlice({
  name: "profiles",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(getProfilesAsync.pending, (state) => {
        state.loading = true;
      })
      .addCase(getProfilesAsync.rejected, (state) => {
        state.loading = false;
      })
      .addCase(getProfilesAsync.fulfilled, (state, action) => {
        state.list = action.payload;
        state.loading = false;
      })
      .addCase(addGuestProfileAsync.fulfilled, (state, action) => {
        state.list.push(action.payload);
        state.loading = false;
      })
      .addCase(deleteGuestProfileAsync.fulfilled, (state, action) => {
        state.list = action.payload;
        state.loading = false;
      })
      .addCase(activateProfileAsync.fulfilled, (state, action) => {
        state.list = state.list.map((profile) => ({
          ...profile,
          active: profile.id === action.payload,
        }));
        state.loading = false;
      })
      .addMatcher(
        (action) =>
          [
            addGuestProfileAsync.pending.type,
            deleteGuestProfileAsync.pending.type,
            activateProfileAsync.pending.type,
          ].includes(action.type),
        (state) => {
          state.loading = true;
        }
      )
      .addMatcher(
        (action) =>
          [
            addGuestProfileAsync.rejected.type,
            deleteGuestProfileAsync.rejected.type,
            activateProfileAsync.rejected.type,
          ].includes(action.type),
        (state) => {
          state.loading = false;
        }
      );
  },
  selectors: {
    selectProfiles: (state) => state.list,
    selectProfilesLoading: (state) => state.loading,
  },
});

export const {} = profilesSlice.actions;

export const { selectProfiles, selectProfilesLoading } =
  profilesSlice.selectors;

export default profilesSlice.reducer;
