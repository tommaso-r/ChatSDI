# ChatSDI — Fatture in Cloud MCP Server

TypeScript [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server for the **Fatture in Cloud REST API v2**, owned by **Yacon S.r.l.**

Built with the official `@modelcontextprotocol/sdk`, Zod input validation, zero heavy HTTP frameworks, and hosting-provider-agnostic deployment (local `stdio` or remote `Streamable HTTP`).

## Architecture

```text
src/
├── index.ts                 # CLI entrypoint (--transport stdio|http, --read-only, --host, --port)
├── config.ts                # Environment & CLI validation with fail-closed HTTP defaults
├── logger.ts                # Structured JSON logging to stderr (stdout stays pure JSON-RPC)
├── errors.ts                # Normalized MCP structured error payloads (422 validation/totals, 429 Retry-After)
├── server.ts                # McpServer factory wiring all domain tool modules
├── client/
│   └── fic-client.ts        # Fatture in Cloud REST API v2 client (Bearer auth, timeouts, rate limits, read-only guard)
├── security/
│   ├── confirmation.ts      # Two-step HMAC-signed single-use confirmation for irreversible fiscal ops
│   └── http-auth.ts         # Constant-time Bearer/header auth, Origin & Host (DNS rebinding) protection
├── tools/
│   ├── common.ts            # Shared Zod schemas, annotations, and safe tool registration wrapper
│   ├── company.ts           # User, companies, company info, plan usage, tax profile
│   ├── info.ts              # VAT types, payment accounts/methods, currencies, countries, centers
│   ├── clients.ts           # Clients CRUD
│   ├── suppliers.ts         # Suppliers CRUD
│   ├── products.ts          # Products CRUD
│   ├── issued-documents.ts  # Invoices, quotes, credit notes, proformas, totals preview, email dispatch
│   ├── e-invoices.ts        # SDI XML verification, XML download, rejection reason, SDI transmission
│   ├── received-documents.ts# Received & pending SDI passive documents CRUD
│   └── finance.ts           # Cashbook (prima nota), receipts (corrispettivi), F24 taxes
└── transports/
    ├── stdio.ts             # StdioServerTransport (Cursor, Claude Desktop, local agents)
    └── http.ts              # StreamableHTTPServerTransport (stateless & stateful modes + /healthz)
```

## Quick Start

### Prerequisites

- Node.js `>= 20` (tested on Node 22)
- A Fatture in Cloud Personal Access Token (or OAuth2 Bearer token) from **Fatture in Cloud → Applications → Manual Authentication**.

### Install & Build

```bash
npm install
npm run build
```

### Run via `stdio` (Local MCP Clients)

```bash
FIC_ACCESS_TOKEN="a/your-token" FIC_COMPANY_ID="12345" npm start
```

### Run via `Streamable HTTP` (Remote Deployment)

```bash
FIC_ACCESS_TOKEN="a/your-token" \
MCP_TRANSPORT=http \
MCP_HTTP_HOST=0.0.0.0 \
MCP_HTTP_PORT=3000 \
MCP_HTTP_AUTH_TOKEN="$(openssl rand -hex 32)" \
npm run start:http
```

Health check: `GET http://127.0.0.1:3000/healthz`

## Client Configuration

### Cursor (`.cursor/mcp.json`) — `stdio`

```json
{
  "mcpServers": {
    "fatture-in-cloud": {
      "command": "node",
      "args": ["/path/to/ChatSDI/dist/index.js"],
      "env": {
        "FIC_ACCESS_TOKEN": "a/your-token",
        "FIC_COMPANY_ID": "12345",
        "FIC_READ_ONLY": "false"
      }
    }
  }
}
```

### Claude Desktop (`claude_desktop_config.json`) — `stdio`

```json
{
  "mcpServers": {
    "fatture-in-cloud": {
      "command": "node",
      "args": ["/path/to/ChatSDI/dist/index.js", "--read-only"],
      "env": {
        "FIC_ACCESS_TOKEN": "a/your-token",
        "FIC_COMPANY_ID": "12345"
      }
    }
  }
}
```

### Remote Streamable HTTP Client

```json
{
  "mcpServers": {
    "fatture-in-cloud": {
      "url": "https://your-host.example.com/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_MCP_HTTP_AUTH_TOKEN"
      }
    }
  }
}
```

## Environment Variables

See `.env.example` for the complete documented list:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `FIC_ACCESS_TOKEN` | Yes | — | Fatture in Cloud Personal Access Token / OAuth2 Bearer token |
| `FIC_COMPANY_ID` | No | — | Default company ID when `company_id` is omitted in tool calls |
| `FIC_API_BASE_URL` | No | `https://api-v2.fattureincloud.it` | Fatture in Cloud REST API v2 base URL |
| `FIC_TIMEOUT_MS` | No | `30000` | Upstream HTTP request timeout (ms) |
| `FIC_READ_ONLY` | No | `false` | Disables all mutating tools and blocks non-read-only API calls |
| `MCP_CONFIRMATION_SECRET` | No | random per-process | HMAC-SHA256 secret for two-step confirmation tokens (set fixed value in multi-instance HTTP deployments) |
| `MCP_CONFIRMATION_TTL_SECONDS` | No | `300` | Confirmation token TTL in seconds |
| `MCP_TRANSPORT` | No | `stdio` | `stdio` or `http` |
| `MCP_HTTP_HOST` | No | `127.0.0.1` | Bind host for Streamable HTTP |
| `MCP_HTTP_PORT` | No | `3000` | Bind port for Streamable HTTP |
| `MCP_HTTP_PATH` | No | `/mcp` | MCP endpoint path |
| `MCP_HTTP_AUTH_TOKEN` | Required for non-loopback HTTP | — | Shared secret validated via `Authorization: Bearer` or `X-MCP-Auth-Token` |
| `MCP_HTTP_ALLOW_UNAUTHENTICATED` | No | `false` | Explicit opt-in to bind non-loopback without `MCP_HTTP_AUTH_TOKEN` (not recommended) |
| `MCP_HTTP_ALLOWED_ORIGINS` | No | `""` | Comma-separated allowed `Origin` values for browser clients |
| `MCP_HTTP_SESSION_MODE` | No | `stateless` | `stateless` (recommended for containers/serverless) or `stateful` (`Mcp-Session-Id`) |
| `LOG_LEVEL` | No | `info` | `error`, `warn`, `info`, or `debug` (written strictly to `stderr`) |

## Implemented MCP Tools

### Account & Company (Read-Only)
- `fic_get_user_info` — Authenticated user profile (`GET /user/info`)
- `fic_list_user_companies` — Accessible companies & IDs (`GET /user/companies`)
- `fic_get_company_info` — Company info, permissions, and plan (`GET /c/{id}/company/info`)
- `fic_get_company_plan_usage` — Quota usage by category (`GET /c/{id}/company/plan_usage`)
- `fic_get_tax_profile` — Fiscal regime & tax settings (`GET /c/{id}/settings/tax_profile`)

### Reference & Company Info (Read-Only)
- `fic_list_vat_types`, `fic_list_payment_accounts`, `fic_list_payment_methods`
- `fic_list_currencies`, `fic_list_countries`
- `fic_list_revenue_centers`, `fic_list_cost_centers`

### Entities & Catalog
- **Clients**: `fic_list_clients`, `fic_get_client`, `fic_create_client`, `fic_update_client`, `fic_delete_client` *(confirmation required)*
- **Suppliers**: `fic_list_suppliers`, `fic_get_supplier`, `fic_create_supplier`, `fic_update_supplier`, `fic_delete_supplier` *(confirmation required)*
- **Products**: `fic_list_products`, `fic_get_product`, `fic_create_product`, `fic_update_product`, `fic_delete_product` *(confirmation required)*

### Issued Documents
- `fic_list_issued_documents`, `fic_get_issued_document`, `fic_get_issued_document_pre_create_info`
- `fic_calculate_issued_document_totals` *(read-only preview calculation)*
- `fic_create_issued_document`, `fic_update_issued_document`
- `fic_delete_issued_document` *(confirmation required)*
- `fic_get_issued_document_email_data`, `fic_schedule_issued_document_email` *(confirmation required)*

### Electronic Invoicing / SDI
- `fic_verify_einvoice_xml` — Validate FatturaPA XML before sending (`GET .../e_invoice/xml_verify`)
- `fic_get_einvoice_xml` — Download FatturaPA XML (`GET .../e_invoice/xml`)
- `fic_get_einvoice_rejection_reason` — Inspect SDI rejection reason (`GET .../e_invoice/error_reason`)
- `fic_send_einvoice_to_sdi` — Send e-invoice to SDI (`POST .../e_invoice/send`). Supports `dry_run: true` for safe simulation; live transmission requires **two-step explicit confirmation**.

### Received Documents & Finance
- `fic_list_received_documents`, `fic_get_received_document`, `fic_list_pending_received_documents`
- `fic_create_received_document`, `fic_update_received_document`, `fic_delete_received_document` *(confirmation required)*
- `fic_list_cashbook_entries`, `fic_list_receipts`, `fic_get_receipts_monthly_totals`
- `fic_list_f24_taxes`, `fic_get_f24_tax`, `fic_delete_f24_tax` *(confirmation required)*

## Security Controls

1. **Configurable Read-Only Mode (`FIC_READ_ONLY=true` or `--read-only`)**:
   - Mutating tools are not registered/advertised to MCP clients.
   - `FicClient` enforces a second defense-in-depth check that rejects any non-`GET` request unless explicitly marked `readOnlySafe` (used only for `POST .../issued_documents/totals`).
2. **Two-Step Explicit Confirmation for Irreversible Fiscal Operations**:
   - Applies to live SDI e-invoice transmission (`fic_send_einvoice_to_sdi` when `dry_run` is false), external email dispatch (`fic_schedule_issued_document_email`), and all `DELETE` tools.
   - First call returns `requires_confirmation: true` with an HMAC-SHA256 signed, single-use, short-lived `confirmation_token` bound to `(operation, company_id, resource_id, payload_hash)`.
   - Re-invoking with `confirm: true` and the exact `confirmation_token` verifies the signature in constant time, checks expiry and payload binding, consumes the nonce against replay, and executes the upstream call.
3. **Remote Streamable HTTP Hardening**:
   - Binds to `127.0.0.1` by default.
   - Refuses to bind to non-loopback addresses (e.g. `0.0.0.0`) unless `MCP_HTTP_AUTH_TOKEN` is set.
   - Constant-time token validation (`Authorization: Bearer` or `X-MCP-Auth-Token`).
   - `Host` validation on loopback (DNS rebinding protection), strict `Origin` allowlisting, `Content-Type` enforcement, and 1 MiB body size cap.

## Docker

```bash
docker build -t chatsdi-mcp .

docker run --rm -p 3000:3000 \
  -e FIC_ACCESS_TOKEN="a/your-token" \
  -e FIC_COMPANY_ID="12345" \
  -e MCP_HTTP_AUTH_TOKEN="your-strong-secret" \
  -e MCP_CONFIRMATION_SECRET="your-confirmation-secret" \
  chatsdi-mcp
```

## Verification

```bash
npm run typecheck
npm run build
npm test
```
