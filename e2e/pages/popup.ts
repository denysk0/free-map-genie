import { BasePage } from "./base";
import { expect } from "@playwright/test";

import type { Page } from "@playwright/test";

export class PopupPage extends BasePage {
  constructor(page: Page, private readonly extensionBaseUrl: string) {
    super(page);
  }

  public async goto() {
    await this.page.goto(`${this.extensionBaseUrl}popup.html`, {
      waitUntil: "domcontentloaded",
    });
    await this.page.getByText("Map").waitFor();
  }

  public async openTab(name: "bookmarks" | "page" | "profiles" | "data") {
    await this.page
      .locator(`[title="${name}"]`)
      .evaluate((element: HTMLElement) => element.click());
  }

  public async waitForPageState(state: string) {
    await this.openTab("page");
    await this.page.getByText(state, { exact: true }).waitFor();
  }

  public async addCurrentBookmark() {
    await this.openTab("bookmarks");
    const bookmarks = this.page.locator('[class*="bookmarkContainer"]');
    const previousCount = await bookmarks.count();
    await this.page.getByText("+", { exact: true }).click();
    await expect(bookmarks).toHaveCount(previousCount + 1);
  }

  public async addGuestProfile() {
    await this.openTab("profiles");
    await this.page
      .locator("button")
      .nth(0)
      .evaluate((element: HTMLElement) => element.click());
  }

  public async deleteActiveGuestProfile() {
    await this.openTab("profiles");
    await this.page
      .locator("button")
      .nth(1)
      .evaluate((element: HTMLElement) => element.click());
    await this.page
      .getByRole("button", { name: "Confirm" })
      .evaluate((element: HTMLElement) => element.click());
  }

  public async activateProfile(name: string) {
    await this.openTab("profiles");
    await this.page
      .getByText(name, { exact: true })
      .evaluate((element: HTMLElement) => element.click());
  }

  public async openDataManager() {
    await this.openTab("data");
    const [dataManagerPage] = await Promise.all([
      this.page.context().waitForEvent("page"),
      this.page
        .getByRole("button", { name: "Open data manager" })
        .evaluate((element: HTMLElement) => element.click()),
    ]);
    await dataManagerPage.waitForURL(
      new RegExp(`${this.extensionBaseUrl}dataManager\\.html`)
    );
    return dataManagerPage;
  }

  public async exportCurrentGame() {
    await this.openTab("data");
    return this.page
      .getByRole("button", { name: "Export current game" })
      .evaluate((element: HTMLElement) => element.click());
  }

  public async exportAllGames() {
    await this.openTab("data");
    return this.page
      .getByRole("button", { name: "Export all games" })
      .evaluate((element: HTMLElement) => element.click());
  }

  public async clearCurrentMap() {
    await this.openTab("data");
    await this.page
      .getByRole("button", { name: "Clear current map" })
      .evaluate((element: HTMLElement) => element.click());
    await this.page
      .getByRole("button", { name: "Confirm" })
      .evaluate((element: HTMLElement) => element.click());
  }

  public async clearCurrentGame() {
    await this.openTab("data");
    await this.page
      .getByRole("button", { name: "Clear current game" })
      .evaluate((element: HTMLElement) => element.click());
    await this.page
      .getByRole("button", { name: "Confirm" })
      .evaluate((element: HTMLElement) => element.click());
  }

  public async toggleEnabled() {
    await this.page
      .locator('[title="turn the extension on/off and reload the tab"]')
      .evaluate((element: HTMLElement) => element.click());
  }

  public async reloadExtension() {
    await this.page
      .locator('[title="reload the extension"]')
      .evaluate((element: HTMLElement) => element.click());
  }
}
