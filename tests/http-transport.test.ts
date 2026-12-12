import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { describe, expect, it, vi } from 'vitest';
import { FicClient } from '../src/client/fic-client.js';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/logger.js';
import { ConfirmationManager } from '../src/security/confirmation.js';
import { createHttpMcpServer } from '../src/transports/http.js';

async function startTestHttpServer(sessionMode: 'stateless' | 'stateful') {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      JSON.stringify({
        data: { companies: [{ id: 101, name: 'Yacon S.r.l.' }] },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ),
  );

  const config = loadConfig({
    FIC_ACCESS_TOKEN: 'a/test-token',
    MCP_TRANSPORT: 'http',
    MCP_HTTP_HOST: '127.0.0.1',
    MCP_HTTP_PORT: '3000',
    MCP_HTTP_AUTH_TOKEN: 'http-secret-token',
    MCP_HTTP_ALLOWED_ORIGINS: 'https://allowed.example.com',
    MCP_HTTP_SESSION_MODE: sessionMode,
    LOG_LEVEL: 'error',
  });

  const ficClient = new FicClient({
    accessToken: config.ficAccessToken,
    fetchImpl: fetchMock,
  });
  const confirmations = new ConfirmationManager(config.confirmationSecret, 300);
  const handle = createHttpMcpServer(
    config,
    { client: ficClient, confirmations, readOnly: config.readOnly },
    createLogger('error'),
  );

  await new Promise<void>((resolve) => {
    handle.server.listen(0, '127.0.0.1', () => resolve());
  });

  const port = (handle.server.address() as AddressInfo).port;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    fetchMock,
    close: () => handle.close(),
  };
}

describe('Streamable HTTP transport', () => {
  it('serves /healthz and enforces Bearer auth and Origin checks', async () => {
    const srv = await startTestHttpServer('stateless');
    try {
      const health = await fetch(`${srv.baseUrl}/healthz`);
      expect(health.status).toBe(200);
      const healthJson = (await health.json()) as Record<string, unknown>;
      expect(healthJson.status).toBe('ok');
      expect(healthJson.transport).toBe('streamable-http');

      // Missing auth token -> 401
      const unauth = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'initialize', id: 1, params: {} }),
      });
      expect(unauth.status).toBe(401);

      // Disallowed Origin -> 403
      const badOrigin = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer http-secret-token',
          Origin: 'https://evil.example.com',
        },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'initialize', id: 1, params: {} }),
      });
      expect(badOrigin.status).toBe(403);
    } finally {
      await srv.close();
    }
  });

  it.each(['stateless', 'stateful'] as const)(
    'completes full MCP client handshake and tool call in %s mode',
    async (mode) => {
      const srv = await startTestHttpServer(mode);
      const transport = new StreamableHTTPClientTransport(new URL(`${srv.baseUrl}/mcp`), {
        requestInit: {
          headers: {
            Authorization: 'Bearer http-secret-token',
          },
        },
      });
      const client = new Client({ name: 'http-test-client', version: '1.0.0' });

      try {
        await client.connect(transport);

        const { tools } = await client.listTools();
        expect(tools.length).toBeGreaterThan(25);
        expect(tools.some((t) => t.name === 'fic_list_user_companies')).toBe(true);

        const result = await client.callTool({
          name: 'fic_list_user_companies',
          arguments: {},
        });
        expect(result.isError).toBeFalsy();
        const text = (result.content as Array<{ text?: string }>)[0]?.text ?? '';
        expect(text).toContain('Yacon S.r.l.');
        expect(srv.fetchMock).toHaveBeenCalledTimes(1);
      } finally {
        await client.close();
        await srv.close();
      }
    },
  );
});
