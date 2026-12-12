import { describe, expect, it } from 'vitest';
import { McpAppError } from '../src/errors.js';
import { ConfirmationManager } from '../src/security/confirmation.js';

describe('ConfirmationManager', () => {
  const baseCtx = {
    operation: 'fic_send_einvoice_to_sdi',
    companyId: 1001,
    resourceId: 555,
    payload: { withholding_tax_causal: null, dry_run: false },
    impactSummary: 'Transmit e-invoice #555 to SDI.',
  };

  it('issues a challenge when unconfirmed and accepts valid token once', () => {
    const mgr = new ConfirmationManager('test-secret-key-at-least-32-chars', 60);
    const now = 1_700_000_000_000;

    const challenge = mgr.requireConfirmation({}, baseCtx, now);
    expect(challenge).not.toBeNull();
    expect(challenge?.requires_confirmation).toBe(true);
    expect(challenge?.confirmation_token).toBeTruthy();

    // Step 2: valid token succeeds
    const verified = mgr.requireConfirmation(
      { confirm: true, confirmation_token: challenge!.confirmation_token },
      baseCtx,
      now + 5_000,
    );
    expect(verified).toBeNull();

    // Replay of the same token is rejected
    expect(() =>
      mgr.requireConfirmation(
        { confirm: true, confirmation_token: challenge!.confirmation_token },
        baseCtx,
        now + 6_000,
      ),
    ).toThrowError(McpAppError);
  });

  it('rejects expired tokens', () => {
    const mgr = new ConfirmationManager('test-secret-key', 10);
    const now = 1_700_000_000_000;
    const challenge = mgr.issueChallenge(baseCtx, now);

    expect(() =>
      mgr.verifyAndConsume(challenge.confirmation_token, baseCtx, now + 11_000),
    ).toThrow(/expired/i);
  });

  it('rejects token bound to a different document or company', () => {
    const mgr = new ConfirmationManager('test-secret-key', 60);
    const challenge = mgr.issueChallenge(baseCtx);

    expect(() =>
      mgr.verifyAndConsume(challenge.confirmation_token, {
        ...baseCtx,
        resourceId: 999,
      }),
    ).toThrow(/does not match/i);
  });

  it('rejects tampered signature', () => {
    const mgr = new ConfirmationManager('test-secret-key', 60);
    const challenge = mgr.issueChallenge(baseCtx);
    const [encoded] = challenge.confirmation_token.split('.');

    expect(() =>
      mgr.verifyAndConsume(`${encoded}.tampered-signature`, baseCtx),
    ).toThrow(/signature/i);
  });
});
