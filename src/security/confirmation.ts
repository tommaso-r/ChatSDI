import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { McpAppError } from '../errors.js';

export interface ConfirmationContext {
  operation: string;
  companyId: number;
  resourceId: number | string;
  payload?: unknown;
  impactSummary: string;
}

export interface ConfirmationChallenge {
  ok: false;
  requires_confirmation: true;
  operation: string;
  company_id: number;
  resource_id: number | string;
  impact_summary: string;
  confirmation_token: string;
  expires_at: string;
  instructions: string;
}

interface TokenClaims {
  op: string;
  cid: number;
  rid: string;
  ph: string;
  exp: number;
  n: string;
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
}

function hashPayload(payload: unknown): string {
  return createHash('sha256')
    .update(stableJson(payload ?? null))
    .digest('base64url')
    .slice(0, 24);
}

/**
 * Two-step HMAC-signed single-use confirmation guard for irreversible fiscal
 * and destructive operations (e.g. SDI e-invoice transmission, document
 * deletion, external customer email dispatch).
 *
 * Step 1: Call without `confirm: true` + `confirmation_token` -> returns a
 *         short-lived HMAC-signed token bound to the exact operation, company,
 *         resource ID, and payload hash.
 * Step 2: Re-invoke with `confirm: true` and the exact `confirmation_token`
 *         after obtaining explicit user confirmation.
 */
export class ConfirmationManager {
  private readonly secret: string;
  private readonly ttlMs: number;
  private readonly consumedNonces = new Map<string, number>();

  constructor(secret: string, ttlSeconds: number = 300) {
    this.secret = secret;
    this.ttlMs = ttlSeconds * 1000;
  }

  private sign(encodedPayload: string): string {
    return createHmac('sha256', this.secret).update(encodedPayload).digest('base64url');
  }

  private pruneExpiredNonces(now: number): void {
    for (const [nonce, exp] of this.consumedNonces.entries()) {
      if (exp <= now) {
        this.consumedNonces.delete(nonce);
      }
    }
  }

  issueChallenge(ctx: ConfirmationContext, now: number = Date.now()): ConfirmationChallenge {
    const exp = now + this.ttlMs;
    const claims: TokenClaims = {
      op: ctx.operation,
      cid: ctx.companyId,
      rid: String(ctx.resourceId),
      ph: hashPayload(ctx.payload),
      exp,
      n: randomBytes(12).toString('base64url'),
    };
    const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
    const signature = this.sign(encoded);
    const token = `${encoded}.${signature}`;

    return {
      ok: false,
      requires_confirmation: true,
      operation: ctx.operation,
      company_id: ctx.companyId,
      resource_id: ctx.resourceId,
      impact_summary: ctx.impactSummary,
      confirmation_token: token,
      expires_at: new Date(exp).toISOString(),
      instructions:
        'This is an irreversible operation. Ask the user for explicit confirmation, then re-invoke this exact tool with confirm=true and the provided confirmation_token.',
    };
  }

  verifyAndConsume(
    token: string,
    ctx: ConfirmationContext,
    now: number = Date.now(),
  ): void {
    this.pruneExpiredNonces(now);

    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new McpAppError({
        code: 'CONFIRMATION_INVALID',
        message: 'Malformed confirmation_token. Request a fresh confirmation challenge first.',
      });
    }

    const [encoded, providedSig] = parts;
    const expectedSig = this.sign(encoded);
    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');

    if (
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw new McpAppError({
        code: 'CONFIRMATION_INVALID',
        message: 'Invalid confirmation_token signature.',
      });
    }

    let claims: TokenClaims;
    try {
      claims = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenClaims;
    } catch {
      throw new McpAppError({
        code: 'CONFIRMATION_INVALID',
        message: 'Unreadable confirmation_token payload.',
      });
    }

    if (claims.exp <= now) {
      throw new McpAppError({
        code: 'CONFIRMATION_INVALID',
        message: 'confirmation_token has expired. Request a new confirmation challenge.',
      });
    }

    if (this.consumedNonces.has(claims.n)) {
      throw new McpAppError({
        code: 'CONFIRMATION_INVALID',
        message: 'confirmation_token has already been used. Request a new confirmation challenge.',
      });
    }

    const expectedPayloadHash = hashPayload(ctx.payload);
    if (
      claims.op !== ctx.operation ||
      claims.cid !== ctx.companyId ||
      claims.rid !== String(ctx.resourceId) ||
      claims.ph !== expectedPayloadHash
    ) {
      throw new McpAppError({
        code: 'CONFIRMATION_INVALID',
        message:
          'confirmation_token does not match the requested operation, company_id, resource ID, or parameters.',
      });
    }

    this.consumedNonces.set(claims.n, claims.exp);
  }

  /**
   * Returns a ConfirmationChallenge when explicit confirmation has not yet been
   * provided, or `null` once a valid confirmation token is verified and consumed.
   */
  requireConfirmation(
    input: { confirm?: boolean; confirmation_token?: string },
    ctx: ConfirmationContext,
    now: number = Date.now(),
  ): ConfirmationChallenge | null {
    if (input.confirm === true && input.confirmation_token) {
      this.verifyAndConsume(input.confirmation_token, ctx, now);
      return null;
    }
    return this.issueChallenge(ctx, now);
  }
}
