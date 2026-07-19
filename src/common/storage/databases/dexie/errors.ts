export type StorageErrorCode =
  | "quota"
  | "aborted"
  | "closed"
  | "blocked"
  | "unknown";

export class StorageOperationError extends Error {
  public constructor(
    public readonly code: StorageErrorCode,
    message: string,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = "StorageOperationError";
  }
}

const getErrorName = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "name" in error &&
  typeof error.name === "string"
    ? error.name
    : "";

export const isSafeOpenRetryError = (error: unknown) =>
  ["DatabaseClosedError", "InvalidStateError", "UnknownError"].includes(
    getErrorName(error)
  );

export const normalizeStorageError = (
  error: unknown,
  operation: string
): Error => {
  if (error instanceof StorageOperationError) return error;

  const name = getErrorName(error);
  if (name === "QuotaExceededError") {
    return new StorageOperationError(
      "quota",
      `Browser storage is full while ${operation}. Export a backup, free storage, and retry.`,
      { cause: error }
    );
  }
  if (name === "AbortError" || name === "TransactionInactiveError") {
    return new StorageOperationError(
      "aborted",
      `Storage transaction was interrupted while ${operation}. No partial transaction was saved. Retry the action.`,
      { cause: error }
    );
  }
  if (name === "DatabaseClosedError" || name === "InvalidStateError") {
    return new StorageOperationError(
      "closed",
      `Storage connection closed while ${operation}. Reload the page and retry.`,
      { cause: error }
    );
  }
  if (name === "OpenFailedError" || name === "VersionError") {
    return new StorageOperationError(
      "blocked",
      `Storage could not open while ${operation}. Close other extension tabs, reload, and retry.`,
      { cause: error }
    );
  }
  return error instanceof Error
    ? error
    : new StorageOperationError(
        "unknown",
        `Storage failed while ${operation}. Reload the page and retry.`,
        { cause: error }
      );
};
