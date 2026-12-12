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

export const IssuedDocumentTypeSchema = z.enum([
  'invoice',
  'quote',
  'proforma',
  'receipt',
  'delivery_note',
  'credit_note',
  'order',
  'work_report',
  'supplier_order',
  'self_own_invoice',
  'self_supplier_invoice',
]);

const IssuedDocumentItemSchema = z
  .object({
    product_id: z.number().int().optional(),
    code: z.string().optional(),
    name: z.string().min(1),
    description: z.string().optional(),
    category: z.string().optional(),
    qty: z.number(),
    measure: z.string().optional(),
    net_price: z.number().optional(),
    gross_price: z.number().optional(),
    discount: z.number().optional(),
    vat: z.object({ id: z.number().int() }).passthrough().optional(),
    not_taxable: z.boolean().optional(),
  })
  .passthrough();

const IssuedDocumentPaymentSchema = z
  .object({
    amount: z.number(),
    due_date: IsoDateSchema.optional(),
    paid_date: IsoDateSchema.optional(),
    status: z.enum(['not_paid', 'paid', 'reversed']).optional(),
    payment_account: z.object({ id: z.number().int() }).passthrough().optional(),
  })
  .passthrough();

const IssuedDocumentDataSchema = z
  .object({
    type: IssuedDocumentTypeSchema.describe('Issued document type (e.g. "invoice", "credit_note", "quote").'),
    entity: z
      .object({
        id: z.number().int().optional(),
        name: z.string().min(1),
      })
      .passthrough()
      .describe('Recipient entity object (provide existing client id or full entity details).'),
    date: IsoDateSchema.optional().describe('Document date (YYYY-MM-DD).'),
    number: z.number().int().positive().optional(),
    numeration: z.string().optional(),
    subject: z.string().optional(),
    visible_subject: z.string().optional(),
    notes: z.string().optional(),
    currency: z.object({ id: z.string().min(3).max(3) }).passthrough().optional(),
    language: z.object({ code: z.string(), name: z.string().optional() }).passthrough().optional(),
    e_invoice: z.boolean().optional().describe('Set true for Italian SDI electronic invoices.'),
    ei_data: z.record(z.unknown()).optional(),
    items_list: z.array(IssuedDocumentItemSchema).min(1).optional(),
    payments_list: z.array(IssuedDocumentPaymentSchema).optional(),
    payment_method: z.object({ id: z.number().int() }).passthrough().optional(),
    use_gross_prices: z.boolean().optional(),
    stamp_duty: z.number().optional(),
    cassa: z.number().optional(),
    withholding_tax: z.number().optional(),
  })
  .passthrough();

const IssuedDocumentOptionsSchema = z
  .object({
    fix_payments: z
      .boolean()
      .optional()
      .describe('Automatically align payment amounts with computed document totals.'),
    create_from: z.array(z.string()).optional(),
    transform: z.boolean().optional(),
    keep_copy: z.boolean().optional(),
    join_type: z.string().optional(),
    has_ts_pay_pending_payment: z.boolean().optional(),
  })
  .passthrough()
  .optional();

const ScheduleEmailDataSchema = z.object({
  sender_id: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe('Sender ID (use 0 for Fatture in Cloud default mail service).'),
  sender_email: z.string().email().optional(),
  recipient_email: z.string().email().describe('Recipient email address.'),
  subject: z.string().min(1).describe('Email subject line.'),
  body: z.string().min(1).describe('HTML email body (max 50 KiB).'),
  include: z.object({
    document: z.boolean().default(true),
    delivery_note: z.boolean().default(false),
    attachment: z.boolean().default(false),
    accompanying_invoice: z.boolean().default(false),
  }),
  attach_pdf: z.boolean().default(true),
  send_copy: z.boolean().default(false),
});

