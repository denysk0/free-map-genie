import type { PageType } from "@/common/mapgenie";

export interface DataActionState {
  pageType: PageType;
  hasActiveProfile: boolean;
  authenticated: boolean;
}

export const getDataActionAvailability = ({
  pageType,
  hasActiveProfile,
  authenticated,
}: DataActionState) => {
  const hasGameSession = pageType === "map" || pageType === "guide";
  return {
    accountImport: authenticated && hasActiveProfile && hasGameSession,
    exportAll: hasActiveProfile,
    exportGame: hasActiveProfile && hasGameSession,
    clearMap: hasActiveProfile && pageType === "map",
    clearGame: hasActiveProfile && hasGameSession,
  };
};
