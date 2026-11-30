import { ZentaoError } from '../misc/errors.js';
import type { WriteOutcome } from '../types/response.js';
import { isRecord } from '../utils/object.js';

export interface WriteAttempt {
  phase?: 'preparing' | 'before-hook' | 'custom' | 'dispatching' | 'received';
  outcome?: WriteOutcome;
  /** A strict JSON action consumes its Response after client.fetch has returned the headers. */
  responseBodyError?: (cause: unknown) => ZentaoError;
}

// Associate only the primary transport's fresh options with this write. A shared
// client, a prefetch or an attachment request can run concurrently with it.
const writeAttempts = new WeakMap<object, WriteAttempt>();

// These HTTP responses explicitly reject the request. A 408 or 5xx can follow a successful save.
const rejectionStatuses = new Set([400, 401, 403, 404, 405, 409, 412, 413, 415, 422, 429]);

export function trackWrite<T extends object>(options: T, write: WriteAttempt | undefined): T {
  if (write) writeAttempts.set(options, write);
  return options;
}

export function getWriteAttempt(options: object): WriteAttempt | undefined {
  return writeAttempts.get(options);
}

export function isWriteRejectionStatus(status: number): boolean {
  return rejectionStatuses.has(status);
}

export function classifyWriteError(phase: WriteAttempt['phase'], error: unknown): WriteOutcome {
  if (phase === 'preparing' || phase === 'before-hook') return 'not-sent';
  if (phase === 'dispatching' && error instanceof ZentaoError) {
    if (error.code === 'E_API_FAILED') return 'rejected';
    if (error.code === 'E_HTTP_ERROR' && isRecord(error.details) && isWriteRejectionStatus(Number(error.details.status))) return 'rejected';
  }
  return 'unknown';
}
