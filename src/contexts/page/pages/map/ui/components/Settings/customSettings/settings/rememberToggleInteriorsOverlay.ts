import { CustomSetting, type StorageEntry } from "../customSetting";

export class RememberToggleInteriorsOverlaySetting extends CustomSetting {
  public readonly label = "Remember Interiors Overlay";

  private setting!: StorageEntry<boolean>;
  private original?: MG.MapManager["setImageOverlaysVisible"];
  private replacement?: MG.MapManager["setImageOverlaysVisible"];

  public get enabled() {
    return this.setting.value !== null;
  }

  public get applicable(): boolean {
    return $("#toggle-image-overlays").length > 0;
  }

  private interceptToggleImageOverlays() {
    const manager = window.mapManager!;
    this.original = manager.setImageOverlaysVisible;
    this.replacement = (visible: boolean) => {
      this.original!.call(manager, visible);

      if (this.enabled) {
        this.setting.value = !visible;
      }
    };
    manager.setImageOverlaysVisible = this.replacement;
  }

  private isInteriorsDisabled(): boolean {
    return $("#toggle-image-overlays").hasClass("disabled");
  }

  private setInteriorsOverlayActive(active: boolean) {
    $("#toggle-image-overlays").toggleClass("disabled", !active);
    window.mapManager!.setImageOverlaysVisible(active);
  }

  public async load() {
    const storedValue = this.setting.value;
    if (storedValue !== null) {
      this.setInteriorsOverlayActive(!storedValue);
    }
  }

  public async init() {
    const gameId = await this.waitForGameId();

    this.setting = this.StorageEntry.get<boolean>(
      ["game", gameId],
      "interiors_overlay_disabled"
    );

    await this.waitForMapManager();
    this.interceptToggleImageOverlays();

    await this.waitForMapLoaded();
  }

  protected enable(): void {
    this.setting.value = this.isInteriorsDisabled();
  }

  protected disable(): void {
    this.setting.value = null;
  }

  protected onDispose() {
    const manager = window.mapManager;
    if (manager && manager.setImageOverlaysVisible === this.replacement) {
      manager.setImageOverlaysVisible = this.original!;
    }
  }
}
