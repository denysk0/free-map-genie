import { Profile } from "./Profile";
import { useAppDispatch, useAppSelector } from "@/contexts/popup/hooks";
import {
  selectProfiles,
  selectProfilesLoading,
  getProfilesAsync,
  addGuestProfileAsync,
  deleteGuestProfileAsync,
} from "./profilesSlice";

import style from "./Profiles.module.scss";

import { Loading } from "@/components/Loading";
import { FontIcon } from "@/components/FontIcon";
import { ScrollContainer } from "@/components/ScrollContainer/ScrollContainer";

export const Profiles = ({}: Profiles.Props) => {
  const dispatch = useAppDispatch();
  const profiles = useAppSelector(selectProfiles);
  const loading = useAppSelector(selectProfilesLoading);
  const activeGuest = profiles.find(
    (profile) => profile.active && profile.id < 0
  );
  const submitted = React.useRef(false);
  const { state, open } = useConfirm((accepted) => {
    if (!accepted || !activeGuest || submitted.current) return;
    submitted.current = true;
    void dispatch(deleteGuestProfileAsync(activeGuest.id)).finally(() => {
      submitted.current = false;
    });
  });

  React.useEffect(() => {
    dispatch(getProfilesAsync());
  }, [dispatch]);

  return (
    <Loading loading={loading} spinnerSize={"2rem"}>
      <Confirm
        message={`Delete ${activeGuest?.name ?? "the active guest"} and all of its data? A backup will be created first.`}
        {...state}
      />
      <ScrollContainer className={style.profiles}>
        {profiles.length === 0 && <p>User not logged in.</p>}
        {profiles.map((profile) => (
          <Profile key={profile.id} profile={profile} />
        ))}
        {profiles.length > 0 && (
          <div>
            <button
              id={style.addProfileButton}
              onClick={() => dispatch(addGuestProfileAsync())}
            >
              <FontIcon icon="plus" />
            </button>
            <button
              id={style.deleteProfileButton}
              disabled={!activeGuest}
              onClick={open}
            >
              <FontIcon icon="minus" />
            </button>
          </div>
        )}
      </ScrollContainer>
    </Loading>
  );
};

export namespace Profiles {
  export interface Props {}
}
