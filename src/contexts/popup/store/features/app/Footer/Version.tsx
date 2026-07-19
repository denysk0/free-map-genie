import { useAppSelector } from "@/contexts/popup/hooks";
import {
  selectAppDisplayVersion,
  selectAppHomepage,
} from "../appSlice";

import style from "./Version.module.scss";

export const Version = () => {
  const displayVersion = useAppSelector(selectAppDisplayVersion);
  const homepage = useAppSelector(selectAppHomepage);

  const onVersionClick = async () => {
    await browser.tabs.create({
      url: homepage + "/releases",
    });
  };

  return (
    <div className={style.version} onClick={onVersionClick}>
      <span>v{displayVersion}</span>
    </div>
  );
};
