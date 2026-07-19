import type { HealthState } from "@/common/diagnostics";

export interface PageHealth {
  clientKey: HealthState;
  interceptor: HealthState;
}

export abstract class Page {
  private readonly abortController = new AbortController();

  protected get signal() {
    return this.abortController.signal;
  }

  protected assertActive() {
    this.signal.throwIfAborted();
  }

  public abstract start(): void | Promise<void>;

  public abstract info(): Record<string, any> | Promise<Record<string, any>>;

  public health(): PageHealth {
    return {
      clientKey: "unavailable",
      interceptor: "unavailable",
    };
  }

  public dataScope():
    | { mapId: number | null; locationIds: number[] }
    | Promise<{ mapId: number | null; locationIds: number[] }> {
    return {
      mapId: window.mapData?.map.id ?? null,
      locationIds: (window.mapData?.locations ?? []).map(
        (location) => location.id
      ),
    };
  }

  public stop(): void | Promise<void> {
    this.abortController.abort();
  }

  public reconnect(): void | Promise<void> {}
}
