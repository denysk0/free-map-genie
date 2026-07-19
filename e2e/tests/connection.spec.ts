import { test } from "../helpers/fixtures";
import { MapPage } from "../pages/map";
import { PopupPage } from "../pages/popup";

const urls = [
  "https://rdr2map.com/",
  "https://mapgenie.io/elden-ring/maps/the-lands-between",
] as const;

for (const url of urls) {
  test(`connects popup and creates a bookmark on ${url} @no-auth`, async ({
    context,
    extensionBaseUrl,
    page,
  }) => {
    const map = new MapPage(page);
    await map.goto(url);
    await map.waitForReady();

    const popupTab = await context.newPage();
    const popup = new PopupPage(popupTab, extensionBaseUrl);
    await popup.goto();

    await popup.waitForPageState("running");
    await popup.addCurrentBookmark();
  });
}
