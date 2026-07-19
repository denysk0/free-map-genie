import clsx from "clsx";
import { useAppSelector, useAppDispatch } from "@/contexts/popup/hooks";
import {
  selectAppHealth,
  selectAppHealthLabel,
  reloadActiveTabAsync,
  fetchHealthAsync,
} from "../appSlice";

import { FontIcon } from "@/components/FontIcon";

import style from "./Connection.module.scss";

export const Connection = () => {
  const dispatch = useAppDispatch();
  const health = useAppSelector(selectAppHealth);
  const label = useAppSelector(selectAppHealthLabel);

  async function reloadActiveTab() {
    dispatch(reloadActiveTabAsync());
  }

  React.useEffect(() => {
    dispatch(fetchHealthAsync());
  }, [dispatch]);

  const connected = health.overall === "healthy";
  const showReload = health.overall === "offline" || health.overall === "failed";

  return (
    <span
      className={clsx(
        style.connection,
        style[health.overall],
        { [style.connected]: connected }
      )}
      title={Object.entries(health.components)
        .filter(([, component]) => component.state !== "unavailable")
        .map(([name, component]) => `${name}: ${component.state}`)
        .join("\n")}
    >
      {showReload ? (
        <>
          <FontIcon icon="reload" size="0.8rem" onClick={reloadActiveTab} />
          {label}
        </>
      ) : (
        <>{label}</>
      )}
    </span>
  );
};
