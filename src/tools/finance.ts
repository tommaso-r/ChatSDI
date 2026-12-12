import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  CompanyIdSchema,
  ConfirmationFields,
  DESTRUCTIVE_ANNOTATIONS,
  IsoDateSchema,
  ListPaginationFields,
  PositiveIdSchema,
  READ_ONLY_ANNOTATIONS,
  registerSafeTool,
  type ToolContext,
} from './common.js';

export function registerFinanceTools(server: McpServer, ctx: ToolContext): void {
  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_cashbook_entries',
      title: 'List Cashbook Entries',
      description: 'List prima nota / cashbook entries within a date range.',
      inputSchema: {
        company_id: CompanyIdSchema,
        date_from: IsoDateSchema.describe('Start date (YYYY-MM-DD).'),
        date_to: IsoDateSchema.describe('End date (YYYY-MM-DD).'),
        year: z.number().int().min(1900).max(2100).optional(),
        type: z.enum(['all', 'in', 'out']).optional().describe('Entry direction filter.'),
        payment_account_id: PositiveIdSchema.optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, date_from, date_to, year, type, payment_account_id }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/cashbook`,
        query: { date_from, date_to, year, type, payment_account_id },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_receipts',
      title: 'List Receipts (Corrispettivi)',
      description: 'List receipts (corrispettivi) for a company.',
      inputSchema: {
        company_id: CompanyIdSchema,
        ...ListPaginationFields,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, fields, fieldset, sort, page, per_page, q }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/receipts`,
        query: { fields, fieldset, sort, page, per_page, q },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_receipts_monthly_totals',
      title: 'Get Receipts Monthly Totals',
      description: 'Get monthly aggregated totals for receipts (corrispettivi) by type and year.',
      inputSchema: {
        company_id: CompanyIdSchema,
        type: z.enum(['till_receipt', 'sales_receipt']).describe('Receipt type.'),
        year: z.string().regex(/^\d{4}$/, 'Year must be a 4-digit year (YYYY).'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, type, year }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/receipts/monthly_totals`,
        query: { type, year },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_f24_taxes',
      title: 'List F24 Taxes',
      description: 'List F24 tax payment forms for a company.',
      inputSchema: {
        company_id: CompanyIdSchema,
        ...ListPaginationFields,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, fields, fieldset, sort, page, per_page, q }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/taxes`,
        query: { fields, fieldset, sort, page, per_page, q },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_f24_tax',
      title: 'Get F24 Tax Form',
      description: 'Retrieve a single F24 tax form by document_id.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('F24 document ID.'),
        fields: z.string().optional(),
        fieldset: z.enum(['basic', 'detailed']).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, document_id, fields, fieldset }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/taxes/${document_id}`,
        query: { fields, fieldset },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_delete_f24_tax',
      title: 'Delete F24 Tax Form (Requires Confirmation)',
      description:
        'Delete an F24 tax record. Requires two-step explicit confirmation via confirmation_token.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('F24 document ID to delete.'),
        ...ConfirmationFields,
      },
      annotations: DESTRUCTIVE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, document_id, confirm, confirmation_token }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const challenge = ctx.confirmations.requireConfirmation(
        { confirm, confirmation_token },
        {
          operation: 'fic_delete_f24_tax',
          companyId: cid,
          resourceId: document_id,
          impactSummary: `Delete F24 tax record #${document_id} in company #${cid}.`,
        },
      );
      if (challenge) return challenge;

      const res = await ctx.client.request({
        method: 'DELETE',
        path: `/c/${cid}/taxes/${document_id}`,
      });
      return { ok: true, deleted: true, company_id: cid, document_id, response: res.data };
    },
  );
}
