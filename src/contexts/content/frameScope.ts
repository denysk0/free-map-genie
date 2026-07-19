export type FrameScope = "top" | "guide-frame" | "mini-map" | "unsupported";

export const isMiniMapSearch = (search: string) => {
  const params = new URLSearchParams(search);
  return params.get("mini") === "true";
};

export const isGuideFrameElement = (frameElement: Element | null) => {
  return (
    frameElement instanceof HTMLIFrameElement &&
    frameElement.closest("#sticky-map") !== null
  );
};

export const resolveFrameScope = ({
  isTop,
  search,
  frameElement,
}: {
  isTop: boolean;
  search: string;
  frameElement: Element | null;
}): FrameScope => {
  if (isTop) return "top";
  if (isMiniMapSearch(search)) return "mini-map";
  if (isGuideFrameElement(frameElement)) return "guide-frame";
  return "unsupported";
};

export const getCurrentFrameScope = (): FrameScope => {
  let frameElement: Element | null = null;
  try {
    frameElement = window.frameElement;
  } catch {}

  return resolveFrameScope({
    isTop: window.self === window.top,
    search: window.location.search,
    frameElement,
  });
};

export const isSupportedFrameScope = (scope: FrameScope) => {
  return scope !== "unsupported";
};
