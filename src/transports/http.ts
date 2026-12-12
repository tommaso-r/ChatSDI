import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { AppConfig } from '../config.js';
import type { Logger } from '../logger.js';
import { verifyHttpRequestSecurity } from '../security/http-auth.js';
import { createFicMcpServer, SERVER_NAME, SERVER_VERSION, type CreateServerDeps } from '../server.js';

const MAX_SESSIONS = 500;
const SESSION_IDLE_MS = 30 * 60_000;

interface StatefulSession {
  transport: StreamableHTTPServerTransport;
  openResponses: number;
  lastActive: number;
}

function sendJson(res: ServerResponse, status: number, body: unknown, extraHeaders?: Record<string, string>): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(payload);
}

function applyCorsHeaders(req: IncomingMessage, res: ServerResponse, allowedOrigins: string[]): void {
  const origin = req.headers.origin;
  if (typeof origin !== 'string' || origin.length === 0) {
    return;
  }
  if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Accept, Authorization, X-MCP-Auth-Token, Mcp-Session-Id, Mcp-Protocol-Version',
    );
    res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
  }
}

async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw Object.assign(new Error(`Request body exceeds limit of ${maxBytes} bytes.`), {
        statusCode: 413,
      });
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return undefined;
  }

  const raw = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw Object.assign(new Error('Invalid JSON request body.'), { statusCode: 400 });
  }
}

export interface HttpMcpServerHandle {
  server: Server;
  close(): Promise<void>;
}

