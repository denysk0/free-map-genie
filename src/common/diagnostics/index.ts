export type HealthState =
  | "unavailable"
  | "initializing"
  | "healthy"
  | "degraded"
  | "offline"
  | "failed";

export type HealthComponentId =
  | "pageBridge"
  | "backgroundPort"
  | "database"
  | "activeProfile"
  | "clientKey"
  | "interceptor"
  | "lastRead"
  | "lastWrite"
  | "persistence";

export interface HealthComponent {
  state: HealthState;
  detail: string | null;
  updatedAt: number | null;
}

export interface HealthSnapshot {
  components: Record<HealthComponentId, HealthComponent>;
  overall: HealthState;
  updatedAt: number;
}

export interface DiagnosticIssue {
  at: number;
  source: string;
  message: string;
}

export interface DiagnosticReport {
  createdAt: number;
  health: HealthSnapshot;
  recentIssues: DiagnosticIssue[];
  browser: {
    userAgent: string;
    language: string;
    online: boolean;
  };
  extension: {
    version: string;
  };
  schema: {
    formatVersion: number;
    schemaVersion: number;
  };
  capabilities: {
    share: boolean;
    storageEstimate: boolean;
    storagePersist: boolean;
    storagePersisted: boolean;
  };
}

export const healthComponentIds: HealthComponentId[] = [
  "pageBridge",
  "backgroundPort",
  "database",
  "activeProfile",
  "clientKey",
  "interceptor",
  "lastRead",
  "lastWrite",
  "persistence",
];

const defaultComponent = (): HealthComponent => ({
  state: "unavailable",
  detail: null,
  updatedAt: null,
});

export const createEmptyHealthSnapshot = (): HealthSnapshot => ({
  components: Object.fromEntries(
    healthComponentIds.map((id) => [id, defaultComponent()])
  ) as Record<HealthComponentId, HealthComponent>,
  overall: "unavailable",
  updatedAt: Date.now(),
});

const stateRank: Record<HealthState, number> = {
  unavailable: 0,
  initializing: 1,
  healthy: 2,
  degraded: 3,
  offline: 4,
  failed: 5,
};

export const summarizeHealth = (
  components: Record<HealthComponentId, HealthComponent>
): HealthState => {
  const states = Object.values(components).map((component) => component.state);

  if (states.every((state) => state === "unavailable")) {
    return "unavailable";
  }
  if (states.includes("failed")) return "failed";
  if (states.includes("offline")) return "offline";
  if (states.includes("degraded")) return "degraded";
  if (states.includes("initializing")) return "initializing";
  if (states.every((state) => state === "healthy")) return "healthy";
  return "degraded";
};

export const mergeHealthSnapshots = (
  ...snapshots: Array<HealthSnapshot | null | undefined>
): HealthSnapshot => {
  const merged = createEmptyHealthSnapshot();
  let updatedAt = 0;

  for (const snapshot of snapshots) {
    if (!snapshot) continue;
    updatedAt = Math.max(updatedAt, snapshot.updatedAt);
    for (const id of healthComponentIds) {
      const current = merged.components[id];
      const next = snapshot.components[id];
      if (stateRank[next.state] >= stateRank[current.state]) {
        merged.components[id] = next;
      }
    }
  }

  merged.updatedAt = updatedAt || Date.now();
  merged.overall = summarizeHealth(merged.components);
  return merged;
};

export class HealthRegistry {
  private readonly components = createEmptyHealthSnapshot().components;

  public set(
    id: HealthComponentId,
    state: HealthState,
    detail: string | null = null,
    updatedAt = Date.now()
  ) {
    this.components[id] = {
      state,
      detail,
      updatedAt,
    };
  }

  public snapshot(): HealthSnapshot {
    const components = Object.fromEntries(
      healthComponentIds.map((id) => [id, { ...this.components[id] }])
    ) as Record<HealthComponentId, HealthComponent>;

    return {
      components,
      overall: summarizeHealth(components),
      updatedAt: Math.max(
        Date.now(),
        ...Object.values(components).map((component) => component.updatedAt ?? 0)
      ),
    };
  }
}

const sanitizeTextValue = (value: string) =>
  value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._-]+\b/gi, "Bearer [redacted]")
    .replace(/\b(token|auth|authorization|session|key)=([^&\s]+)/gi, "$1=[redacted]")
    .replace(/\beyJ[A-Za-z0-9._-]+\b/g, "[redacted]")
    .replace(/\b[A-F0-9]{32,}\b/gi, "[redacted]");

export const sanitizeDiagnosticText = (value: unknown) => {
  if (typeof value !== "string") return null;
  const trimmed = sanitizeTextValue(value).trim();
  return trimmed.length > 0 ? trimmed.slice(0, 500) : null;
};

export const toDiagnosticMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error) {
    return sanitizeDiagnosticText(error.message) ?? fallback;
  }
  if (typeof error === "string") {
    return sanitizeDiagnosticText(error) ?? fallback;
  }
  return fallback;
};

export class DiagnosticRingBuffer {
  private readonly items: DiagnosticIssue[] = [];

  public constructor(
    private readonly limit = 50,
    private readonly maxAgeMs = 30 * 60 * 1000
  ) {}

  public push(source: string, message: string, at = Date.now()) {
    const issue = {
      at,
      source: sanitizeDiagnosticText(source) ?? "unknown",
      message: sanitizeDiagnosticText(message) ?? "Unknown error",
    };
    this.cleanup(at);
    this.items.push(issue);
    if (this.items.length > this.limit) {
      this.items.splice(0, this.items.length - this.limit);
    }
  }

  public snapshot(now = Date.now()) {
    this.cleanup(now);
    return this.items.map((item) => ({ ...item }));
  }

  private cleanup(now: number) {
    const cutoff = now - this.maxAgeMs;
    while (this.items.length > 0 && this.items[0].at < cutoff) {
      this.items.shift();
    }
  }
}

const PAGE_HEALTH_TIMEOUT = 2000;

export const resolveOptionalPageHealth = async (
  read: () => Promise<HealthSnapshot>
): Promise<HealthSnapshot> => {
  const unavailable = () => {
    const snapshot = createEmptyHealthSnapshot();
    snapshot.components.pageBridge = {
      state: "unavailable",
      detail: "No supported MapGenie page is connected",
      updatedAt: Date.now(),
    };
    snapshot.updatedAt = Date.now();
    return snapshot;
  };

  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      read(),
      new Promise<HealthSnapshot>((resolve) => {
        timer = setTimeout(() => resolve(unavailable()), PAGE_HEALTH_TIMEOUT);
      }),
    ]);
  } catch {
    return unavailable();
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};
