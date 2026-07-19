import { AsyncThunk } from "@reduxjs/toolkit";
import { toastr } from "react-redux-toastr";

import { Button } from "@/components/Button";
import { SaveHelper } from "@/common/storage/saves";
import { SerializedFile } from "@/common/storage/saves/file";
import { useAppDispatch } from "@/contexts/popup/hooks";

import style from "./Data.module.scss";

import type { FmgIconsId } from "@/common/icons";

export interface PreparedExport {
  filename: string;
  content: string;
}

const saveHelper = new SaveHelper();

export const ExportAction = ({
  text,
  action,
  disabled,
  icon,
}: ExportAction.Props) => {
  const dispatch = useAppDispatch();
  const [prepared, setPrepared] = React.useState<PreparedExport | null>(null);
  const [busy, setBusy] = React.useState(false);

  const onClick = () => {
    if (busy || disabled) return;
    if (prepared) {
      setBusy(true);
      const file = new SerializedFile(prepared.filename, prepared.content);
      void saveHelper
        .download(file)
        .then((result) => {
          if (result !== "cancelled") {
            toastr.success("Success", "User data exported");
          }
          setPrepared(null);
        })
        .catch((error) => {
          toastr.error("Error", "Failed to export user data");
          logger.error("Failed to export user data", error);
        })
        .finally(() => setBusy(false));
      return;
    }

    setBusy(true);
    void dispatch(action())
      .unwrap()
      .then(setPrepared)
      .catch((error) => {
        toastr.error("Error", "Failed to prepare user data");
        logger.error("Failed to prepare user data", error);
      })
      .finally(() => setBusy(false));
  };

  return (
    <Button
      className={style.btn}
      disabled={disabled || busy}
      onClick={onClick}
    >
      <FontIcon icon={icon} className={style.icon} />
      <span>{prepared ? "Share prepared export" : text}</span>
    </Button>
  );
};

namespace ExportAction {
  export interface Props {
    text: string;
    icon: FmgIconsId;
    action: AsyncThunk<PreparedExport, void, any>;
    disabled?: boolean;
  }
}
