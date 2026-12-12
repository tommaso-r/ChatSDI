import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';
import { FicClient } from '../src/client/fic-client.js';
import { ConfirmationManager } from '../src/security/confirmation.js';
import { createFicMcpServer } from '../src/server.js';

async function setupMcpPair(options: {
  readOnly?: boolean;
  defaultCompanyId?: number;
  fetchImpl: typeof fetch;
}) {
  const ficClient = new FicClient({
    accessToken: 'a/test-token',
    defaultCompanyId: options.defaultCompanyId,
    readOnly: options.readOnly ?? false,
    fetchImpl: options.fetchImpl,
  });
  const confirmations = new ConfirmationManager('test-confirmation-secret-123456', 300);
  const server = createFicMcpServer({
    client: ficClient,
    confirmations,
    readOnly: options.readOnly ?? false,
  });

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '1.0.0' });

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  return {
    client,
    server,
    async close() {
      await Promise.all([client.close(), server.close()]);
    },
  };
}

function parseToolText(result: Awaited<ReturnType<Client['callTool']>>): Record<string, unknown> {
  const first = (result.content as Array<{ type: string; text?: string }>)[0];
  return JSON.parse(first?.text ?? '{}') as Record<string, unknown>;
}

describe('Fatture in Cloud MCP Server (InMemoryTransport)', () => {
  it('hides all mutating tools when FIC_READ_ONLY=true', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const pair = await setupMcpPair({ readOnly: true, defaultCompanyId: 10, fetchImpl: fetchMock });

    try {
      const { tools } = await pair.client.listTools();
      const names = tools.map((t) => t.name);

      expect(names).toContain('fic_list_user_companies');
      expect(names).toContain('fic_list_issued_documents');
      expect(names).toContain('fic_verify_einvoice_xml');
      expect(names).toContain('fic_calculate_issued_document_totals');

      expect(names).not.toContain('fic_create_issued_document');
      expect(names).not.toContain('fic_delete_issued_document');
      expect(names).not.toContain('fic_send_einvoice_to_sdi');
      expect(names).not.toContain('fic_create_client');
      expect(names).not.toContain('fic_delete_client');
    } finally {
      await pair.close();
    }
  });

  it('enforces two-step confirmation for real SDI transmission while allowing dry_run', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () =>
      new Response(JSON.stringify({ data: { name: 'IT01234567890_00001.xml', date: '2026-12-12' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const pair = await setupMcpPair({ readOnly: false, defaultCompanyId: 77, fetchImpl: fetchMock });

    try {
      // 1. dry_run executes immediately without confirmation token
      const dryRunRes = await pair.client.callTool({
        name: 'fic_send_einvoice_to_sdi',
        arguments: { document_id: 901, dry_run: true },
      });
      expect(dryRunRes.isError).toBeFalsy();
      const dryPayload = parseToolText(dryRunRes);
      expect(dryPayload.dry_run).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
        options: { dry_run: true },
      });

      // 2. Real SDI send without confirmation returns challenge and does NOT call upstream API
      const step1 = await pair.client.callTool({
        name: 'fic_send_einvoice_to_sdi',
        arguments: { document_id: 901, dry_run: false },
      });
      expect(step1.isError).toBeFalsy();
      const challenge = parseToolText(step1);
      expect(challenge.requires_confirmation).toBe(true);
      expect(typeof challenge.confirmation_token).toBe('string');
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // 3. Re-invoking with confirm=true and valid confirmation_token executes SDI send
      const step2 = await pair.client.callTool({
        name: 'fic_send_einvoice_to_sdi',
        arguments: {
          document_id: 901,
          dry_run: false,
          confirm: true,
          confirmation_token: String(challenge.confirmation_token),
        },
      });
      expect(step2.isError).toBeFalsy();
      const sentPayload = parseToolText(step2);
      expect(sentPayload.ok).toBe(true);
      expect(sentPayload.dry_run).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      // 4. Replaying the same token returns a structured CONFIRMATION_INVALID error
      const replay = await pair.client.callTool({
        name: 'fic_send_einvoice_to_sdi',
        arguments: {
          document_id: 901,
          dry_run: false,
          confirm: true,
          confirmation_token: String(challenge.confirmation_token),
        },
      });
      expect(replay.isError).toBe(true);
      const replayErr = parseToolText(replay);
      expect((replayErr.error as Record<string, unknown>).code).toBe('CONFIRMATION_INVALID');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      await pair.close();
    }
  });

  it('returns structured MISSING_COMPANY_ID error when company_id is not configured or passed', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const pair = await setupMcpPair({ readOnly: false, fetchImpl: fetchMock });

    try {
      const res = await pair.client.callTool({
        name: 'fic_list_clients',
        arguments: {},
      });
      expect(res.isError).toBe(true);
      const payload = parseToolText(res);
      expect((payload.error as Record<string, unknown>).code).toBe('MISSING_COMPANY_ID');
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      await pair.close();
    }
  });

  it('requires confirmation before deleting an issued document', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const pair = await setupMcpPair({ readOnly: false, defaultCompanyId: 12, fetchImpl: fetchMock });

    try {
      const challengeRes = await pair.client.callTool({
        name: 'fic_delete_issued_document',
        arguments: { document_id: 300 },
      });
      const challenge = parseToolText(challengeRes);
      expect(challenge.requires_confirmation).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();

      const deleteRes = await pair.client.callTool({
        name: 'fic_delete_issued_document',
        arguments: {
          document_id: 300,
          confirm: true,
          confirmation_token: String(challenge.confirmation_token),
        },
      });
      expect(deleteRes.isError).toBeFalsy();
      expect(parseToolText(deleteRes).deleted).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
        'https://api-v2.fattureincloud.it/c/12/issued_documents/300',
      );
      expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('DELETE');
    } finally {
      await pair.close();
    }
  });
});