export function createHttpMcpServer(
  config: AppConfig,
  deps: CreateServerDeps,
  logger: Logger,
): HttpMcpServerHandle {
  const sessions = new Map<string, StatefulSession>();

  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - SESSION_IDLE_MS;
    for (const [id, session] of sessions.entries()) {
      if (session.openResponses === 0 && session.lastActive < cutoff) {
        sessions.delete(id);
        void session.transport.close().catch((err) => {
          logger.warn('Failed to close idle MCP HTTP session', {
            sessionId: id,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
    }
  }, 60_000);
  cleanupTimer.unref();

  const handleStateless = async (
    req: IncomingMessage,
    res: ServerResponse,
    parsedBody: unknown,
  ): Promise<void> => {
    if (req.method !== 'POST') {
      sendJson(
        res,
        405,
        {
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Method not allowed in stateless Streamable HTTP mode.' },
          id: null,
        },
        { Allow: 'POST, OPTIONS' },
      );
      return;
    }

    const mcpServer = createFicMcpServer(deps);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on('close', () => {
      void transport.close();
      void mcpServer.close();
    });

    await mcpServer.connect(transport);
    await transport.handleRequest(req, res, parsedBody);
  };

  const handleStateful = async (
    req: IncomingMessage,
    res: ServerResponse,
    parsedBody: unknown,
  ): Promise<void> => {
    const rawSessionId = req.headers['mcp-session-id'];
    const sessionId = typeof rawSessionId === 'string' ? rawSessionId : undefined;
    const existing = sessionId ? sessions.get(sessionId) : undefined;

    if (existing) {
      existing.openResponses += 1;
      res.on('close', () => {
        existing.openResponses = Math.max(0, existing.openResponses - 1);
        existing.lastActive = Date.now();
      });
      await existing.transport.handleRequest(req, res, parsedBody);
      return;
    }

    if (!sessionId && req.method === 'POST' && isInitializeRequest(parsedBody)) {
      if (sessions.size >= MAX_SESSIONS) {
        sendJson(res, 503, {
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Too many active MCP sessions.' },
          id: null,
        });
        return;
      }

      const mcpServer = createFicMcpServer(deps);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => {
          sessions.set(id, { transport, openResponses: 1, lastActive: Date.now() });
        },
      });
      transport.onclose = () => {
        if (transport.sessionId) {
          sessions.delete(transport.sessionId);
        }
        void mcpServer.close();
      };

      res.on('close', () => {
        if (transport.sessionId) {
          const tracked = sessions.get(transport.sessionId);
          if (tracked) {
            tracked.openResponses = Math.max(0, tracked.openResponses - 1);
            tracked.lastActive = Date.now();
          }
        }
      });

      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, parsedBody);
      return;
    }

    if (sessionId) {
      sendJson(res, 404, {
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Session not found.' },
        id: null,
      });
      return;
    }

    sendJson(res, 400, {
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Bad Request: Mcp-Session-Id header is required.' },
      id: null,
    });
  };

  const server = createServer((req, res) => {
    void (async () => {
      const requestUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

      if (requestUrl.pathname === '/healthz' && req.method === 'GET') {
        sendJson(res, 200, {
          status: 'ok',
          server: SERVER_NAME,
          version: SERVER_VERSION,
          transport: 'streamable-http',
          session_mode: config.http.sessionMode,
          read_only: config.readOnly,
        });
        return;
      }

      if (requestUrl.pathname !== config.http.path) {
        sendJson(res, 404, { error: 'Not Found' });
        return;
      }

      applyCorsHeaders(req, res, config.http.allowedOrigins);

      if (req.method === 'OPTIONS') {
        const origin = req.headers.origin;
        if (
          typeof origin === 'string' &&
          origin.length > 0 &&
          !config.http.allowedOrigins.includes('*') &&
          !config.http.allowedOrigins.includes(origin)
        ) {
          sendJson(res, 403, { error: 'Forbidden: Origin not allowed.' });
          return;
        }
        res.writeHead(204);
        res.end();
        return;
      }

      const authCheck = verifyHttpRequestSecurity(req, {
        host: config.http.host,
        authToken: config.http.authToken,
        allowedOrigins: config.http.allowedOrigins,
      });
      if (!authCheck.authorized) {
        const headers =
          authCheck.status === 401 ? { 'WWW-Authenticate': 'Bearer realm="chatsdi-mcp"' } : undefined;
        sendJson(
          res,
          authCheck.status,
          {
            jsonrpc: '2.0',
            error: { code: -32001, message: authCheck.message ?? 'Unauthorized' },
            id: null,
          },
          headers,
        );
        return;
      }

      let parsedBody: unknown;
      if (req.method === 'POST') {
        const contentType = req.headers['content-type'] ?? '';
        if (!contentType.toLowerCase().includes('application/json')) {
          sendJson(res, 415, {
            jsonrpc: '2.0',
            error: { code: -32000, message: 'Unsupported Media Type: expected application/json.' },
            id: null,
          });
          return;
        }
        try {
          parsedBody = await readJsonBody(req, config.http.maxBodyBytes);
        } catch (err) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode: number }).statusCode)
              : 400;
          sendJson(res, statusCode, {
            jsonrpc: '2.0',
            error: {
              code: -32700,
              message: err instanceof Error ? err.message : 'Failed to parse request body.',
            },
            id: null,
          });
          return;
        }
      }

      if (config.http.sessionMode === 'stateful') {
        await handleStateful(req, res, parsedBody);
      } else {
        await handleStateless(req, res, parsedBody);
      }
    })().catch((err) => {
      logger.error('Unhandled error in Streamable HTTP handler', {
        error: err instanceof Error ? err.message : String(err),
      });
      if (!res.headersSent) {
        sendJson(res, 500, {
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: null,
        });
      }
    });
  });

  return {
    server,
    async close() {
      clearInterval(cleanupTimer);
      for (const session of sessions.values()) {
        await session.transport.close().catch(() => undefined);
      }
      sessions.clear();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}

export async function startHttpServer(
  config: AppConfig,
  deps: CreateServerDeps,
  logger: Logger,
): Promise<HttpMcpServerHandle> {
  const handle = createHttpMcpServer(config, deps, logger);

  await new Promise<void>((resolve, reject) => {
    handle.server.once('error', reject);
    handle.server.listen(config.http.port, config.http.host, () => {
      handle.server.off('error', reject);
      resolve();
    });
  });

  logger.info('MCP server started on Streamable HTTP transport', {
    server: SERVER_NAME,
    version: SERVER_VERSION,
    host: config.http.host,
    port: config.http.port,
    path: config.http.path,
    sessionMode: config.http.sessionMode,
    readOnly: config.readOnly,
    authEnabled: Boolean(config.http.authToken),
  });

  const shutdown = async (signal: string) => {
    logger.info('Shutting down Streamable HTTP MCP server', { signal });
    try {
      await handle.close();
    } finally {
      process.exit(0);
    }
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  return handle;
}
