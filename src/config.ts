import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { LogLevel } from './logger.js';

export type TransportMode = 'stdio' | 'http';
export type HttpSessionMode = 'stateless' | 'stateful';

export interface AppConfig {
  ficAccessToken: string;
  ficCompanyId?: number;
  ficApiBaseUrl: string;
  ficTimeoutMs: number;
  readOnly: boolean;
  confirmationSecret: string;
  confirmationTtlSeconds: number;
  transport: TransportMode;
  http: {
    host: string;
    port: number;
    path: string;
    authToken?: string;
    allowUnauthenticated: boolean;
    allowedOrigins: string[];
    sessionMode: HttpSessionMode;
    maxBodyBytes: number;
  };
  logLevel: LogLevel;
}

export interface CliOverrides {
  transport?: TransportMode;
  readOnly?: boolean;
  host?: string;
  port?: number;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined || value.trim() === '') {
    return defaultValue;
  }
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) {
    return true;
  }
  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false;
  }
  throw new Error(`Invalid boolean value "${value}". Expected true/false.`);
}

function parsePositiveInt(
  value: string | undefined,
  defaultValue: number,
  name: string,
): number {
  if (value === undefined || value.trim() === '') {
    return defaultValue;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${name}: "${value}". Expected a positive integer.`);
  }
  return parsed;
}

function parseOptionalPositiveInt(value: string | undefined, name: string): number | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  return parsePositiveInt(value, 0, name);
}

const TransportSchema = z.enum(['stdio', 'http']);
const SessionModeSchema = z.enum(['stateless', 'stateful']);
const LogLevelSchema = z.enum(['error', 'warn', 'info', 'debug']);

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase());
}

export function parseCliArgs(argv: string[]): CliOverrides {
  const overrides: CliOverrides = {};

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--read-only') {
      overrides.readOnly = true;
    } else if (arg === '--transport' && argv[i + 1]) {
      overrides.transport = TransportSchema.parse(argv[++i]);
    } else if (arg?.startsWith('--transport=')) {
      overrides.transport = TransportSchema.parse(arg.slice('--transport='.length));
    } else if (arg === '--host' && argv[i + 1]) {
      overrides.host = argv[++i];
    } else if (arg?.startsWith('--host=')) {
      overrides.host = arg.slice('--host='.length);
    } else if (arg === '--port' && argv[i + 1]) {
      overrides.port = parsePositiveInt(argv[++i], 3000, '--port');
    } else if (arg?.startsWith('--port=')) {
      overrides.port = parsePositiveInt(arg.slice('--port='.length), 3000, '--port');
    }
  }

  return overrides;
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  cli: CliOverrides = {},
): AppConfig {
  const ficAccessToken = env.FIC_ACCESS_TOKEN?.trim();
  if (!ficAccessToken) {
    throw new Error(
      'Missing required environment variable FIC_ACCESS_TOKEN. Provide a Fatture in Cloud Personal Access Token or OAuth2 Bearer token.',
    );
  }

  const rawBaseUrl = env.FIC_API_BASE_URL?.trim() || 'https://api-v2.fattureincloud.it';
  let parsedBaseUrl: URL;
  try {
    parsedBaseUrl = new URL(rawBaseUrl);
  } catch {
    throw new Error(`Invalid FIC_API_BASE_URL: "${rawBaseUrl}".`);
  }
  const ficApiBaseUrl = parsedBaseUrl.toString().replace(/\/+$/, '');

  const transport = cli.transport ?? TransportSchema.parse(env.MCP_TRANSPORT?.trim() || 'stdio');
  const readOnly = cli.readOnly ?? parseBoolean(env.FIC_READ_ONLY, false);

  const host = cli.host ?? (env.MCP_HTTP_HOST?.trim() || '127.0.0.1');
  const port = cli.port ?? parsePositiveInt(env.MCP_HTTP_PORT, 3000, 'MCP_HTTP_PORT');
  if (port > 65535) {
    throw new Error(`Invalid MCP_HTTP_PORT: ${port}. Must be between 1 and 65535.`);
  }

  const rawPath = env.MCP_HTTP_PATH?.trim() || '/mcp';
  const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

  const authToken = env.MCP_HTTP_AUTH_TOKEN?.trim() || undefined;
  const allowUnauthenticated = parseBoolean(env.MCP_HTTP_ALLOW_UNAUTHENTICATED, false);

  if (transport === 'http' && !isLoopbackHost(host) && !authToken && !allowUnauthenticated) {
    throw new Error(
      `Refusing to bind Streamable HTTP server to non-loopback host "${host}" without MCP_HTTP_AUTH_TOKEN. Set MCP_HTTP_AUTH_TOKEN (recommended) or MCP_HTTP_ALLOW_UNAUTHENTICATED=true to override.`,
    );
  }

  const allowedOrigins = (env.MCP_HTTP_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  const sessionMode = SessionModeSchema.parse(env.MCP_HTTP_SESSION_MODE?.trim() || 'stateless');
  const logLevel = LogLevelSchema.parse(env.LOG_LEVEL?.trim() || 'info');

  const confirmationSecret =
    env.MCP_CONFIRMATION_SECRET?.trim() || randomBytes(32).toString('hex');
  const confirmationTtlSeconds = parsePositiveInt(
    env.MCP_CONFIRMATION_TTL_SECONDS,
    300,
    'MCP_CONFIRMATION_TTL_SECONDS',
  );

  return {
    ficAccessToken,
    ficCompanyId: parseOptionalPositiveInt(env.FIC_COMPANY_ID, 'FIC_COMPANY_ID'),
    ficApiBaseUrl,
    ficTimeoutMs: parsePositiveInt(env.FIC_TIMEOUT_MS, 30_000, 'FIC_TIMEOUT_MS'),
    readOnly,
    confirmationSecret,
    confirmationTtlSeconds,
    transport,
    http: {
      host,
      port,
      path,
      authToken,
      allowUnauthenticated,
      allowedOrigins,
      sessionMode,
      maxBodyBytes: parsePositiveInt(env.MCP_HTTP_MAX_BODY_BYTES, 1_048_576, 'MCP_HTTP_MAX_BODY_BYTES'),
    },
    logLevel,
  };
}
