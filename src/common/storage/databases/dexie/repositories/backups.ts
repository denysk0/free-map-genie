import { AbstractRepository } from "./abstract";

import type { UserData } from "../../../format";

export type BackupOperation =
  | "schema-upgrade"
  | "migration"
  | "account-import"
  | "file-import"
  | "clear-map"
  | "clear-game"
  | "profile-delete"
  | "restore";

export interface BackupModelV1 {
  id: string;
  createdAt: string;
  operation: BackupOperation;
  userId: number;
  gameIds: number[];
  recordCount: number;
  checksum: string;
  formatVersion: 3;
  schemaVersion: number;
  extensionVersion: string;
  games: Record<string, UserData>;
}

export class BackupsRepositoryV1 extends AbstractRepository<
  BackupModelV1,
  string
> {
  public readonly tableName = "backups";
  public readonly index = "id, createdAt, operation, userId, *gameIds";

  public async list(userId: number) {
    const backups = await this.table.where({ userId }).toArray();
    return backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
