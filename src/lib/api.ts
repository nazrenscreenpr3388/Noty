import type {LectureDefinition, LectureSection, NoteLanguagePref} from '../types/lecture';

export interface RetryInfo {
  attempt: number;
  maxAttempts: number;
  delayMs: number;
  status?: number;
}

export interface RetryOptions {
  maxRetries?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  backoffMultiplier?: number;
  retryStatuses?: number[];
  signal?: AbortSignal;
  onRetry?: (info: RetryInfo) => void;
}

export interface ProcessLectureRequest {
  audioBase64?: string;
  mimeType?: string;
  existingTranscript?: string;
  noteLanguage?: NoteLanguagePref;
  lectureTitle?: string;
}

export interface ProcessLectureResponse {
  transcript: string;
  suggestedTitle: string;
  primaryLanguage: string;
  detectedLanguages: string[];
  summary: string;
  keyPoints: string[];
  sections: LectureSection[];
  definitions: LectureDefinition[];
  actionItems: string[];
}

export class ApiRequestError extends Error {
  status: number;
  attempts: number;

  constructor(message: string, status: number, attempts: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.attempts = attempts;
  }
}

const DEFAULT_RETRY_STATUSES = [503, 502, 504, 429];

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

function computeBackoffDelayMs(
  retryIndex: number,
  initialDelayMs: number,
  maxDelayMs: number,
  backoffMultiplier: number,
  retryAfterHeader: string | null,
): number {
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
  if (retryAfterMs !== null) {
    return Math.min(maxDelayMs, Math.max(250, retryAfterMs));
  }
  const base = initialDelayMs * Math.pow(backoffMultiplier, retryIndex);
  const capped = Math.min(maxDelayMs, base);
  const jitter = Math.floor(Math.random() * Math.min(500, capped * 0.25));
  return Math.min(maxDelayMs, Math.round(capped + jitter));
}

function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Request aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Request aborted', 'AbortError'));
    };

    signal?.addEventListener('abort', onAbort, {once: true});
  });
}

export async function fetchWithRetry(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: RetryOptions = {},
): Promise<{response: Response; attempts: number}> {
  const maxRetries = options.maxRetries ?? 3;
  const initialDelayMs = options.initialDelayMs ?? 1200;
  const maxDelayMs = options.maxDelayMs ?? 12000;
  const backoffMultiplier = options.backoffMultiplier ?? 2;
  const retryStatuses = options.retryStatuses ?? DEFAULT_RETRY_STATUSES;
  const maxAttempts = maxRetries + 1;
  const signal = options.signal ?? init.signal ?? undefined;

  let lastNetworkError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }

    try {
      const response = await fetch(input, {...init, signal});

      if (!retryStatuses.includes(response.status) || attempt === maxAttempts) {
        return {response, attempts: attempt};
      }

      const delayMs = computeBackoffDelayMs(
        attempt - 1,
        initialDelayMs,
        maxDelayMs,
        backoffMultiplier,
        response.headers.get('Retry-After'),
      );

      options.onRetry?.({
        attempt: attempt + 1,
        maxAttempts,
        delayMs,
        status: response.status,
      });

      await waitWithAbort(delayMs, signal);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }

      lastNetworkError = err;
      const isOnline = typeof navigator === 'undefined' || navigator.onLine;
      if (!isOnline || attempt === maxAttempts) {
        throw err;
      }

      const delayMs = computeBackoffDelayMs(
        attempt - 1,
        initialDelayMs,
        maxDelayMs,
        backoffMultiplier,
        null,
      );

      options.onRetry?.({
        attempt: attempt + 1,
        maxAttempts,
        delayMs,
      });

      await waitWithAbort(delayMs, signal);
    }
  }

  throw lastNetworkError ?? new Error('Network request failed after retries.');
}

export async function apiJsonRequest<T>(
  url: string,
  init: RequestInit = {},
  options: RetryOptions = {},
): Promise<T> {
  const {response, attempts} = await fetchWithRetry(url, init, options);

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const serverMessage =
      payload && typeof payload === 'object' && 'error' in payload && typeof (payload as {error?: unknown}).error === 'string'
        ? (payload as {error: string}).error
        : null;

    const fallbackMessage =
      response.status === 503
        ? 'The service is temporarily experiencing high demand. Your recording is safely stored on this device — please try again shortly or use Offline Summary.'
        : 'Request failed. Please try again.';

    throw new ApiRequestError(serverMessage || fallbackMessage, response.status, attempts);
  }

  return payload as T;
}

export async function processLectureApi(
  body: ProcessLectureRequest,
  options: RetryOptions = {},
): Promise<ProcessLectureResponse> {
  return apiJsonRequest<ProcessLectureResponse>(
    '/api/process-lecture',
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body),
    },
    {
      maxRetries: 3,
      initialDelayMs: 1200,
      maxDelayMs: 12000,
      backoffMultiplier: 2,
      retryStatuses: [503, 502, 504, 429],
      ...options,
    },
  );
}
