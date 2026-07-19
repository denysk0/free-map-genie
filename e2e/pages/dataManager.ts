import { BasePage } from "./base";

import type { Download, Page } from "@playwright/test";

export class DataManagerPage extends BasePage {
  constructor(page: Page, private readonly extensionBaseUrl: string) {
    super(page);
  }

  public async goto() {
    await this.page.goto(`${this.extensionBaseUrl}dataManager.html`, {
      waitUntil: "domcontentloaded",
    });
    await this.page.getByText("Saves").waitFor();
  }

  public async importFile(filePath: string) {
    await this.page.locator('input[type="file"]').setInputFiles(filePath);
  }

  public async selectSave(filename: string) {
    await this.page.getByText(filename, { exact: true }).click();
  }

  public async importSelected() {
    await this.page.getByRole("button", { name: "Import" }).click();
    await this.page.getByRole("button", { name: "Confirm" }).click();
  }

  public async restoreLatest() {
    await this.page.getByRole("button", { name: "Restore latest" }).click();
  }

  public async runStorageCheck() {
    await this.page.getByRole("button", { name: "Storage check" }).click();
  }

  public async waitForError(text: string) {
    await this.page.getByText(text).waitFor();
  }

  public async exportDiagnostics(): Promise<Download> {
    const downloadPromise = this.page.waitForEvent("download");
    await this.page.getByRole("button", { name: "Export diagnostics" }).click();
    return downloadPromise;
  }
}
