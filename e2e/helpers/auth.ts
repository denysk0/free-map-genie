import dotenv from "dotenv";

import { globalCache } from "./globalCache";
import { LoginPage } from "../pages/login";

import type { Browser } from "@playwright/test";

export interface Credentials {
  email: string;
  password: string;
}

export interface AuthState {
  available: boolean;
  reason: string | null;
  cookies: Awaited<ReturnType<typeof login>> | null;
}

export const login = async (
  browser: Browser,
  { email, password }: Credentials
) => {
  return globalCache.get("auth-cookies", { ttl: "1 day" }, async () => {
    const page = await browser.newPage();
    const loginPage = new LoginPage(page);

    await loginPage.clearCookies();

    // mapgenie.io
    await loginPage.gotoMapgenieLoginPage();

    await loginPage.emailInput.fill(email);
    await loginPage.passwordInput.fill(password);
    await loginPage.submitButton.click();

    // rdr2map.com

    await loginPage.gotoRdr2mapLoginPage();

    await loginPage.emailInput.fill(email);
    await loginPage.passwordInput.fill(password);
    await loginPage.submitButton.click();

    await page.reload();

    return loginPage.cookies();
  });
};

export const getCredentials = (): Credentials => {
  const config = dotenv.config();

  if (config.error) {
    throw config.error;
  }

  const email = process.env.MG_EMAIL ?? config.parsed?.MG_EMAIL;
  const password = process.env.MG_PASSWORD ?? config.parsed?.MG_PASSWORD;

  if (!email || !password) {
    throw new Error(
      "MG_EMAIL and MG_PASSWORD environment variables are required"
    );
  }

  return { email, password };
};

export const getOptionalCredentials = (): Credentials | null => {
  try {
    return getCredentials();
  } catch {
    return null;
  }
};

export const resolveAuthState = async (
  browser: Browser
): Promise<AuthState> => {
  const credentials = getOptionalCredentials();

  if (!credentials) {
    return {
      available: false,
      reason: "MapGenie credentials are not configured",
      cookies: null,
    };
  }

  try {
    const cookies = await login(browser, credentials);
    return {
      available: true,
      reason: null,
      cookies,
    };
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "MapGenie authentication failed";

    return {
      available: false,
      reason,
      cookies: null,
    };
  }
};
