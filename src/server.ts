import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { FicClient } from './client/fic-client.js';
import type { ConfirmationManager } from './security/confirmation.js';
import { registerClientTools } from './tools/clients.js';
import type { ToolContext } from './tools/common.js';
import { registerCompanyTools } from './tools/company.js';
import { registerEInvoiceTools } from './tools/e-invoices.js';
import { registerFinanceTools } from './tools/finance.js';
import { registerInfoTools } from './tools/info.js';
import { registerIssuedDocumentTools } from './tools/issued-documents.js';
import { registerProductTools } from './tools/products.js';
import { registerReceivedDocumentTools } from './tools/received-documents.js';
import { registerSupplierTools } from './tools/suppliers.js';

export const SERVER_NAME = 'chatsdi-fattureincloud-mcp';
export const SERVER_VERSION = '0.1.0';

export interface CreateServerDeps {
  client: FicClient;
  confirmations: ConfirmationManager;
  readOnly: boolean;
}

export function createFicMcpServer(deps: CreateServerDeps): McpServer {
  const server = new McpServer(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  const ctx: ToolContext = {
    client: deps.client,
    confirmations: deps.confirmations,
    readOnly: deps.readOnly,
  };

  registerCompanyTools(server, ctx);
  registerInfoTools(server, ctx);
  registerClientTools(server, ctx);
  registerSupplierTools(server, ctx);
  registerProductTools(server, ctx);
  registerIssuedDocumentTools(server, ctx);
  registerEInvoiceTools(server, ctx);
  registerReceivedDocumentTools(server, ctx);
  registerFinanceTools(server, ctx);

  return server;
}
