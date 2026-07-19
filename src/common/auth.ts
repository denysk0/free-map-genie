const AUTH_TOKEN_KEY = "fmg.authToken";

let authToken: string | null = null;
let authReady: Promise<void> | null = null;
let lastSavedToken: string | null | undefined;

const normalizeToken = (token: string | null) => {
  if (!token) return null;
  const value = token.trim();
  return value.length > 0 ? value : null;
};

const getSessionArea = () => {
  try {
    return browser?.storage?.session ?? null;
  } catch {
    return null;
  }
};

const readSessionToken = async () => {
  const area = getSessionArea();
  if (!area) return null;

  try {
    const data = await area.get(AUTH_TOKEN_KEY);
    const token = data?.[AUTH_TOKEN_KEY];
    return normalizeToken(typeof token === "string" ? token : null);
  } catch (error) {
    logger.debug("Could not restore FMG auth session.", error);
    return null;
  }
};

const writeSessionToken = async (token: string | null) => {
  const area = getSessionArea();
  if (!area) return;

  try {
    if (token) {
      await area.set({ [AUTH_TOKEN_KEY]: token });
    } else {
      await area.remove(AUTH_TOKEN_KEY);
    }
  } catch (error) {
    logger.debug("Could not persist FMG auth session.", error);
  }
};

export const getAuthToken = () => authToken;

export const restoreAuthToken = async () => {
  if (!authReady) {
    authReady = (async () => {
      authToken = await readSessionToken();
      lastSavedToken = authToken;
    })();
  }

  await authReady;
  return authToken;
};

export const setAuthToken = async (token: string | null) => {
  const nextToken = normalizeToken(token);
  authToken = nextToken;

  if (authReady) {
    await authReady;
  } else {
    authReady = Promise.resolve();
  }

  if (lastSavedToken === nextToken) {
    return authToken;
  }

  lastSavedToken = nextToken;
  await writeSessionToken(nextToken);
  return authToken;
};
