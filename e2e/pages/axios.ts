import { BasePage } from "./base";

import type { Page } from "@playwright/test";
import type { AxiosResponse } from "axios";
import type { UserData } from "@src/common/storage";

export class AxiosClient {
  constructor(private readonly page: Page) {}

  public async get<T>(url: string): Promise<AxiosResponse<T>> {
    return this.page.evaluate((url) => window.axios!.get(url), url);
  }

  public async put<T>(url: string, data?: any): Promise<AxiosResponse<T>> {
    return this.page.evaluate(({ url, data }) => window.axios!.put(url, data), {
      url,
      data,
    });
  }

  public async post<T>(url: string, data?: any): Promise<AxiosResponse<T>> {
    return this.page.evaluate(
      ({ url, data }) => window.axios!.post(url, data),
      { url, data }
    );
  }

  public async delete<T>(url: string): Promise<AxiosResponse<T>> {
    return this.page.evaluate((url) => window.axios!.delete(url), url);
  }
}

export class AxiosPage extends BasePage {
  public readonly axios: AxiosClient;

  constructor(page: Page) {
    super(page);
    this.axios = new AxiosClient(page);
  }

  public async waitForAxios() {
    return this.page.waitForFunction("!!window.axios", undefined, {
      timeout: 10000,
    });
  }

  public async waitForAxiosInterceptor() {
    try {
      await this.page.waitForFunction(
        `document.documentElement.dataset.fmgInterceptor === "ready" ||
          document.documentElement.dataset.fmgStatus === "failed"`,
        undefined,
        { timeout: 45000 }
      );
    } catch (error) {
      const diagnostic = await this.page.evaluate(() => ({
        bodyClass: document.body?.className ?? null,
        fatal: document.getElementById("fmg-fatal-state")?.textContent ?? null,
        href: window.location.href,
        interceptor: document.documentElement.dataset.fmgInterceptor ?? null,
        stage: document.documentElement.dataset.fmgStage ?? null,
        status: document.documentElement.dataset.fmgStatus ?? null,
      }));
      throw new Error(
        `FMG interceptor timeout: ${JSON.stringify(diagnostic)}`,
        { cause: error }
      );
    }

    const state = await this.page.evaluate(() => ({
      interceptor: document.documentElement.dataset.fmgInterceptor,
      status: document.documentElement.dataset.fmgStatus,
    }));
    if (state.interceptor !== "ready") {
      throw new Error(`FMG initialization ${state.status ?? "is unavailable"}`);
    }
  }

  public async getUserData(): Promise<Partial<UserData>> {
    return this.page.evaluate(() => {
      const { locations, trackedCategoryIds } = window.user ?? {};
      const { notes, presets } = window.mapData ?? {};

      const presetOrdering = presets
        ?.filter((preset) => preset.id > 0)
        .map((preset) => preset.id);

      return {
        locations,
        trackedCategoryIds,
        notes,
        presets: presets?.filter((preset) => preset.id > 0),
        presetOrdering,
      };
    });
  }
}
