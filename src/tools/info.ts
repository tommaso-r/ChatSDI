import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  CompanyIdSchema,
  READ_ONLY_ANNOTATIONS,
  registerSafeTool,
  type ToolContext,
} from './common.js';

export function registerInfoTools(server: McpServer, ctx: ToolContext): void {
  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_vat_types',
      title: 'List VAT Types',
      description:
        'List available VAT (IVA) types for a company, including IDs, percentages, and SDI Natura codes.',
      inputSchema: {
        company_id: CompanyIdSchema,
        fieldset: z.enum(['basic', 'detailed']).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, fieldset }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/info/vat_types`,
        query: { fieldset },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_payment_accounts',
      title: 'List Payment Accounts',
      description: 'List bank and cash payment accounts configured for a company.',
      inputSchema: {
        company_id: CompanyIdSchema,
        fields: z.string().optional(),
        fieldset: z.enum(['basic', 'detailed']).optional(),
        sort: z.string().optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, fields, fieldset, sort }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/info/payment_accounts`,
        query: { fields, fieldset, sort },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_payment_methods',
      title: 'List Payment Methods',
      description: 'List payment methods (e.g. Bonifico, RiBa, Carta) configured for a company.',
      inputSchema: {
        company_id: CompanyIdSchema,
        fields: z.string().optional(),
        fieldset: z.enum(['basic', 'detailed']).optional(),
        sort: z.string().optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, fields, fieldset, sort }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/info/payment_methods`,
        query: { fields, fieldset, sort },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_currencies',
      title: 'List Currencies',
      description: 'List supported ISO currencies in Fatture in Cloud.',
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      const res = await ctx.client.request({
        method: 'GET',
        path: '/info/currencies',
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_countries',
      title: 'List Countries',
      description: 'List supported country names in Fatture in Cloud.',
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      const res = await ctx.client.request({
        method: 'GET',
        path: '/info/countries',
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_revenue_centers',
      title: 'List Revenue Centers',
      description: 'List revenue centers (centri di ricavo) for a company.',
      inputSchema: {
        company_id: CompanyIdSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/info/revenue_centers`,
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_cost_centers',
      title: 'List Cost Centers',
      description: 'List cost centers (centri di costo) for a company.',
      inputSchema: {
        company_id: CompanyIdSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/info/cost_centers`,
      });
      return res.data;
    },
  );
}