export function registerIssuedDocumentTools(server: McpServer, ctx: ToolContext): void {
  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_issued_documents',
      title: 'List Issued Documents',
      description:
        'List issued documents (invoices, quotes, proformas, credit notes, delivery notes, etc.) for a company.',
      inputSchema: {
        company_id: CompanyIdSchema,
        type: IssuedDocumentTypeSchema.describe('Issued document type to list.'),
        ...ListPaginationFields,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, type, fields, fieldset, sort, page, per_page, q }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/issued_documents`,
        query: { type, fields, fieldset, sort, page, per_page, q },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_issued_document',
      title: 'Get Issued Document',
      description: 'Retrieve a single issued document by document_id.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Issued document ID.'),
        fields: z.string().optional(),
        fieldset: z.enum(['basic', 'detailed']).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, document_id, fields, fieldset }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/issued_documents/${document_id}`,
        query: { fields, fieldset },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_issued_document_pre_create_info',
      title: 'Get Issued Document Pre-Create Info',
      description:
        'Retrieve default values, numerations, VAT types, payment accounts, and templates needed before creating an issued document.',
      inputSchema: {
        company_id: CompanyIdSchema,
        type: IssuedDocumentTypeSchema.describe('Issued document type.'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, type }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/issued_documents/info`,
        query: { type },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_calculate_issued_document_totals',
      title: 'Calculate Issued Document Totals',
      description:
        'Preview calculated net, VAT, gross, withholding tax, and payment totals for a draft issued document without saving it.',
      inputSchema: {
        company_id: CompanyIdSchema,
        data: IssuedDocumentDataSchema.describe('Draft document payload to calculate totals for.'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, data }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'POST',
        path: `/c/${cid}/issued_documents/totals`,
        body: { data },
        readOnlySafe: true,
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_create_issued_document',
      title: 'Create Issued Document',
      description:
        'Create a new issued document (draft invoice, quote, proforma, credit note, etc.). Creating an e-invoice does NOT automatically send it to SDI; use fic_verify_einvoice_xml and fic_send_einvoice_to_sdi separately.',
      inputSchema: {
        company_id: CompanyIdSchema,
        data: IssuedDocumentDataSchema.describe('Issued document payload.'),
        options: IssuedDocumentOptionsSchema,
      },
      annotations: WRITE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, data, options }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'POST',
        path: `/c/${cid}/issued_documents`,
        body: options ? { data, options } : { data },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_update_issued_document',
      title: 'Update Issued Document',
      description: 'Modify an existing issued document by document_id.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Issued document ID to update.'),
        data: IssuedDocumentDataSchema.partial().describe('Issued document fields to update.'),
        options: IssuedDocumentOptionsSchema,
      },
      annotations: WRITE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, document_id, data, options }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'PUT',
        path: `/c/${cid}/issued_documents/${document_id}`,
        body: options ? { data, options } : { data },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_delete_issued_document',
      title: 'Delete Issued Document (Requires Confirmation)',
      description:
        'Delete an issued document. Fiscal records and numbering may be affected. Requires two-step explicit confirmation via confirmation_token.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Issued document ID to delete.'),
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
          operation: 'fic_delete_issued_document',
          companyId: cid,
          resourceId: document_id,
          impactSummary: `Delete issued document #${document_id} in company #${cid}. Deleting fiscal documents can create numbering gaps or remove accounting records.`,
        },
      );
      if (challenge) return challenge;

      const res = await ctx.client.request({
        method: 'DELETE',
        path: `/c/${cid}/issued_documents/${document_id}`,
      });
      return { ok: true, deleted: true, company_id: cid, document_id, response: res.data };
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_issued_document_email_data',
      title: 'Get Issued Document Email Data',
      description: 'Retrieve default email metadata (recipient, subject, body, attachments) for an issued document.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Issued document ID.'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, document_id }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/issued_documents/${document_id}/email`,
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_schedule_issued_document_email',
      title: 'Send Issued Document Email (Requires Confirmation)',
      description:
        'Schedule/send an issued document via email to an external recipient. Irreversible external communication; requires two-step explicit confirmation via confirmation_token.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Issued document ID to email.'),
        data: ScheduleEmailDataSchema,
        ...ConfirmationFields,
      },
      annotations: DESTRUCTIVE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, document_id, data, confirm, confirmation_token }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const challenge = ctx.confirmations.requireConfirmation(
        { confirm, confirmation_token },
        {
          operation: 'fic_schedule_issued_document_email',
          companyId: cid,
          resourceId: document_id,
          payload: data,
          impactSummary: `Send email for issued document #${document_id} (company #${cid}) to external recipient "${data.recipient_email}" with subject "${data.subject}".`,
        },
      );
      if (challenge) return challenge;

      const res = await ctx.client.request({
        method: 'POST',
        path: `/c/${cid}/issued_documents/${document_id}/email`,
        body: { data },
      });
      return {
        ok: true,
        scheduled: true,
        company_id: cid,
        document_id,
        recipient_email: data.recipient_email,
        response: res.data,
      };
    },
  );
}
