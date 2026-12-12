import {
  McpAppError,
  mapHttpStatusToErrorCode,
  type RateLimitInfo,
} from '../errors.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';

export interface FicClientOptions {
  accessToken: string;
  baseUrl?: string;
  defaultCompanyId?: number;
  timeoutMs?: number;
  readOnly?: boolean;
  fetchImpl?: typeof fetch;
}

export interface FicRequestOptions {
  method: HttpMethod;
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /**
   * Explicitly marks a non-GET endpoint as side-effect-free (e.g. pure totals
   * calculation `POST /c/{company_id}/issued_documents/totals`) so it remains
   * callable in read-only mode.
   */
  readOnlySafe?: boolean;
  /**
   * Expected response format. Defaults to 'json'. Use 'text' for XML downloads.
   */
  responseType?: 'json' | 'text';
}

export interface FicResponse<T = unknown> {
  data: T;
  rateLimit?: RateLimitInfo;
}

function parseIntHeader(headers: Headers, name: string): number | undefined {
  const raw = headers.get(name);
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function extractRateLimit(headers: Headers): RateLimitInfo | undefined {
  const info: RateLimitInfo = {};
  const hourlyRemaining = parseIntHeader(headers, 'RateLimit-HourlyRemaining');
  const hourlyLimit = parseIntHeader(headers, 'RateLimit-HourlyLimit');
  const monthlyRemaining = parseIntHeader(headers, 'RateLimit-MonthlyRemaining');
  const monthlyLimit = parseIntHeader(headers, 'RateLimit-MonthlyLimit');

  if (hourlyRemaining !== undefined) info.hourlyRemaining = hourlyRemaining;
  if (hourlyLimit !== undefined) info.hourlyLimit = hourlyLimit;
  if (monthlyRemaining !== undefined) info.monthlyRemaining = monthlyRemaining;
  if (monthlyLimit !== undefined) info.monthlyLimit = monthlyLimit;

  return Object.keys(info).length > 0 ? info : undefined;
}

export class FicClient {
  public readonly readOnly: boolean;
  public readonly defaultCompanyId?: number;
  private readonly accessToken: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: FicClientOptions) {
    if (!options.accessToken) {
      throw new Error('FicClient requires a non-empty accessToken.');
    }
    this.accessToken = options.accessToken;
    this.baseUrl = (options.baseUrl ?? 'https://api-v2.fattureincloud.it').replace(/\/+$/, '');
    this.defaultCompanyId = options.defaultCompanyId;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.readOnly = options.readOnly ?? false;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  resolveCompanyId(companyId?: number): number {
    const resolved = companyId ?? this.defaultCompanyId;
    if (resolved === undefined) {
      throw new McpAppError({
        code: 'MISSING_COMPANY_ID',
        message:
          'company_id is required. Pass company_id in the tool arguments or set FIC_COMPANY_ID in the environment. Use fic_list_user_companies to discover available company IDs.',
      });
    }
    return resolved;
  }

  async request<T = unknown>(options: FicRequestOptions): Promise<FicResponse<T>> {
    if (this.readOnly && options.method !== 'GET' && !options.readOnlySafe) {
      throw new McpAppError({
        code: 'READ_ONLY_MODE',
        message: `Operation blocked: server is running in read-only mode (FIC_READ_ONLY=true) and cannot execute ${options.method} ${options.path}.`,
      });
    }

    const url = new URL(`${this.baseUrl}${options.path}`);
    if (options.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined && value !== '') {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.accessToken}`,
      Accept: options.responseType === 'text' ? 'application/xml, text/xml, text/plain, */*' : 'application/json',
    };

    let bodyStr: string | undefined;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      bodyStr = JSON.stringify(options.body);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(url.toString(), {
          method: options.method,
          headers,
          body: bodyStr,
          signal: controller.signal,
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw new McpAppError({
            code: 'FIC_TIMEOUT',
            message: `Fatture in Cloud API request timed out after ${this.timeoutMs}ms (${options.method} ${options.path}).`,
            cause: err,
          });
        }
        throw new McpAppError({
          code: 'FIC_NETWORK_ERROR',
          message: `Network error calling Fatture in Cloud API (${options.method} ${options.path}): ${err instanceof Error ? err.message : String(err)}`,
          cause: err,
        });
      }

      const rateLimit = extractRateLimit(response.headers);
      const retryAfterSeconds = parseIntHeader(response.headers, 'Retry-After');

      const readBodyText = async (): Promise<string> => {
        try {
          return await response.text();
        } catch (err) {
          if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
            throw new McpAppError({
              code: 'FIC_TIMEOUT',
              message: `Fatture in Cloud API request timed out after ${this.timeoutMs}ms (${options.method} ${options.path}).`,
              cause: err,
            });
          }
          throw new McpAppError({
            code: 'FIC_NETWORK_ERROR',
            message: `Network error reading Fatture in Cloud API response (${options.method} ${options.path}): ${err instanceof Error ? err.message : String(err)}`,
            cause: err,
          });
        }
      };

      if (!response.ok) {
        const rawText = await readBodyText().catch((err) => {
          if (err instanceof McpAppError && err.code === 'FIC_TIMEOUT') {
            throw err;
          }
          return '';
        });
        let parsed: Record<string, unknown> | undefined;
        try {
          parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : undefined;
        } catch {
          parsed = undefined;
        }

        const apiError = parsed?.error as Record<string, unknown> | string | undefined;
        const message =
          (typeof apiError === 'object' && apiError !== null && typeof apiError.message === 'string'
            ? apiError.message
            : undefined) ??
          (typeof parsed?.error_description === 'string' ? parsed.error_description : undefined) ??
          (typeof apiError === 'string' ? apiError : undefined) ??
          (rawText || `Fatture in Cloud API error (HTTP ${response.status}).`);

        const validationResult =
          typeof apiError === 'object' && apiError !== null && 'validation_result' in apiError
            ? apiError.validation_result
            : undefined;

        throw new McpAppError({
          code: mapHttpStatusToErrorCode(response.status),
          status: response.status,
          message,
          validationResult,
          extra: parsed?.extra,
          retryAfterSeconds,
          rateLimit,
        });
      }

      if (response.status === 204) {
        return { data: { deleted: true } as T, rateLimit };
      }

      const contentType = response.headers.get('content-type') ?? '';
      if (options.responseType === 'text' || contentType.includes('xml') || contentType.includes('text/plain')) {
        const text = await readBodyText();
        return { data: text as T, rateLimit };
      }

      const text = await readBodyText();
      if (!text) {
        return { data: {} as T, rateLimit };
      }

      try {
        return { data: JSON.parse(text) as T, rateLimit };
      } catch {
        return { data: text as T, rateLimit };
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
