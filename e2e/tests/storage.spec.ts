import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { expect } from "@playwright/test";

import { launchChromium, launchFirefox, loadStorageState } from "../helpers";
import { findFreeTcpPort } from "../helpers/firefox";
import { test } from "../helpers/fixtures";
import { resolveAuthState } from "../helpers/auth";
import { DataManagerPage } from "../pages/dataManager";
import { MapPage } from "../pages/map";
import { PopupPage } from "../pages/popup";

import type { BrowserContext, Download, Page } from "@playwright/test";

type UserSnapshot = Awaited<ReturnType<MapPage["getUserData"]>>;

const GAME_URLS = {
  tarkovFactory: "https://mapgenie.io/tarkov/maps/factory",
  redDead: "https://rdr2map.com/",
  redDeadMapgenie: "https://mapgenie.io/red-dead-redemption-2/maps/world",
} as const;

const rememberFoundSettingKey = (gameId: number) =>
  `mg:settings:game_${gameId}:found_locations_shown`;

const readDownloadJson = async (download: Download) => {
  const filePath = await download.path();
  if (!filePath) {
    throw new Error("Download path is unavailable");
  }
  const content = await fs.readFile(filePath, "utf8");
  return JSON.parse(content) as {
    version: number;
    userId: number;
    games: Record<string, UserSnapshot>;
  };
};

const waitForUserData = async (page: Page, predicate: (data: UserSnapshot) => boolean) => {
  await expect
    .poll(async () => {
      const mapPage = new MapPage(page);
      return predicate(await mapPage.getUserData());
    })
    .toBe(true);
};

const seedMapData = async (mapPage: MapPage) => {
  const [locationId] = await mapPage.getLocationIds();
  const [categoryId] = await mapPage.getCategoryIds();

  expect(locationId).toBeTruthy();
  expect(categoryId).toBeTruthy();

  await mapPage.markLocationFound(locationId);
  await mapPage.trackCategory(categoryId);

  const note = await mapPage.addNote({
    title: "E2E note",
    body: "Saved from Playwright",
  });

  const firstPreset = await mapPage.addPreset({
    title: "E2E preset A",
  });
  const secondPreset = await mapPage.addPreset({
    title: "E2E preset B",
  });

  await mapPage.reorderPresets([secondPreset.id, firstPreset.id]);

  const gameId = await mapPage.getGameId();
  await mapPage.toggleSetting("Remember Found Locations Shown");
  await mapPage.setFoundLocationsShown(false);

  await waitForUserData(mapPage["page"], (data) => {
    return (
      data.locations?.[String(locationId)] === true &&
      data.trackedCategoryIds?.includes(categoryId) === true &&
      data.notes?.some((entry) => entry.id === note.id) === true &&
      data.presets?.some((entry) => entry.id === firstPreset.id) === true &&
      data.presets?.some((entry) => entry.id === secondPreset.id) === true &&
      data.presetOrdering?.[0] === secondPreset.id
    );
  });

  return {
    categoryId,
    firstPresetId: firstPreset.id,
    gameId,
    locationId,
    noteId: note.id,
    secondPresetId: secondPreset.id,
    settingKey: rememberFoundSettingKey(gameId),
  };
};

const openReadyMap = async (page: Page, url: string) => {
  const mapPage = new MapPage(page);
  await mapPage.goto(url);
  await mapPage.waitForReady();
  return mapPage;
};

const openPopup = async (page: Page, extensionBaseUrl: string) => {
  const popupPage = new PopupPage(page, extensionBaseUrl);
  await popupPage.goto();
  return popupPage;
};

const openDataManager = async (page: Page, extensionBaseUrl: string) => {
  const dataManagerPage = new DataManagerPage(page, extensionBaseUrl);
  await dataManagerPage.goto();
  return dataManagerPage;
};

