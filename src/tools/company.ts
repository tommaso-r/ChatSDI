import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  CompanyIdSchema,
  READ_ONLY_ANNOTATIONS,
  registerSafeTool,
  type ToolContext,
} from './common.js';

export function registerCompanyTools(server: McpServer, ctx: ToolContext): void {
  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_user_info',
      title: 'Get Fatture in Cloud User Info',
      description: 'Get details about the authenticated Fatture in Cloud user account.',
      inputSchema: {
        fields: z.string().optional().describe('Comma-separated list of fields to include.'),
        fieldset: z.enum(['basic', 'detailed']).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ fields, fieldset }) => {
      const res = await ctx.client.request({
        method: 'GET',
        path: '/user/info',
        query: { fields, fieldset },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_user_companies',
      title: 'List User Companies',
      description:
        'List all Fatture in Cloud companies accessible by the authenticated token. Use this to discover company_id values.',
      inputSchema: {
        fields: z.string().optional(),
        fieldset: z.enum(['basic', 'detailed']).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ fields, fieldset }) => {
      const res = await ctx.client.request({
        method: 'GET',
        path: '/user/companies',
        query: { fields, fieldset },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_company_info',
      title: 'Get Company Info',
      description: 'Get detailed information, permissions, and plan metadata for a company.',
      inputSchema: {
        company_id: CompanyIdSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/company/info`,
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_company_plan_usage',
      title: 'Get Company Plan Usage',
      description: 'Retrieve current plan usage quotas (documents, clients, suppliers) for a company.',
      inputSchema: {
        company_id: CompanyIdSchema,
        category: z
          .enum(['clients', 'suppliers', 'products', 'documents'])
          .describe('Usage category to inspect.'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, category }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/company/plan_usage`,
        query: { category },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_tax_profile',
      title: 'Get Company Tax Profile',
      description:
        'Get the company fiscal/tax profile (regime fiscale, VAT, cassa previdenziale, withholding tax settings).',
      inputSchema: {
        company_id: CompanyIdSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/settings/tax_profile`,
      });
      return res.data;
    },
  );
}
