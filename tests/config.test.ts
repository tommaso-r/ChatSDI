import { describe, expect, it } from 'vitest';
import { loadConfig, parseCliArgs } from '../src/config.js';

describe('config', () => {
  it('loads valid minimal stdio configuration with safe defaults', () => {
    const cfg = loadConfig({ FIC_ACCESS_TOKEN: 'a/test-token' });
    expect(cfg.ficAccessToken).toBe('a/test-token');
    expect(cfg.ficApiBaseUrl).toBe('https://api-v2.fattureincloud.it');
    expect(cfg.transport).toBe('stdio');
    expect(cfg.readOnly).toBe(false);
    expect(cfg.http.host).toBe('127.0.0.1');
    expect(cfg.http.port).toBe(3000);
    expect(cfg.http.path).toBe('/mcp');
    expect(cfg.http.sessionMode).toBe('stateless');
    expect(cfg.confirmationSecret.length).toBeGreaterThanOrEqual(32);
  });

  it('throws when FIC_ACCESS_TOKEN is missing', () => {
    expect(() => loadConfig({})).toThrow(/FIC_ACCESS_TOKEN/);
  });

  it('refuses non-loopback HTTP bind without MCP_HTTP_AUTH_TOKEN by default', () => {
    expect(() =>
      loadConfig({
        FIC_ACCESS_TOKEN: 'a/test-token',
        MCP_TRANSPORT: 'http',
        MCP_HTTP_HOST: '0.0.0.0',
      }),
    ).toThrow(/MCP_HTTP_AUTH_TOKEN/);
  });

  it('allows non-loopback HTTP bind when MCP_HTTP_AUTH_TOKEN is provided', () => {
    const cfg = loadConfig({
      FIC_ACCESS_TOKEN: 'a/test-token',
      MCP_TRANSPORT: 'http',
      MCP_HTTP_HOST: '0.0.0.0',
      MCP_HTTP_AUTH_TOKEN: 'super-secret-token',
      MCP_HTTP_ALLOWED_ORIGINS: 'https://a.example.com, https://b.example.com',
      FIC_READ_ONLY: 'true',
      FIC_COMPANY_ID: '12345',
    });

    expect(cfg.readOnly).toBe(true);
    expect(cfg.ficCompanyId).toBe(12345);
    expect(cfg.http.authToken).toBe('super-secret-token');
    expect(cfg.http.allowedOrigins).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('parses CLI flag overrides', () => {
    const cli = parseCliArgs(['--transport', 'http', '--read-only', '--port=8080', '--host', '127.0.0.1']);
    expect(cli).toEqual({
      transport: 'http',
      readOnly: true,
      port: 8080,
      host: '127.0.0.1',
    });
  });
});
