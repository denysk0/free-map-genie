import { useAppSelector } from "@/contexts/dataManager/hooks";
import { selectSaves } from "../savesSlice";

import { SaveEntry } from "./SaveEntry";

import style from "./SaveList.module.scss";

export const SaveList = ({}: SaveList.Props) => {
  const saves = useAppSelector(selectSaves);

  return (
    <>
      <div className={style.header}>
        <h2>Saves</h2>
      </div>
      <ScrollContainer className={style.saveList}>
        {saves.length === 0 && (
          <p className={style.empty}>No save files loaded</p>
        )}
        {saves.map((save, i) => (
          <SaveEntry key={save.id} index={i} save={save} />
        ))}
      </ScrollContainer>
    </>
  );
};

namespace SaveList {
  export interface Props {}
}