const launchWithExistingProfile = async ({
  browserName,
  extensionPath,
  firefoxDebugPort,
  headless,
  storageState,
  userDataDir,
}: {
  browserName: string;
  extensionPath: string;
  firefoxDebugPort: number | null;
  headless: boolean;
  storageState: BrowserContext["storageState"];
  userDataDir: string;
}) => {
  const resolvedFirefoxPort =
    browserName === "firefox"
      ? firefoxDebugPort ?? (await findFreeTcpPort())
      : null;

  const [context] =
    browserName === "firefox"
      ? await launchFirefox({
          extensionPath,
          firefoxDebugPort: resolvedFirefoxPort,
          headless,
          userDataDir,
        })
      : await launchChromium({
          extensionPath,
          headless,
          userDataDir,
        });

  await loadStorageState(context, storageState);
  return context;
};

test.describe("storage behavior", () => {
  test("persists data across cold load and reload @no-auth", async ({
    page,
  }) => {
    const mapPage = await openReadyMap(page, GAME_URLS.tarkovFactory);
    const seeded = await seedMapData(mapPage);

    await page.reload();
    await mapPage.waitForReady();

    const userData = await mapPage.getUserData();

    expect(userData.locations?.[String(seeded.locationId)]).toBe(true);
    expect(userData.trackedCategoryIds).toContain(seeded.categoryId);
    expect(userData.notes?.some((entry) => entry.id === seeded.noteId)).toBe(
      true
    );
    expect(
      userData.presets?.map((entry) => entry.id).sort((a, b) => a - b)
    ).toEqual(
      [seeded.firstPresetId, seeded.secondPresetId].sort((a, b) => a - b)
    );
    expect(userData.presetOrdering?.[0]).toBe(seeded.secondPresetId);
    expect(await mapPage.getSettingValue(seeded.settingKey)).toBe(false);
    expect(await mapPage.getFoundLocationsShown()).toBe(false);
  });

  test("persists guest data across browser relaunch @no-auth", async ({
    browserName,
    extensionPath,
    firefoxDebugPort,
    headless,
    storageState,
  }) => {
    const userDataDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "fmg-e2e-relaunch-")
    );

    let context: BrowserContext | null = null;

    try {
      context = await launchWithExistingProfile({
        browserName,
        extensionPath,
        firefoxDebugPort,
        headless,
        storageState,
        userDataDir,
      });

      let page = await context.newPage();
      let mapPage = await openReadyMap(page, GAME_URLS.tarkovFactory);
      const seeded = await seedMapData(mapPage);

      await context.close();

      context = await launchWithExistingProfile({
        browserName,
        extensionPath,
        firefoxDebugPort,
        headless,
        storageState,
        userDataDir,
      });

      page = await context.newPage();
      mapPage = await openReadyMap(page, GAME_URLS.tarkovFactory);
      const userData = await mapPage.getUserData();

      expect(userData.locations?.[String(seeded.locationId)]).toBe(true);
      expect(userData.notes?.some((entry) => entry.id === seeded.noteId)).toBe(
        true
      );
    } finally {
      await context?.close();
      await fs.rm(userDataDir, { force: true, recursive: true });
    }
  });

  test("reconnects after extension reload and keeps page data @no-auth", async ({
    page,
    extensionBaseUrl,
  }) => {
    const mapPage = await openReadyMap(page, GAME_URLS.tarkovFactory);
    const seeded = await seedMapData(mapPage);

    const popupTab = await page.context().newPage();
    const popupPage = await openPopup(popupTab, extensionBaseUrl);

    await popupPage.reloadExtension();

    await page.reload();
    await mapPage.waitForReady();

    const userData = await mapPage.getUserData();
    expect(userData.locations?.[String(seeded.locationId)]).toBe(true);
    expect(userData.notes?.some((entry) => entry.id === seeded.noteId)).toBe(
      true
    );
  });

  test("keeps same-game and different-game tabs isolated while sharing writes @no-auth", async ({
    context,
  }) => {
    const firstTab = await context.newPage();
    const secondTab = await context.newPage();
    const thirdTab = await context.newPage();

    const firstMap = await openReadyMap(firstTab, GAME_URLS.tarkovFactory);
    const secondMap = await openReadyMap(secondTab, GAME_URLS.tarkovFactory);
    const thirdMap = await openReadyMap(thirdTab, GAME_URLS.redDead);

    const [sameGameLocationId] = await firstMap.getLocationIds();
    const [sameGameCategoryId] = await secondMap.getCategoryIds();
    const [differentGameLocationId] = await thirdMap.getLocationIds();

    await firstMap.markLocationFound(sameGameLocationId);
    await secondMap.trackCategory(sameGameCategoryId);
    await thirdMap.markLocationFound(differentGameLocationId);

    await secondTab.reload();
    await thirdTab.reload();
    await secondMap.waitForReady();
    await thirdMap.waitForReady();

    const sameGameData = await secondMap.getUserData();
    const differentGameData = await thirdMap.getUserData();

    expect(sameGameData.locations?.[String(sameGameLocationId)]).toBe(true);
    expect(sameGameData.trackedCategoryIds).toContain(sameGameCategoryId);
    expect(differentGameData.locations?.[String(differentGameLocationId)]).toBe(
      true
    );
    expect(
      differentGameData.locations?.[String(sameGameLocationId)] ?? false
    ).toBe(false);
  });

  test("separates alternate maps and domains for the same game @no-auth", async ({
    context,
  }) => {
    const domainPage = await context.newPage();
    const domainMap = await openReadyMap(domainPage, GAME_URLS.redDead);
    const alternate = await domainMap.getAlternateMap();

    test.skip(!alternate, "The current game does not expose a second map");

    const alternatePage = await context.newPage();
    const mapgeniePage = await context.newPage();

    const alternateMap = await openReadyMap(alternatePage, alternate.url);
    const mapgenieMap = await openReadyMap(
      mapgeniePage,
      GAME_URLS.redDeadMapgenie
    );

    expect(await domainMap.getGameId()).toBe(await mapgenieMap.getGameId());
    expect(await domainMap.getMapId()).not.toBe(await alternateMap.getMapId());
  });

  test("exports and imports current game and all games without duplicating records @no-auth", async ({
    context,
    extensionBaseUrl,
    page,
  }) => {
    const mapPage = await openReadyMap(page, GAME_URLS.tarkovFactory);
    const seeded = await seedMapData(mapPage);

    const otherGamePage = await context.newPage();
    const otherGameMap = await openReadyMap(otherGamePage, GAME_URLS.redDead);
    await otherGameMap.markLocationFound((await otherGameMap.getLocationIds())[0]);

    const popupTab = await context.newPage();
    const popupPage = await openPopup(popupTab, extensionBaseUrl);

    const currentGameDownload = page.waitForEvent("download");
    await popupPage.exportCurrentGame();
    const currentGameJson = await readDownloadJson(await currentGameDownload);

    const allGamesDownload = page.waitForEvent("download");
    await popupPage.exportAllGames();
    const allGamesJson = await readDownloadJson(await allGamesDownload);

    expect(Object.keys(currentGameJson.games)).toEqual([
      String(await mapPage.getGameId()),
    ]);
    expect(Object.keys(allGamesJson.games)).toEqual(
      expect.arrayContaining([
        String(await mapPage.getGameId()),
        String(await otherGameMap.getGameId()),
      ])
    );

    const exportDir = await fs.mkdtemp(path.join(os.tmpdir(), "fmg-import-"));

    try {
      const oneGameFile = path.join(exportDir, "one-game.json");
      const allGamesFile = path.join(exportDir, "all-games.json");

      await fs.writeFile(oneGameFile, JSON.stringify(currentGameJson));
      await fs.writeFile(allGamesFile, JSON.stringify(allGamesJson));

      const dataManagerTab = await context.newPage();
      const dataManagerPage = await openDataManager(
        dataManagerTab,
        extensionBaseUrl
      );

      await dataManagerPage.importFile(oneGameFile);
      await dataManagerPage.selectSave(path.basename(oneGameFile));
      await dataManagerPage.importSelected();

      await dataManagerPage.importFile(allGamesFile);
      await dataManagerPage.selectSave(path.basename(allGamesFile));
      await dataManagerPage.importSelected();

      await dataManagerPage.importFile(oneGameFile);
      await dataManagerPage.selectSave(path.basename(oneGameFile));
      await dataManagerPage.importSelected();

      await page.reload();
      await mapPage.waitForReady();

      const reloadedData = await mapPage.getUserData();
      expect(reloadedData.locations?.[String(seeded.locationId)]).toBe(true);
      expect(
        reloadedData.notes?.filter((entry) => entry.id === seeded.noteId).length
      ).toBe(1);
    } finally {
      await fs.rm(exportDir, { force: true, recursive: true });
    }
  });

  test("shows corrupt import errors without changing stored data @no-auth", async ({
    context,
    extensionBaseUrl,
    page,
  }) => {
    const mapPage = await openReadyMap(page, GAME_URLS.tarkovFactory);
    const seeded = await seedMapData(mapPage);

    const exportDir = await fs.mkdtemp(path.join(os.tmpdir(), "fmg-corrupt-"));

    try {
      const corruptFile = path.join(exportDir, "corrupt.json");
      await fs.writeFile(corruptFile, "{ this is not valid json");

      const dataManagerTab = await context.newPage();
      const dataManagerPage = await openDataManager(
        dataManagerTab,
        extensionBaseUrl
      );

      await dataManagerPage.importFile(corruptFile);
      await dataManagerPage.selectSave(path.basename(corruptFile));
      await dataManagerPage.waitForError("Error:");

      await page.reload();
      await mapPage.waitForReady();

      const userData = await mapPage.getUserData();
      expect(userData.locations?.[String(seeded.locationId)]).toBe(true);
      expect(userData.notes?.some((entry) => entry.id === seeded.noteId)).toBe(
        true
      );
    } finally {
      await fs.rm(exportDir, { force: true, recursive: true });
    }
  });

  test("clears current map without clearing a second map, and clears current game without touching another game @no-auth", async ({
    context,
    extensionBaseUrl,
    page,
  }) => {
    const primaryMap = await openReadyMap(page, GAME_URLS.redDead);
    const alternate = await primaryMap.getAlternateMap();

    test.skip(!alternate, "The current game does not expose a second map");

    const alternatePage = await context.newPage();
    const alternateMap = await openReadyMap(alternatePage, alternate.url);
    const otherGamePage = await context.newPage();
    const otherGameMap = await openReadyMap(otherGamePage, GAME_URLS.tarkovFactory);

    const [primaryLocationId] = await primaryMap.getLocationIds();
    const [alternateLocationId] = await alternateMap.getLocationIds();
    const otherGameSeed = await seedMapData(otherGameMap);

    await primaryMap.markLocationFound(primaryLocationId);
    await alternateMap.markLocationFound(alternateLocationId);

    const popupTab = await context.newPage();
    const popupPage = await openPopup(popupTab, extensionBaseUrl);

    await popupPage.clearCurrentMap();

    await page.reload();
    await alternatePage.reload();
    await primaryMap.waitForReady();
    await alternateMap.waitForReady();

    let primaryData = await primaryMap.getUserData();
    let alternateData = await alternateMap.getUserData();

    expect(primaryData.locations?.[String(primaryLocationId)] ?? false).toBe(
      false
    );
    expect(alternateData.locations?.[String(alternateLocationId)]).toBe(true);

    await popupPage.clearCurrentGame();

    await page.reload();
    await otherGamePage.reload();
    await primaryMap.waitForReady();
    await otherGameMap.waitForReady();

    primaryData = await primaryMap.getUserData();
    const otherGameData = await otherGameMap.getUserData();

    expect(Object.keys(primaryData.locations ?? {})).toHaveLength(0);
    expect(otherGameData.locations?.[String(otherGameSeed.locationId)]).toBe(
      true
    );
  });

  test("disables the extension without mutating the page until it is enabled again @no-auth", async ({
    context,
    extensionBaseUrl,
    page,
  }) => {
    const mapPage = await openReadyMap(page, GAME_URLS.tarkovFactory);

    const popupTab = await context.newPage();
    const popupPage = await openPopup(popupTab, extensionBaseUrl);

    await popupPage.toggleEnabled();
    await page.reload();

    await expect
      .poll(() =>
        page.evaluate(() => Boolean((window as Record<PropertyKey, unknown>)[Symbol.for("FMG")]))
      )
      .toBe(false);

    await popupPage.toggleEnabled();
    await page.reload();
    await mapPage.waitForReady();

    await expect
      .poll(() =>
        page.evaluate(() => Boolean((window as Record<PropertyKey, unknown>)[Symbol.for("FMG")]))
      )
      .toBe(true);
  });

  test("restores guest and account profiles across logout and relogin", async ({
    browser,
    context,
    extensionBaseUrl,
    page,
    authAvailable,
    authUnavailableReason,
  }) => {
    test.skip(!authAvailable, authUnavailableReason ?? "Authentication unavailable");

    const authState = await resolveAuthState(browser);
    test.skip(!authState.available || !authState.cookies, authState.reason ?? "Authentication unavailable");

    const mapPage = await openReadyMap(page, GAME_URLS.tarkovFactory);
    const authenticatedProfileId = await mapPage.getUserId();
    expect(authenticatedProfileId).toBeGreaterThan(0);

    const popupTab = await context.newPage();
    const popupPage = await openPopup(popupTab, extensionBaseUrl);

    await popupPage.addGuestProfile();
    await popupPage.activateProfile("Guest 2");

    await page.reload();
    await mapPage.waitForReady();
    expect(await mapPage.getUserId()).toBeLessThan(0);

    await context.clearCookies();
    await page.reload();
    await mapPage.waitForReady();
    expect(await mapPage.getUserId()).toBeLessThan(0);

    await context.addCookies(authState.cookies);
    await page.reload();
    await mapPage.waitForReady();

    await popupPage.activateProfile("Guest 1");
    await popupPage.activateProfile("Guest 2");
    await popupPage.deleteActiveGuestProfile();
    await popupPage.activateProfile(await page.evaluate(() => window.user?.username ?? ""));

    await page.reload();
    await mapPage.waitForReady();
    expect(await mapPage.getUserId()).toBe(authenticatedProfileId);
  });

  test("keeps cached guest data available during offline startup @no-auth", async ({
    context,
    page,
  }) => {
    const mapPage = await openReadyMap(page, GAME_URLS.tarkovFactory);
    const seeded = await seedMapData(mapPage);

    await context.setOffline(true);
    await page.reload();
    await mapPage.waitForReady();

    const userData = await mapPage.getUserData();
    expect(userData.locations?.[String(seeded.locationId)]).toBe(true);
  });
});

test.describe("documented blockers", () => {
  test.skip(
    "quota exhaustion handling requires deterministic storage-pressure injection that the current Firefox harness does not expose"
  );

  test.skip(
    "interrupted write recovery requires a fault hook inside Dexie transactions that the current browser-only harness cannot trigger reliably"
  );

  test.skip(
    "temporary nonessential service failure recovery needs request-level control over the page bootstrap scripts that is not deterministic in the current cached Firefox setup"
  );

  test.skip(
    "delayed, missing, and replaced page script startup paths need a script-level injection harness that does not exist in the current Firefox extension setup"
  );
});
