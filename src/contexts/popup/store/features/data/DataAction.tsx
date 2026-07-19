import { useAppDispatch } from "@/contexts/popup/hooks";
import { AsyncThunk } from "@reduxjs/toolkit";
import { Button } from "@/components/Button";

import style from "./Data.module.scss";

import type { FmgIconsId } from "@/common/icons";

export const DataAction = ({
  message,
  getMessage,
  text,
  action,
  type,
  disabled,
  icon,
}: DataAction.Props) => {
  const dispatch = useAppDispatch();
  const submitted = React.useRef(false);
  const [currentMessage, setCurrentMessage] = React.useState(message);

  const { state, open } = useConfirm((accepted) => {
    if (!accepted || submitted.current) return;
    submitted.current = true;
    void dispatch(action()).finally(() => {
      submitted.current = false;
    });
  });

  React.useEffect(() => {
    setCurrentMessage(message);
  }, [message]);

  const onClick = React.useCallback(() => {
    const loadMessage = getMessage ? getMessage() : Promise.resolve(message);
    void loadMessage
      .then((value) => {
        setCurrentMessage(value);
        open();
      })
      .catch((error) => {
        logger.error("Failed to prepare confirmation", error);
      });
  }, [getMessage, message, open]);

  return (
    <>
      <Confirm message={currentMessage} {...state} />
      <Button
        className={style.btn}
        type={type}
        disabled={disabled}
        onClick={onClick}
      >
        <FontIcon icon={icon} className={style.icon} />
        <span>{text}</span>
      </Button>
    </>
  );
};

namespace DataAction {
  export interface Props {
    message: string;
    getMessage?: () => Promise<string>;
    text: string;
    icon: FmgIconsId;
    action: () => any;
    type?: Button.Props["type"];
    disabled?: boolean;
  }
}
