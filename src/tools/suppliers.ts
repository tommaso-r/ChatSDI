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

const SupplierDataSchema = z
  .object({
    code: z.string().optional(),
    name: z.string().min(1).describe('Supplier business or full name.'),
    type: z.enum(['company', 'person', 'pa', 'condo']).optional(),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    contact_person: z.string().optional(),
    vat_number: z.string().optional(),
    tax_code: z.string().optional(),
    address_street: z.string().optional(),
    address_postal_code: z.string().optional(),
    address_city: z.string().optional(),
    address_province: z.string().optional(),
    address_extra: z.string().optional(),
    country: z.string().optional(),
    country_iso: z.string().optional(),
    email: z.string().email().optional(),
    certified_email: z.string().email().optional(),
    phone: z.string().optional(),
    fax: z.string().optional(),
    notes: z.string().optional(),
    bank_iban: z.string().optional(),
  })
  .passthrough();

export function registerSupplierTools(server: McpServer, ctx: ToolContext): void {
  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_suppliers',
      title: 'List Suppliers',
      description: 'List suppliers for a company with optional pagination, sorting, and query filtering.',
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
        path: `/c/${cid}/entities/suppliers`,
        query: { fields, fieldset, sort, page, per_page, q },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_supplier',
      title: 'Get Supplier',
      description: 'Retrieve details of a single supplier by supplier_id.',
      inputSchema: {
        company_id: CompanyIdSchema,
        supplier_id: PositiveIdSchema.describe('Supplier ID.'),
        fields: z.string().optional(),
        fieldset: z.enum(['basic', 'detailed']).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, supplier_id, fields, fieldset }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/entities/suppliers/${supplier_id}`,
        query: { fields, fieldset },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_create_supplier',
      title: 'Create Supplier',
      description: 'Create a new supplier entity in Fatture in Cloud.',
      inputSchema: {
        company_id: CompanyIdSchema,
        data: SupplierDataSchema.describe('Supplier fields to create.'),
      },
      annotations: WRITE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, data }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'POST',
        path: `/c/${cid}/entities/suppliers`,
        body: { data },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_update_supplier',
      title: 'Update Supplier',
      description: 'Modify an existing supplier entity in Fatture in Cloud.',
      inputSchema: {
        company_id: CompanyIdSchema,
        supplier_id: PositiveIdSchema.describe('Supplier ID to update.'),
        data: SupplierDataSchema.partial().describe('Supplier fields to update.'),
      },
      annotations: WRITE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, supplier_id, data }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'PUT',
        path: `/c/${cid}/entities/suppliers/${supplier_id}`,
        body: { data },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_delete_supplier',
      title: 'Delete Supplier (Requires Confirmation)',
      description:
        'Permanently delete a supplier entity. Requires two-step explicit confirmation via confirmation_token.',
      inputSchema: {
        company_id: CompanyIdSchema,
        supplier_id: PositiveIdSchema.describe('Supplier ID to delete.'),
        ...ConfirmationFields,
      },
      annotations: DESTRUCTIVE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, supplier_id, confirm, confirmation_token }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const challenge = ctx.confirmations.requireConfirmation(
        { confirm, confirmation_token },
        {
          operation: 'fic_delete_supplier',
          companyId: cid,
          resourceId: supplier_id,
          impactSummary: `Permanently delete supplier #${supplier_id} in company #${cid}.`,
        },
      );
      if (challenge) return challenge;

      const res = await ctx.client.request({
        method: 'DELETE',
        path: `/c/${cid}/entities/suppliers/${supplier_id}`,
      });
      return { ok: true, deleted: true, company_id: cid, supplier_id, response: res.data };
    },
  );
}
