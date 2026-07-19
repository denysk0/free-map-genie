import { toDiagnosticMessage } from "@/common/diagnostics";

export interface AsyncFailure {
  message: string;
}

export const createAsyncFailure = (
  error: unknown,
  fallback: string
): AsyncFailure => ({
  message: toDiagnosticMessage(error, fallback),
});
