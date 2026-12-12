#!/usr/bin/env node
import { FicClient } from './client/fic-client.js';
import { loadConfig, parseCliArgs } from './config.js';
import { createLogger } from './logger.js';
import { ConfirmationManager } from './security/confirmation.js';
import { startHttpServer } from './transports/http.js';
import { startStdioServer } from './transports/stdio.js';

async function main(): Promise<void> {
  const cli = parseCliArgs(process.argv.slice(2));
  const config = loadConfig(process.env, cli);
  const logger = createLogger(config.logLevel);

  const client = new FicClient({
    accessToken: config.ficAccessToken,
    baseUrl: config.ficApiBaseUrl,
    defaultCompanyId: config.ficCompanyId,
    timeoutMs: config.ficTimeoutMs,
    readOnly: config.readOnly,
  });

  const confirmations = new ConfirmationManager(
    config.confirmationSecret,
    config.confirmationTtlSeconds,
  );

  const deps = {
    client,
    confirmations,
    readOnly: config.readOnly,
  };

  if (config.transport === 'http') {
    await startHttpServer(config, deps, logger);
  } else {
    await startStdioServer(deps, logger);
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`${JSON.stringify({ timestamp: new Date().toISOString(), level: 'error', message })}\n`);
  process.exit(1);
});
