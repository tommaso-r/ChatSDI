import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { FicClient } from '../client/fic-client.js';
import { McpAppError, toolError, toolSuccess } from '../errors.js';
import type { ConfirmationManager } from '../security/confirmation.js';

export interface ToolContext {
  client: FicClient;
  confirmations: ConfirmationManager;
  readOnly: boolean;
}

export const CompanyIdSchema = z
  .number()
  .int()
  .positive()
  .optional()
  .describe('Fatture in Cloud company ID. Optional when FIC_COMPANY_ID is configured.');

export const PositiveIdSchema = z.number().int().positive();

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.');

export const ListPaginationFields = {
  fields: z
    .string()
    .optional()
    .describe('Comma-separated list of fields to include in the response.'),
  fieldset: z
    .enum(['basic', 'detailed'])
    .optional()
    .describe('Preset fieldset level ("basic" or "detailed").'),
  sort: z
    .string()
    .optional()
    .describe('Comma-separated sort fields; prefix with "-" for descending (e.g. "-date,number").'),
  page: z.number().int().positive().optional().describe('1-based page number.'),
  per_page: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe('Items per page (1-100, default 50).'),
  q: z
    .string()
    .optional()
    .describe('Fatture in Cloud filter query expression (e.g. "vat_number = \'01234567890\'").'),
};

export const ConfirmationFields = {
  confirm: z
    .boolean()
    .optional()
    .describe(
      'Must be set to true together with confirmation_token to execute this irreversible operation after explicit user approval.',
    ),
  confirmation_token: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Short-lived HMAC token returned by the initial unconfirmed call to this tool.',
    ),
};

export const READ_ONLY_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

export const WRITE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
};

export const DESTRUCTIVE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
};

/**
 * Wraps a tool handler to guarantee structured JSON error responses and
 * defense-in-depth read-only enforcement.
 */
export function registerSafeTool<TShape extends z.ZodRawShape>(
  server: McpServer,
  ctx: ToolContext,
  options: {
    name: string;
    title: string;
    description: string;
    inputSchema: TShape;
    annotations: ToolAnnotations;
    mutating?: boolean;
  },
  handler: (args: z.infer<z.ZodObject<TShape>>) => Promise<unknown>,
): void {
  if (options.mutating && ctx.readOnly) {
    // Do not advertise mutating tools when running in read-only mode.
    return;
  }

  server.registerTool(
    options.name,
    {
      title: options.title,
      description: options.description,
      inputSchema: z.object(options.inputSchema),
      annotations: options.annotations,
    },
    async (rawArgs): Promise<CallToolResult> => {
      try {
        if (options.mutating && ctx.readOnly) {
          throw new McpAppError({
            code: 'READ_ONLY_MODE',
            message: `Tool "${options.name}" is disabled because FIC_READ_ONLY=true.`,
          });
        }
        const result = await handler(rawArgs as z.infer<z.ZodObject<TShape>>);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
