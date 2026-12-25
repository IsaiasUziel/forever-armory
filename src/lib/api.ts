import type { TopSearch } from '../../shared/types';

/** Codes the client adds to the server's own. */
export type ClientErrorCode = 'TIMEOUT' | 'NETWORK' | 'UNKNOWN';

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public retryAfterSeconds?: number,
    public limit?: string,
    public suggestions: TopSearch[] = [],
  ) {
    super(message);
  }
}

export interface ApiResult<T> {
  data: T;
  headers: Headers;
}

export async function request<T>(
  path: string,
  options?: RequestInit,
  timeoutMs = 25000,
): Promise<ApiResult<T>> {
  // A dropped connection (for example a dev server restarting mid-request)
  // otherwise leaves the UI waiting forever: fetch has no default timeout.
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options?.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(path, { ...options, signal });
    // The edge firewall and platform errors answer with plain text, not JSON.
    data = await response.json().catch((cause: unknown) => {
      if (signal.aborted) throw cause;
      return null;
    });
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw timeout.aborted
      ? new ApiError('TIMEOUT', 'Timed out')
      : new ApiError('NETWORK', 'Network error');
  }
  if (!response.ok || data === null) {
    const body = (data ?? {}) as {
      code?: string;
      error?: string;
      retryAfterSeconds?: number;
      limit?: string;
      suggestions?: TopSearch[];
    };
    const retryAfter =
      body.retryAfterSeconds ?? Number(response.headers.get('retry-after'));
    throw new ApiError(
      body.code ?? (response.status === 429 ? 'RATE_LIMITED' : 'UNKNOWN'),
      body.error ?? '',
      retryAfter > 0 ? retryAfter : undefined,
      body.limit,
      body.suggestions,
    );
  }
  return { data: data as T, headers: response.headers };
}
