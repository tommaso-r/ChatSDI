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
  WRITE_ANNOTATIONS,
  registerSafeTool,
  type ToolContext,
} from './common.js';

const ReceivedDocumentTypeSchema = z.enum(['expense', 'passive_credit_note', 'passive_delivery_note', 'self_invoice']);

const ReceivedDocumentDataSchema = z
  .object({
    type: ReceivedDocumentTypeSchema.default('expense'),
    entity: z
      .object({
        id: z.number().int().optional(),
        name: z.string().min(1),
      })
      .passthrough(),
    date: IsoDateSchema.optional(),
    category: z.string().optional(),
    description: z.string().optional(),
    amount_net: z.number().optional(),
    amount_vat: z.number().optional(),
    amount_withholding_tax: z.number().optional(),
    amount_other_withholding_tax: z.number().optional(),
    amortization: z.number().optional(),
    rc_center: z.string().optional(),
    invoice_number: z.string().optional(),
    is_marked: z.boolean().optional(),
    is_detailed: z.boolean().optional(),
    e_invoice: z.boolean().optional(),
    currency: z.object({ id: z.string().min(3).max(3) }).passthrough().optional(),
    items_list: z.array(z.record(z.unknown())).optional(),
    payments_list: z.array(z.record(z.unknown())).optional(),
  })
  .passthrough();

export function registerReceivedDocumentTools(server: McpServer, ctx: ToolContext): void {
  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_received_documents',
      title: 'List Received Documents',
      description: 'List received documents (expenses, passive credit notes, passive delivery notes, self invoices).',
      inputSchema: {
        company_id: CompanyIdSchema,
        type: ReceivedDocumentTypeSchema.optional().describe('Filter by received document type (default: expense).'),
        ...ListPaginationFields,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, type, fields, fieldset, sort, page, per_page, q }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/received_documents`,
        query: { type, fields, fieldset, sort, page, per_page, q },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_received_document',
      title: 'Get Received Document',
      description: 'Retrieve a single received document by document_id.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Received document ID.'),
        fields: z.string().optional(),
        fieldset: z.enum(['basic', 'detailed']).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, document_id, fields, fieldset }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/received_documents/${document_id}`,
        query: { fields, fieldset },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_pending_received_documents',
      title: 'List Pending Received Documents',
      description: 'List incoming SDI received documents waiting to be registered/accepted.',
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
        path: `/c/${cid}/received_documents/pending`,
        query: { fields, fieldset, sort, page, per_page, q },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_create_received_document',
      title: 'Create Received Document',
      description: 'Register a new received document (expense / passive invoice) in Fatture in Cloud.',
      inputSchema: {
        company_id: CompanyIdSchema,
        data: ReceivedDocumentDataSchema,
      },
      annotations: WRITE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, data }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'POST',
        path: `/c/${cid}/received_documents`,
        body: { data },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_update_received_document',
      title: 'Update Received Document',
      description: 'Modify an existing received document by document_id.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Received document ID to update.'),
        data: ReceivedDocumentDataSchema.partial(),
      },
      annotations: WRITE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, document_id, data }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'PUT',
        path: `/c/${cid}/received_documents/${document_id}`,
        body: { data },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_delete_received_document',
      title: 'Delete Received Document (Requires Confirmation)',
      description:
        'Delete a received document. Requires two-step explicit confirmation via confirmation_token.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Received document ID to delete.'),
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
          operation: 'fic_delete_received_document',
          companyId: cid,
          resourceId: document_id,
          impactSummary: `Delete received document #${document_id} in company #${cid}.`,
        },
      );
      if (challenge) return challenge;

      const res = await ctx.client.request({
        method: 'DELETE',
        path: `/c/${cid}/received_documents/${document_id}`,
      });
      return { ok: true, deleted: true, company_id: cid, document_id, response: res.data };
    },
  );
}
