import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { Logger } from '../logger.js';
import { createFicMcpServer, SERVER_NAME, SERVER_VERSION, type CreateServerDeps } from '../server.js';

export async function startStdioServer(deps: CreateServerDeps, logger: Logger): Promise<void> {
  const server = createFicMcpServer(deps);
  const transport = new StdioServerTransport();

  await server.connect(transport);
  logger.info('MCP server started on stdio transport', {
    server: SERVER_NAME,
    version: SERVER_VERSION,
    readOnly: deps.readOnly,
  });

  const shutdown = async (signal: string) => {
    logger.info('Shutting down stdio MCP server', { signal });
    try {
      await server.close();
    } finally {
      process.exit(0);
    }
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}
