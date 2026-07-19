import { useAppSelector, useAppDispatch } from "./hooks";
import {
  fetchGamesAsync,
  fetchRecoveryAsync,
  restoreLatestBackupAsync,
  runStorageDiagnosticAsync,
  injectIconFontAsync,
  selectAppLoading,
  selectBackupCount,
  selectDiagnostic,
  selectAppError,
} from "./store/features/app/appSlice";
import {
  importSelectedSave,
  selectCurrentSave,
} from "./store/features/saves/savesSlice";
import { toastr } from "react-redux-toastr";
import { SidePanel } from "./store/features/saves/sidepanel/SidePanel";
import { SaveView } from "./store/features/saves/view/SaveView";

import style from "./App.module.scss";

function App() {
  const dispatch = useAppDispatch();
  const loading = useAppSelector(selectAppLoading);
  const save = useAppSelector(selectCurrentSave);
  const backupCount = useAppSelector(selectBackupCount);
  const diagnostic = useAppSelector(selectDiagnostic);
  const appError = useAppSelector(selectAppError);
  const [sidePanelOpen, setSidePanelOpen] = React.useState(false);

  React.useEffect(() => {
    dispatch(injectIconFontAsync());
    dispatch(fetchGamesAsync());
    dispatch(fetchRecoveryAsync());
  }, [dispatch]);

  const { state: confirmState, open: openConfirm } = useConfirm(
    (accepted) => accepted && dispatch(importSelectedSave())
  );

  const restoreLatest = () => {
    void dispatch(restoreLatestBackupAsync())
      .unwrap()
      .then(() => toastr.success("Success", "Latest backup restored"))
      .catch((error) => {
        toastr.error("Error", "Failed to restore latest backup");
        logger.error("Failed to restore latest backup", error);
      });
  };

  return (
    <ThemeProvider theme="dark">
      <Confirm
        message="Import selected games? This will overwrite all data for all selected games."
        {...confirmState}
      />
      <Loading loading={loading} spinnerSize="2rem" overlay>
        <div className={style.app}>
          {appError && (
            <div className={style.fatal} role="alert">
              <span>{appError}</span>
              <Button onClick={() => dispatch(injectIconFontAsync())}>
                Retry
              </Button>
            </div>
          )}
          <div className={style.panels}>
            <div
              className={clsx(
                style.panel,
                style.sidePanelContainer,
                !sidePanelOpen && style.sidePanelCollapsed
              )}
            >
              <SidePanel />
            </div>
            {sidePanelOpen && (
              <button
                className={style.backdrop}
                aria-label="Close file list"
                onClick={() => setSidePanelOpen(false)}
              />
            )}
            <Button
              className={clsx(
                style.sidePanelToggle,
                sidePanelOpen
                  ? style.sidePanelToggleOpen
                  : style.sidePanelToggleClosed
              )}
              type="normal"
              aria-label={sidePanelOpen ? "Close file list" : "Open file list"}
              onClick={() => setSidePanelOpen((open) => !open)}
            >
              <FontIcon icon={sidePanelOpen ? "caret-left" : "caret-right"} />
            </Button>
            <div className={clsx(style.panel, style.content)}>
              <div className={style.view}>
                <SaveView />
              </div>
              <div className={style.bottomBar}>
                <span className={style.status} aria-live="polite">
                  {diagnostic ?? `${backupCount} recovery backups`}
                </span>
                <Button
                  className={style.actionBtn}
                  onClick={() => dispatch(runStorageDiagnosticAsync())}
                >
                  Storage check
                </Button>
                <Button
                  className={style.actionBtn}
                  disabled={backupCount === 0}
                  onClick={restoreLatest}
                >
                  Restore latest
                </Button>
                <Button
                  className={style.iconBtn}
                  type="confirm"
                  disabled={!save}
                  onClick={openConfirm}
                >
                  <FontIcon icon="upload" />
                  <span>Import</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Loading>
    </ThemeProvider>
  );
}

export default App;
