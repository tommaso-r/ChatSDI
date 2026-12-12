import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  CompanyIdSchema,
  ConfirmationFields,
  DESTRUCTIVE_ANNOTATIONS,
  PositiveIdSchema,
  READ_ONLY_ANNOTATIONS,
  registerSafeTool,
  type ToolContext,
} from './common.js';

export function registerEInvoiceTools(server: McpServer, ctx: ToolContext): void {
  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_verify_einvoice_xml',
      title: 'Verify E-Invoice XML',
      description:
        'Validate the FatturaPA XML of an issued e-invoice against SDI rules before transmitting it. Safe read-only check.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Issued e-invoice document ID to verify.'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, document_id }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/issued_documents/${document_id}/e_invoice/xml_verify`,
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_einvoice_xml',
      title: 'Get E-Invoice XML',
      description: 'Download the FatturaPA XML content of an issued e-invoice.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Issued e-invoice document ID.'),
        include_attachment: z
          .boolean()
          .optional()
          .describe('Include embedded base64 attachments in the XML.'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, document_id, include_attachment }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request<string>({
        method: 'GET',
        path: `/c/${cid}/issued_documents/${document_id}/e_invoice/xml`,
        query: { include_attachment },
        responseType: 'text',
      });
      return {
        company_id: cid,
        document_id,
        xml: res.data,
      };
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_get_einvoice_rejection_reason',
      title: 'Get E-Invoice SDI Rejection Reason',
      description: 'Retrieve the SDI rejection/error reason for a rejected electronic invoice.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Rejected e-invoice document ID.'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ company_id, document_id }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const res = await ctx.client.request({
        method: 'GET',
        path: `/c/${cid}/issued_documents/${document_id}/e_invoice/error_reason`,
      });
      return res.data;
    },
  );

  registerSafeTool(
    server,
    ctx,
    {
      name: 'fic_send_einvoice_to_sdi',
      title: 'Send E-Invoice to SDI (Irreversible Fiscal Operation)',
      description:
        'Transmit an issued e-invoice to the Italian Sistema di Interscambio (SDI). Pass dry_run=true to simulate without transmitting. Real SDI transmission (dry_run=false or omitted) is legally binding and IRREVERSIBLE: it requires two-step explicit confirmation via confirmation_token. Always run fic_verify_einvoice_xml first.',
      inputSchema: {
        company_id: CompanyIdSchema,
        document_id: PositiveIdSchema.describe('Issued e-invoice document ID to send to SDI.'),
        withholding_tax_causal: z
          .string()
          .optional()
          .describe('Optional withholding tax causal code (causale ritenuta d\'acconto).'),
        dry_run: z
          .boolean()
          .optional()
          .default(false)
          .describe(
            'When true, performs a Fatture in Cloud dry run without actually transmitting to SDI.',
          ),
        ...ConfirmationFields,
      },
      annotations: DESTRUCTIVE_ANNOTATIONS,
      mutating: true,
    },
    async ({
      company_id,
      document_id,
      withholding_tax_causal,
      dry_run,
      confirm,
      confirmation_token,
    }) => {
      const cid = ctx.client.resolveCompanyId(company_id);
      const isDryRun = dry_run === true;

      const requestBody: {
        data?: { withholding_tax_causal?: string };
        options?: { dry_run: boolean };
      } = {};

      if (withholding_tax_causal !== undefined) {
        requestBody.data = { withholding_tax_causal };
      }
      if (isDryRun) {
        requestBody.options = { dry_run: true };
      }

      if (!isDryRun) {
        const challenge = ctx.confirmations.requireConfirmation(
          { confirm, confirmation_token },
          {
            operation: 'fic_send_einvoice_to_sdi',
            companyId: cid,
            resourceId: document_id,
            payload: { withholding_tax_causal: withholding_tax_causal ?? null, dry_run: false },
            impactSummary: `IRREVERSIBLE FISCAL ACTION: Transmit e-invoice #${document_id} (company #${cid}) to the Italian Sistema di Interscambio (SDI). Once accepted by SDI, this invoice cannot be undone and requires a formal credit note (nota di credito) to reverse.`,
          },
        );
        if (challenge) return challenge;
      }

      const res = await ctx.client.request({
        method: 'POST',
        path: `/c/${cid}/issued_documents/${document_id}/e_invoice/send`,
        body: Object.keys(requestBody).length > 0 ? requestBody : undefined,
      });
      return {
        ok: true,
        dry_run: isDryRun,
        company_id: cid,
        document_id,
        response: res.data,
      };
    },
  );
}
