import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  CompanyIdSchema,
  ConfirmationFields,
  DESTRUCTIVE_ANNOTATIONS,
  ListPaginationFields,
  PositiveIdSchema,
  READ_ONLY_ANNOTATIONS,
  WRITE_ANNOTATIONS,
  registerSafeTool,
  type ToolContext,
} from './common.js';

const ClientDataSchema = z
  .object({
    code: z.string().optional(),
    name: z.string().min(1).describe('Client business or full name.'),
    type: z.enum(['company', 'person', 'pa', 'condo']).optional(),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    contact_person: z.string().optional(),
    vat_number: z.string().optional().describe('VAT number (Partita IVA).'),
    tax_code: z.string().optional().describe('Italian fiscal code (Codice Fiscale).'),
    address_street: z.string().optional(),
    address_postal_code: z.string().optional(),
    address_city: z.string().optional(),
    address_province: z.string().optional(),
    address_extra: z.string().optional(),
    country: z.string().optional(),
    country_iso: z.string().optional(),
    email: z.string().email().optional(),
    certified_email: z.string().email().optional().describe('PEC address for SDI delivery.'),
    phone: z.string().optional(),
    fax: z.string().optional(),
    notes: z.string().optional(),
    e_invoice: z.boolean().optional(),
    ei_code: z
      .string()
      .optional()
      .describe('7-character SDI Codice Destinatario (e.g. "0000000" or "XXXXXXX").'),
    bank_name: z.string().optional(),
    bank_iban: z.string().optional(),
    bank_swift_code: z.string().optional(),
    default_payment_terms: z.number().int().min(0).optional(),
    default_vat: z.object({ id: z.number().int() }).passthrough().optional(),
    default_payment_method: z.object({ id: z.number().int() }).passthrough().optional(),
  })
  .passthrough();

export function registerClientTools(server: McpServer, ctx: ToolContext): void {
  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_clients',
      title: 'List Clients',
      description: 'List clients for a company with optional pagination, sorting, and query filtering.',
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
        path: `/c/${cid}/entities/clients`,
        query: { fields, fieldset, sort, page, per_page, q },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_client',
      title: 'Get Client',
      description: 'Retrieve full details of a single client by client_id.',
      inputSchema: {
        company_id: CompanyIdSchema,
        client_id: PositiveIdSchema.describe('Client ID.'),
        fields: z.string().optional(),
        fieldset: z.enum(['basic', 'detailed']).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, client_id, fields, fieldset }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/entities/clients/${client_id}`,
        query: { fields, fieldset },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_create_client',
      title: 'Create Client',
      description: 'Create a new client entity in Fatture in Cloud.',
      inputSchema: {
        company_id: CompanyIdSchema,
        data: ClientDataSchema.describe('Client fields to create.'),
      },
      annotations: WRITE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, data }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'POST',
        path: `/c/${cid}/entities/clients`,
        body: { data },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_update_client',
      title: 'Update Client',
      description: 'Modify an existing client entity in Fatture in Cloud.',
      inputSchema: {
        company_id: CompanyIdSchema,
        client_id: PositiveIdSchema.describe('Client ID to update.'),
        data: ClientDataSchema.partial().describe('Client fields to update.'),
      },
      annotations: WRITE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, client_id, data }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'PUT',
        path: `/c/${cid}/entities/clients/${client_id}`,
        body: { data },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_delete_client',
      title: 'Delete Client (Requires Confirmation)',
      description:
        'Permanently delete a client entity. Requires two-step explicit confirmation via confirmation_token.',
      inputSchema: {
        company_id: CompanyIdSchema,
        client_id: PositiveIdSchema.describe('Client ID to delete.'),
        ...ConfirmationFields,
      },
      annotations: DESTRUCTIVE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, client_id, confirm, confirmation_token }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const challenge = ctx.confirmations.requireConfirmation(
        { confirm, confirmation_token },
        {
          operation: 'fic_delete_client',
          companyId: cid,
          resourceId: client_id,
          impactSummary: `Permanently delete client #${client_id} in company #${cid}.`,
        },
      );
      if (challenge) return challenge;

      const res = await ctx.client.request({
        method: 'DELETE',
        path: `/c/${cid}/entities/clients/${client_id}`,
      });
      return { ok: true, deleted: true, company_id: cid, client_id, response: res.data };
    },
  );
}
