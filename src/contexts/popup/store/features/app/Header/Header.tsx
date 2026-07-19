import { useAppSelector, useAppDispatch } from "@/contexts/popup/hooks";
import {
  selectAppEnabled,
  selectAppEnablePending,
  fetchIsAppEnabledAsync,
  setIsAppEnabledAsync,
  closeWindowAsync,
} from "../appSlice";

import { FontIcon } from "@/components/FontIcon";

import style from "./Header.module.scss";

export const Header = () => {
  const dispatch = useAppDispatch();
  const enabled = useAppSelector(selectAppEnabled);
  const enablePending = useAppSelector(selectAppEnablePending);

  React.useEffect(() => {
    dispatch(fetchIsAppEnabledAsync());
  }, [dispatch]);

  const reload = () => {
    browser.runtime.reload();
  };

  const openLogoLink = async (e: React.MouseEvent) => {
    if (e.button === 1 || (e.button === 0 && e.ctrlKey)) {
      await browser.tabs.create({ url: "https://mapgenie.io" });
      window.close();
    } else if (e.button === 0) {
      await browser.tabs.update({ url: "https://mapgenie.io" });
      window.close();
    }
  };

  const close = () => {
    dispatch(closeWindowAsync());
  };

  const toggle = () => {
    if (enablePending) return;
    dispatch(setIsAppEnabledAsync(!enabled));
  };

  return (
    <div className={style.header}>
      <div className={style.left}>
        <FontIcon
          className={clsx(style.power, {
            [style.on]: enabled,
            [style.pending]: enablePending,
          })}
          size="1.2rem"
          icon="power"
          onClick={toggle}
          title="turn the extension on/off and reload the tab"
        />
        <FontIcon
          className={style.btn}
          size="1.2rem"
          icon="reload"
          onClick={reload}
          title="reload the extension"
        />
        <FontIcon
          className={style.btn}
          size="1.2rem"
          icon="g"
          onClick={openLogoLink}
          auxClick={openLogoLink}
          title="open mapgenio.io"
        />
      </div>
      <div className={style.center}>
        <div className={style.title}>
          <span className={style.bold}>Map</span>
          <span className={style.light}>Genie</span>
          <sup className={style.pro}>PRO</sup>
        </div>
      </div>
      <div className={style.right}>
        <FontIcon
          className={style.btn}
          size="1.2rem"
          icon="cross"
          onClick={close}
          title="close popup"
        />
      </div>
    </div>
  );
};
