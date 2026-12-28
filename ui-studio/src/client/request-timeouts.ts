export const DEFAULT_TOKEN_RESOLVE_TIMEOUT_MS = 15_000;
export const DEFAULT_RESPONSE_HEADERS_TIMEOUT_MS = 30_000;
export const DEFAULT_SSE_IDLE_TIMEOUT_MS = 90_000;

export function createRequestTimeoutError(message: string): Error {
  const err = new Error(message);
  err.name = "TimeoutError";
  return err;
}

export function createCallerAbortError(
  message = "Request was aborted."
): Error {
  const err = new Error(message);
  err.name = "AbortError";
  return err;
}

export function isRequestTimeoutError(err: unknown): boolean {
  return err instanceof Error && err.name === "TimeoutError";
}

export function resolvePositiveTimeoutMs(
  configured: number | undefined,
  fallback: number
): number {
  if (typeof configured !== "number" || !Number.isFinite(configured)) {
    return fallback;
  }
  return configured > 0 ? configured : 0;
}

/**
 * Races an async operation against an optional timeout and an optional
 * `AbortSignal`, guaranteeing timers and listeners are always cleaned up.
 */
export async function racePromiseWithSignalAndTimeout<T>(
  promise: Promise<T>,
  options: {
    timeoutMs: number;
    timeoutMessage: string;
    signal?: AbortSignal;
    abortErrorFactory?: () => Error;
  }
): Promise<T> {
  const { timeoutMs, timeoutMessage, signal, abortErrorFactory } = options;
  const makeAbortError = () =>
    abortErrorFactory ? abortErrorFactory() : createCallerAbortError();

  if (signal?.aborted) {
    throw makeAbortError();
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      signal?.removeEventListener("abort", onAbort);
    };

    const finishResolve = (value: T) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onAbort = () => finishReject(makeAbortError());

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        finishReject(createRequestTimeoutError(timeoutMessage));
      }, timeoutMs);
    }

    signal?.addEventListener("abort", onAbort, { once: true });
    promise.then(finishResolve, finishReject);
  });
}

export interface ResponseHeadersTimeoutGuard {
  signal: AbortSignal;
  didTimeout: () => boolean;
  disarmTimeout: () => void;
  cleanup: () => void;
}

/**
 * Wraps an `AbortSignal` with a response-headers timeout that can be disarmed
 * once HTTP headers arrive while keeping parent abort propagation active for
 * streaming response bodies.
 */
export function createResponseHeadersTimeoutGuard(
  timeoutMs: number,
  timeoutMessage: string,
  parentSignal?: AbortSignal
): ResponseHeadersTimeoutGuard {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const onParentAbort = () => {
    if (controller.signal.aborted) return;
    if (parentSignal?.reason !== undefined) {
      controller.abort(parentSignal.reason);
    } else {
      controller.abort();
    }
  };

  if (parentSignal?.aborted) {
    onParentAbort();
  } else {
    parentSignal?.addEventListener("abort", onParentAbort, { once: true });
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        if (controller.signal.aborted) return;
        timedOut = true;
        controller.abort(createRequestTimeoutError(timeoutMessage));
      }, timeoutMs);
    }
  }

  const disarmTimeout = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const cleanup = () => {
    disarmTimeout();
    parentSignal?.removeEventListener("abort", onParentAbort);
  };

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    disarmTimeout,
    cleanup,
  };
}
