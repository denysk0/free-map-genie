export interface MapgenieGameScope {
  id: number;
  origin: string;
  pathname: string;
  mapIds: number[];
}

const normalizeHost = (host: string) => host.replace(/^www\./, "");

const matchesPath = (current: string, configured: string) => {
  const base = configured.replace(/\/$/, "");
  return base === "" || current === base || current.startsWith(`${base}/`);
};

export const isGameScopeAllowedFor = (
  scopes: readonly MapgenieGameScope[],
  pageUrl: string,
  gameId: number,
  mapId?: number | null
) => {
  const scope = scopes.find((entry) => entry.id === gameId);
  if (!scope) return false;

  let page: URL;
  let configured: URL;
  try {
    page = new URL(pageUrl);
    configured = new URL(scope.origin);
  } catch {
    return false;
  }

  if (normalizeHost(page.hostname) !== normalizeHost(configured.hostname)) {
    return false;
  }
  if (page.protocol !== configured.protocol) return false;
  if (!matchesPath(page.pathname, scope.pathname)) return false;
  if (mapId !== undefined && mapId !== null && !scope.mapIds.includes(mapId)) {
    return false;
  }
  return true;
};

export const isGameScopeAllowed = (
  pageUrl: string,
  _gameId: number,
  _mapId?: number | null
) =>
  isDomainAllowedFor(
    import.meta.env.MAPGENIE_DOMAINS as readonly string[],
    pageUrl
  );

export const isDomainAllowedFor = (
  domains: readonly string[],
  pageUrl: string
) => {
  let page: URL;
  try {
    page = new URL(pageUrl);
  } catch {
    return false;
  }
  if (page.protocol !== "https:") return false;
  return domains.some(
    (domain) => normalizeHost(page.hostname) === normalizeHost(domain)
  );
};

export interface MapgenieTab {
  id?: number;
  url?: string;
}

export const getMapgenieTabIdsFor = (
  domains: readonly string[],
  tabs: readonly MapgenieTab[]
) =>
  Array.from(
    new Set(
      tabs
        .filter(
          (tab) =>
            tab.id !== undefined &&
            tab.url !== undefined &&
            isDomainAllowedFor(domains, tab.url)
        )
        .map((tab) => tab.id!)
    )
  );

export const getMapgenieTabIds = (tabs: readonly MapgenieTab[]) =>
  getMapgenieTabIdsFor(
    import.meta.env.MAPGENIE_DOMAINS as readonly string[],
    tabs
  );
