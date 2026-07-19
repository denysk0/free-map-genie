import { waitForProperty } from "@/common/object";

import { StorageEntry } from "./storageEntry";

export { StorageEntry };

export abstract class CustomSetting {
  public abstract readonly label: string;

  public abstract get enabled(): boolean;

  private _loaded = false;
  private _failed = false;
  private loadedCallbacks = new Set<() => void>();
  private readonly abortController = new AbortController();

  protected StorageEntry = StorageEntry;

  protected abstract enable(): void;
  protected abstract disable(): void;

  public abstract init(): Promise<void> | void;
  public abstract load(): Promise<void> | void;

  public constructor() {
    Promise.resolve()
      .then(async () => {
        this.assertActive();
        await this.withTimeout(
          Promise.resolve().then(() => this.init()),
          10000,
          `Initializing setting "${this.label}"`
        );

        this.assertActive();
        if (this.applicable) {
          await this.withTimeout(
            Promise.resolve().then(() => this.load()),
            5000,
            `Loading setting "${this.label}"`
          );
        }
      })
      .catch((error) => {
        if (this.abortController.signal.aborted) return;
        this._failed = true;
        console.error("Error initializing setting:", error);
      })
      .finally(() => {
        if (!this.abortController.signal.aborted) this.markLoaded();
      });
  }

  public get applicable(): boolean {
    return true;
  }

  public get loaded(): boolean {
    return this._loaded;
  }

  public get failed(): boolean {
    return this._failed;
  }

  public onLoaded(callback: () => void) {
    if (this.abortController.signal.aborted) return () => {};
    if (this._loaded) {
      callback();
    } else {
      this.loadedCallbacks.add(callback);
    }
    return () => this.loadedCallbacks.delete(callback);
  }

  public onChange(enabled: boolean) {
    if (this.abortController.signal.aborted) return;
    if (enabled) {
      this.enable();
    } else {
      this.disable();
    }
  }

  protected async waitForMapManager() {
    return waitForProperty(
      window,
      "mapManager",
      10000,
      this.abortController.signal
    );
  }

  private async waitForMapObject(timeout = 5000) {
    await this.waitForMapManager();

    const deadline = Date.now() + timeout;
    while (!window.mapManager?.map && Date.now() < deadline) {
      this.assertActive();
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }

    return window.mapManager?.map ?? null;
  }

  protected async waitForMapLoaded() {
    const map = await this.waitForMapObject();

    if (!map) {
      logger.warn("MapGenie map object was not available before timeout.");
      return;
    }

    if (typeof map.loaded === "function" && map.loaded()) {
      return;
    }

    if (typeof map.on !== "function") {
      return;
    }

    const loaded = () => resolveLoaded?.();
    let resolveLoaded: (() => void) | undefined;

    try {
      await this.withTimeout(
        new Promise<void>((resolve) => {
          resolveLoaded = resolve;
          map.on("load", loaded);
          map.on("idle", loaded);
        }),
        5000,
        "Waiting for MapGenie map load"
      );
    } catch (error) {
      if (!this.abortController.signal.aborted) {
        logger.warn("Map load event did not arrive before timeout.", error);
      }
    } finally {
      map.off?.("load", loaded);
      map.off?.("idle", loaded);
    }
  }

  protected async waitForStore() {
    return waitForProperty(
      window,
      "store",
      10000,
      this.abortController.signal
    );
  }

  protected get store() {
    return window.store!;
  }

  protected getState() {
    return this.store.getState();
  }

  protected async waitForGameId() {
    await waitForProperty(
      window,
      "game",
      10000,
      this.abortController.signal
    );
    return window.game!.id;
  }

  protected onDispose() {}

  public dispose() {
    if (this.abortController.signal.aborted) return;
    this.abortController.abort();
    this.loadedCallbacks.clear();
    this.onDispose();
  }

  private assertActive() {
    this.abortController.signal.throwIfAborted();
  }

  private markLoaded() {
    this._loaded = true;
    this.loadedCallbacks.forEach((callback) => callback());
    this.loadedCallbacks.clear();
  }

  private async withTimeout<T>(
    promise: Promise<T>,
    timeout: number,
    message: string
  ) {
    this.assertActive();
    let handle: number | undefined;
    let abortHandler: (() => void) | undefined;

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      handle = window.setTimeout(
        () => reject(new Error(`${message} timed out after ${timeout}ms.`)),
        timeout
      );
    });

    const aborted = new Promise<never>((_resolve, reject) => {
      abortHandler = () =>
        reject(this.abortController.signal.reason ?? new Error("Aborted"));
      this.abortController.signal.addEventListener("abort", abortHandler, {
        once: true,
      });
    });

    try {
      return await Promise.race([promise, timeoutPromise, aborted]);
    } finally {
      if (handle !== undefined) {
        window.clearTimeout(handle);
      }
      if (abortHandler) {
        this.abortController.signal.removeEventListener("abort", abortHandler);
      }
    }
  }
}
