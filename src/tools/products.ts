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

const ProductDataSchema = z
  .object({
    name: z.string().min(1).describe('Product or service name.'),
    code: z.string().optional(),
    net_price: z.number().optional(),
    gross_price: z.number().optional(),
    use_gross_price: z.boolean().optional(),
    default_vat: z.object({ id: z.number().int() }).passthrough().optional(),
    net_cost: z.number().optional(),
    measure: z.string().optional(),
    description: z.string().optional(),
    category: z.string().optional(),
    notes: z.string().optional(),
    in_stock: z.boolean().optional(),
    stock_initial: z.number().optional(),
  })
  .passthrough();

export function registerProductTools(server: McpServer, ctx: ToolContext): void {
  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_list_products',
      title: 'List Products',
      description: 'List products and services in the company catalog.',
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
        path: `/c/${cid}/products`,
        query: { fields, fieldset, sort, page, per_page, q },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_product',
      title: 'Get Product',
      description: 'Retrieve details of a single product by product_id.',
      inputSchema: {
        company_id: CompanyIdSchema,
        product_id: PositiveIdSchema.describe('Product ID.'),
        fields: z.string().optional(),
        fieldset: z.enum(['basic', 'detailed']).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, product_id, fields, fieldset }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/products/${product_id}`,
        query: { fields, fieldset },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_create_product',
      title: 'Create Product',
      description: 'Create a new product or service in the company catalog.',
      inputSchema: {
        company_id: CompanyIdSchema,
        data: ProductDataSchema.describe('Product fields to create.'),
      },
      annotations: WRITE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, data }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'POST',
        path: `/c/${cid}/products`,
        body: { data },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_update_product',
      title: 'Update Product',
      description: 'Update an existing product or service in the company catalog.',
      inputSchema: {
        company_id: CompanyIdSchema,
        product_id: PositiveIdSchema.describe('Product ID to update.'),
        data: ProductDataSchema.partial().describe('Product fields to update.'),
      },
      annotations: WRITE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, product_id, data }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'PUT',
        path: `/c/${cid}/products/${product_id}`,
        body: { data },
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_delete_product',
      title: 'Delete Product (Requires Confirmation)',
      description:
        'Permanently delete a product from the catalog. Requires two-step explicit confirmation via confirmation_token.',
      inputSchema: {
        company_id: CompanyIdSchema,
        product_id: PositiveIdSchema.describe('Product ID to delete.'),
        ...ConfirmationFields,
      },
      annotations: DESTRUCTIVE_ANNOTATIONS,
      mutating: true,
    },
    async ({ company_id, product_id, confirm, confirmation_token }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const challenge = ctx.confirmations.requireConfirmation(
        { confirm, confirmation_token },
        {
          operation: 'fic_delete_product',
          companyId: cid,
          resourceId: product_id,
          impactSummary: `Permanently delete product #${product_id} in company #${cid}.`,
        },
      );
      if (challenge) return challenge;

      const res = await ctx.client.request({
        method: 'DELETE',
        path: `/c/${cid}/products/${product_id}`,
      });
      return { ok: true, deleted: true, company_id: cid, product_id, response: res.data };
    },
  );
}
