import { Page } from "./page";

import { fixGameHomeLinks } from "@/common/mapgenie";

import mapgenieService from "@/services/mapgenie.service";

export class GameHomePage extends Page {
  private readonly mapgenie = mapgenieService.use();

  public async unlockProMaps() {
    await fixGameHomeLinks(this.mapgenie);
  }

  public async start() {
    try {
      await this.unlockProMaps();
    } catch (error) {
      logger.warn("Could not refresh pro map links.", error);
    }
  }

  public async info(): Promise<Record<string, any>> {
    return {};
  }
}
