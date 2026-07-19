const GUARD = "__fmgEarlyLock";

export function runEarlyLock(source: string) {
  const w = window as unknown as Record<string, any>;
  if (w[GUARD]) return;
  w[GUARD] = true;


  const lockValue = (obj: object, key: PropertyKey, value: unknown) => {
    try {
      Object.defineProperty(obj, key, {
        configurable: true,
        enumerable: true,
        get: () => value,
        set: () => {},
      });
    } catch {
      try {
        (obj as Record<PropertyKey, unknown>)[key] = value;
      } catch {
        /* ignore */
      }
    }
  };

  const applyPro = () => {
    const user = w.user;
    const mapData = w.mapData;
    const config = w.config;

    if (user && typeof user === "object") {
      lockValue(user, "hasPro", true);
    }
    if (mapData && typeof mapData === "object") {
      lockValue(mapData, "maxMarkedLocations", Infinity);
    }
    if (config && typeof config === "object") {
      lockValue(config, "proOnlyMedia", false);
      lockValue(config, "checklistEnabled", true);
      lockValue(config, "presetsEnabled", true);
      lockValue(config, "iconSizeToggleEnabled", true);
    }
    if (user || mapData) {
      lockValue(window, "isPro", true);
    }
  };

  const store: Record<string, any> = {};

  const trap = (key: string) => {
    try {
      store[key] = w[key];
    } catch {
      return;
    }
    try {
      Object.defineProperty(window, key, {
        configurable: true,
        enumerable: true,
        get: () => store[key],
        set: (v) => {
          store[key] = v;
          applyPro();
        },
      });
    } catch {}
  };

  ["mapData", "user", "config"].forEach(trap);
  applyPro();

  document.addEventListener("DOMContentLoaded", applyPro);
  window.addEventListener("load", applyPro);

  window.addEventListener(
    "pagehide",
    () => {
      document.removeEventListener("DOMContentLoaded", applyPro);
      window.removeEventListener("load", applyPro);
    },
    { once: true }
  );
}
