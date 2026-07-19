import { waitForProperty } from "@/common/object";

export const useOnStateUpdateHook = (onUpdate: (state: MG.State) => void) => {
  const update = () => {
    const state = window.store!.getState();
    onUpdate(state);
  };

  React.useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    const abortController = new AbortController();
    void waitForProperty(
      window,
      "store",
      10000,
      abortController.signal
    )
      .then((store) => {
        unsubscribe = (
          store as unknown as {
            subscribe(callback: () => void): () => void;
          }
        ).subscribe(update);
        update();
      })
      .catch((error) => {
        if (!abortController.signal.aborted) {
          logger.warn("Could not subscribe to map state.", error);
        }
      });

    return () => {
      abortController.abort();
      unsubscribe?.();
    };
  }, [onUpdate]);
};

export const OnStateUpdate = ({ onUpdate }: OnStateUpdate.Props) => {
  useOnStateUpdateHook(onUpdate);
  return null;
};

export namespace OnStateUpdate {
  export interface Props {
    onUpdate(state: MG.State): void;
  }
}
