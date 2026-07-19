import { useAppSelector, useAppDispatch } from "@/contexts/popup/hooks";
import {
  fetchDataStatusAsync,
  fetchPageTypeAsync,
  openDataManagerAsync,
  describeAccountImportAsync,
  describeClearGameAsync,
  describeClearMapAsync,
  describeLatestBackupRestoreAsync,
  importFromMapgenieAccountAsync,
  clearMapDataAsync,
  clearGameDataAsync,
  exportUserDataAsync,
  exportGameDataAsync,
  restoreLatestBackupAsync,
  isBusy,
  isMapgenieLoggedIn,
  hasActiveProfile,
  getBackupCount,
  getPageType,
} from "./dataSlice";
import { DataAction } from "./DataAction";
import { ExportAction } from "./ExportAction";
import { getDataActionAvailability } from "@/common/ui/dataActions";

import style from "./Data.module.scss";

export const Data = ({}: Data.Props) => {
  const dispatch = useAppDispatch();
  const busy = useAppSelector(isBusy);
  const mapgenieLoggedIn = useAppSelector(isMapgenieLoggedIn);
  const fmgProfileAvailable = useAppSelector(hasActiveProfile);
  const backupCount = useAppSelector(getBackupCount);
  const pageType = useAppSelector(getPageType);

  const availability = getDataActionAvailability({
    pageType,
    hasActiveProfile: fmgProfileAvailable,
    authenticated: mapgenieLoggedIn,
  });

  React.useEffect(() => {
    dispatch(fetchDataStatusAsync());
    dispatch(fetchPageTypeAsync());
  }, [dispatch]);

  const onOpenDataManager = () => {
    dispatch(openDataManagerAsync());
  };

  return (
    <Loading loading={busy} overlay spinnerSize="2rem">
      <div className={style.data}>
        <Button
          className={style.btn}
          onClick={onOpenDataManager}
        >
          <FontIcon icon="open-new-tab" className={style.icon} />
          <span>Open data manager</span>
        </Button>
        <DataAction
          message="Import data from your Mapgenie account? This will overwrite your current game data."
          getMessage={() => dispatch(describeAccountImportAsync()).unwrap()}
          text="Import from Mapgenie account"
          icon="person-import"
          action={importFromMapgenieAccountAsync}
          disabled={!availability.accountImport}
        />
        <ExportAction
          text="Export all games"
          icon="download"
          action={exportUserDataAsync}
          disabled={!availability.exportAll}
        />
        <ExportAction
          text="Export current game"
          icon="download"
          action={exportGameDataAsync}
          disabled={!availability.exportGame}
        />
        <DataAction
          message="Restore the latest automatic backup? Current data for its games will be backed up first."
          getMessage={() => dispatch(describeLatestBackupRestoreAsync()).unwrap()}
          text="Restore latest backup"
          icon="upload"
          action={restoreLatestBackupAsync}
          disabled={!fmgProfileAvailable || backupCount === 0}
        />
        <DataAction
          message="Clear all locations for the current map? This action cannot be undone."
          getMessage={() => dispatch(describeClearMapAsync()).unwrap()}
          text="Clear current map"
          type="cancel"
          icon="trash"
          action={clearMapDataAsync}
          disabled={!availability.clearMap}
        />
        <DataAction
          message="Clear all data for the current game? This action cannot be undone."
          getMessage={() => dispatch(describeClearGameAsync()).unwrap()}
          text="Clear current game"
          type="cancel"
          icon="trash"
          action={clearGameDataAsync}
          disabled={!availability.clearGame}
        />
      </div>
    </Loading>
  );
};

namespace Data {
  export interface Props {}
}
