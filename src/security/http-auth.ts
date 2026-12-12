import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { isLoopbackHost } from '../config.js';

export interface HttpAuthResult {
  authorized: boolean;
  status: number;
  message?: string;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function extractClientToken(req: IncomingMessage): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string') {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  const customHeader = req.headers['x-mcp-auth-token'];
  if (typeof customHeader === 'string' && customHeader.trim().length > 0) {
    return customHeader.trim();
  }
  return undefined;
}

export function verifyHttpRequestSecurity(
  req: IncomingMessage,
  options: {
    host: string;
    authToken?: string;
    allowedOrigins: string[];
  },
): HttpAuthResult {
  // 1. DNS rebinding protection: validate Host header when bound to loopback.
  if (isLoopbackHost(options.host)) {
    const hostHeader = req.headers.host;
    if (hostHeader) {
      const hostname = hostHeader.startsWith('[')
        ? hostHeader.slice(1, hostHeader.indexOf(']'))
        : hostHeader.split(':')[0] ?? '';
      if (!isLoopbackHost(hostname)) {
        return {
          authorized: false,
          status: 403,
          message: 'Forbidden: invalid Host header for loopback-bound MCP server.',
        };
      }
    }
  }

  // 2. Origin header validation (protects against cross-origin browser requests).
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader.length > 0) {
    const allowed =
      options.allowedOrigins.includes('*') || options.allowedOrigins.includes(originHeader);
    if (!allowed) {
      return {
        authorized: false,
        status: 403,
        message: 'Forbidden: Origin header is not in MCP_HTTP_ALLOWED_ORIGINS.',
      };
    }
  }

  // 3. Bearer / X-MCP-Auth-Token authentication (constant-time comparison).
  if (options.authToken) {
    const provided = extractClientToken(req);
    if (!provided || !constantTimeEqual(provided, options.authToken)) {
      return {
        authorized: false,
        status: 401,
        message: 'Unauthorized: missing or invalid MCP authentication token.',
      };
    }
  }

  return { authorized: true, status: 200 };
}
