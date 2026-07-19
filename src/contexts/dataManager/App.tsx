import { useAppSelector, useAppDispatch } from "./hooks";
import { SaveHelper } from "@/common/storage/saves";
import {
  fetchGamesAsync,
  fetchHealthAsync,
  fetchRecoveryAsync,
  restoreLatestBackupAsync,
  runStorageDiagnosticAsync,
  exportDiagnosticReportAsync,
  injectIconFontAsync,
  selectAppLoading,
  selectBackupCount,
  selectDiagnostic,
  selectReportReady,
  selectAppError,
} from "./store/features/app/appSlice";
import {
  importSelectedSave,
  describeImportSelectedSave,
  selectCurrentSave,
} from "./store/features/saves/savesSlice";
import { toastr } from "react-redux-toastr";
import { SidePanel } from "./store/features/saves/sidepanel/SidePanel";
import { SaveView } from "./store/features/saves/view/SaveView";

import style from "./App.module.scss";

const saveHelper = new SaveHelper();

function App() {
  const dispatch = useAppDispatch();
  const loading = useAppSelector(selectAppLoading);
  const save = useAppSelector(selectCurrentSave);
  const backupCount = useAppSelector(selectBackupCount);
  const diagnostic = useAppSelector(selectDiagnostic);
  const reportReady = useAppSelector(selectReportReady);
  const appError = useAppSelector(selectAppError);
  const [sidePanelOpen, setSidePanelOpen] = React.useState(false);
  const [confirmMessage, setConfirmMessage] = React.useState(
    "Import selected games? This will overwrite all data for all selected games."
  );

  React.useEffect(() => {
    dispatch(injectIconFontAsync());
    dispatch(fetchGamesAsync());
    dispatch(fetchHealthAsync());
    dispatch(fetchRecoveryAsync());
  }, [dispatch]);

  React.useEffect(() => {
    if (!reportReady) return;
    void saveHelper.download(reportReady).catch((error) => {
      toastr.error("Error", "Failed to download diagnostics");
      logger.error("Failed to download diagnostics", error);
    });
  }, [reportReady]);

  const { state: confirmState, open: openConfirm } = useConfirm(
    (accepted) => accepted && dispatch(importSelectedSave())
  );

  const onImport = React.useCallback(() => {
    void dispatch(describeImportSelectedSave())
      .unwrap()
      .then((message) => {
        setConfirmMessage(message);
        openConfirm();
      })
      .catch((error) => {
        toastr.error("Error", "Failed to prepare import preview");
        logger.error("Failed to prepare import preview", error);
      });
  }, [dispatch, openConfirm]);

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
        message={confirmMessage}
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
                  onClick={() => dispatch(exportDiagnosticReportAsync())}
                >
                  Export diagnostics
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
                  onClick={onImport}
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
