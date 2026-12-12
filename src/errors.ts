import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { ZodError } from 'zod';

export type McpErrorCode =
  | 'VALIDATION_ERROR'
  | 'MISSING_COMPANY_ID'
  | 'READ_ONLY_MODE'
  | 'CONFIRMATION_INVALID'
  | 'FIC_BAD_REQUEST'
  | 'FIC_UNAUTHORIZED'
  | 'FIC_FORBIDDEN'
  | 'FIC_NOT_FOUND'
  | 'FIC_CONFLICT'
  | 'FIC_VALIDATION_ERROR'
  | 'FIC_RATE_LIMITED'
  | 'FIC_SERVER_ERROR'
  | 'FIC_NETWORK_ERROR'
  | 'FIC_TIMEOUT'
  | 'INTERNAL_ERROR';

export interface RateLimitInfo {
  hourlyRemaining?: number;
  hourlyLimit?: number;
  monthlyRemaining?: number;
  monthlyLimit?: number;
}

export interface StructuredErrorPayload {
  ok: false;
  error: {
    code: McpErrorCode;
    message: string;
    status?: number;
    validation_result?: unknown;
    extra?: unknown;
    retry_after_seconds?: number;
    rate_limit?: RateLimitInfo;
  };
}

export class McpAppError extends Error {
  public readonly code: McpErrorCode;
  public readonly status?: number;
  public readonly validationResult?: unknown;
  public readonly extra?: unknown;
  public readonly retryAfterSeconds?: number;
  public readonly rateLimit?: RateLimitInfo;

  constructor(options: {
    code: McpErrorCode;
    message: string;
    status?: number;
    validationResult?: unknown;
    extra?: unknown;
    retryAfterSeconds?: number;
    rateLimit?: RateLimitInfo;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = 'McpAppError';
    this.code = options.code;
    this.status = options.status;
    this.validationResult = options.validationResult;
    this.extra = options.extra;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.rateLimit = options.rateLimit;
  }

  toPayload(): StructuredErrorPayload {
    const error: StructuredErrorPayload['error'] = {
      code: this.code,
      message: this.message,
    };
    if (this.status !== undefined) error.status = this.status;
    if (this.validationResult !== undefined) error.validation_result = this.validationResult;
    if (this.extra !== undefined) error.extra = this.extra;
    if (this.retryAfterSeconds !== undefined) error.retry_after_seconds = this.retryAfterSeconds;
    if (this.rateLimit && Object.keys(this.rateLimit).length > 0) {
      error.rate_limit = this.rateLimit;
    }
    return { ok: false, error };
  }
}

export function mapHttpStatusToErrorCode(status: number): McpErrorCode {
  switch (status) {
    case 400:
      return 'FIC_BAD_REQUEST';
    case 401:
      return 'FIC_UNAUTHORIZED';
    case 403:
      return 'FIC_FORBIDDEN';
    case 404:
      return 'FIC_NOT_FOUND';
    case 409:
      return 'FIC_CONFLICT';
    case 422:
      return 'FIC_VALIDATION_ERROR';
    case 429:
      return 'FIC_RATE_LIMITED';
    default:
      return status >= 500 ? 'FIC_SERVER_ERROR' : 'FIC_BAD_REQUEST';
  }
}

export function normalizeError(err: unknown): StructuredErrorPayload {
  if (err instanceof McpAppError) {
    return err.toPayload();
  }
  if (err instanceof ZodError) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid tool input parameters.',
        validation_result: err.flatten(),
      },
    };
  }
  if (err instanceof Error) {
    return {
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: err.message,
      },
    };
  }
  return {
    ok: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
    },
  };
}

export function toolSuccess(data: unknown): CallToolResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function toolError(err: unknown): CallToolResult {
  const payload = normalizeError(err);
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}
