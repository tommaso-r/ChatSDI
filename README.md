<p align="center">
  <img src="assets/logo.png" alt="ChatSDI" width="420">
</p>

MCP non ufficiale per le principali operazioni su Fatture in Cloud. Solo a scopo dimostrativo: non è consigliato l’uso autonomo da parte di un’AI, perché i dati sono importanti. [More on the disclaimer](#disclaimer).

## Quick Start

Node.js 20 o successivo. Il token si crea in Fatture in Cloud → Applicazioni → Autenticazione manuale.

```bash
npm install
npm run build
FIC_ACCESS_TOKEN="a/your-token" FIC_COMPANY_ID="12345" npm start
```

HTTP remoto (`GET /healthz` per il controllo):

```bash
FIC_ACCESS_TOKEN="a/your-token" \
MCP_TRANSPORT=http \
MCP_HTTP_HOST=0.0.0.0 \
MCP_HTTP_PORT=3000 \
MCP_HTTP_AUTH_TOKEN="$(openssl rand -hex 32)" \
npm run start:http
```

### Docker

```bash
docker build -t chatsdi-mcp .

docker run --rm -p 3000:3000 \
  -e FIC_ACCESS_TOKEN="a/your-token" \
  -e FIC_COMPANY_ID="12345" \
  -e MCP_HTTP_AUTH_TOKEN="your-strong-secret" \
  -e MCP_CONFIRMATION_SECRET="your-confirmation-secret" \
  chatsdi-mcp
```

## Client Configuration

Cursor, stdio:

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

Claude Desktop, stdio. `--read-only` non registra i tool di scrittura:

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

Client HTTP remoto:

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

Elenco completo in [`.env.example`](.env.example).

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `FIC_ACCESS_TOKEN` | Sì | — | Token Fatture in Cloud |
| `FIC_COMPANY_ID` | No | — | Azienda usata se il tool non riceve `company_id` |
| `FIC_API_BASE_URL` | No | `https://api-v2.fattureincloud.it` | Base URL dell’API |
| `FIC_TIMEOUT_MS` | No | `30000` | Timeout delle chiamate, in ms |
| `FIC_READ_ONLY` | No | `false` | Nasconde i tool di scrittura |
| `MCP_CONFIRMATION_SECRET` | No | casuale a ogni avvio | Segreto HMAC delle conferme. Fissalo se ci sono più istanze |
| `MCP_CONFIRMATION_TTL_SECONDS` | No | `300` | Validità del token di conferma, in secondi |
| `MCP_TRANSPORT` | No | `stdio` | `stdio` o `http` |
| `MCP_HTTP_HOST` | No | `127.0.0.1` | Host HTTP. `0.0.0.0` richiede `MCP_HTTP_AUTH_TOKEN` |
| `MCP_HTTP_PORT` | No | `3000` | Porta HTTP |
| `MCP_HTTP_PATH` | No | `/mcp` | Path dell’endpoint MCP |
| `MCP_HTTP_AUTH_TOKEN` | Fuori da loopback | — | Segreto accettato come `Authorization: Bearer` o `X-MCP-Auth-Token` |
| `MCP_HTTP_ALLOW_UNAUTHENTICATED` | No | `false` | Consente HTTP senza token anche fuori da loopback |
| `MCP_HTTP_ALLOWED_ORIGINS` | No | vuoto | Origini `Origin` ammesse, separate da virgola |
| `MCP_HTTP_SESSION_MODE` | No | `stateless` | `stateless` o `stateful` |
| `LOG_LEVEL` | No | `info` | `error`, `warn`, `info`, `debug`. Solo su stderr |

## Implemented MCP Tools

Creare un documento non lo invia allo SDI. L’invio reale, l’email al cliente e ogni cancellazione chiedono una seconda conferma.

<details>
<summary>Elenco tool</summary>

| Area | Tool | Conferma |
| --- | --- | --- |
| Azienda | `fic_get_user_info`, `fic_list_user_companies`, `fic_get_company_info`, `fic_get_company_plan_usage`, `fic_get_tax_profile` | No |
| Riferimenti | `fic_list_vat_types`, `fic_list_payment_accounts`, `fic_list_payment_methods`, `fic_list_currencies`, `fic_list_countries`, `fic_list_revenue_centers`, `fic_list_cost_centers` | No |
| Clienti | `fic_list_clients`, `fic_get_client`, `fic_create_client`, `fic_update_client` | No |
| Clienti | `fic_delete_client` | Sì |
| Fornitori | `fic_list_suppliers`, `fic_get_supplier`, `fic_create_supplier`, `fic_update_supplier` | No |
| Fornitori | `fic_delete_supplier` | Sì |
| Prodotti | `fic_list_products`, `fic_get_product`, `fic_create_product`, `fic_update_product` | No |
| Prodotti | `fic_delete_product` | Sì |
| Documenti emessi | `fic_list_issued_documents`, `fic_get_issued_document`, `fic_get_issued_document_pre_create_info`, `fic_calculate_issued_document_totals`, `fic_create_issued_document`, `fic_update_issued_document`, `fic_get_issued_document_email_data` | No |
| Documenti emessi | `fic_delete_issued_document`, `fic_schedule_issued_document_email` | Sì |
| SDI | `fic_verify_einvoice_xml`, `fic_get_einvoice_xml`, `fic_get_einvoice_rejection_reason` | No |
| SDI | `fic_send_einvoice_to_sdi` con `dry_run: true` | No |
| SDI | `fic_send_einvoice_to_sdi` senza dry run | Sì |
| Documenti ricevuti | `fic_list_received_documents`, `fic_get_received_document`, `fic_list_pending_received_documents`, `fic_create_received_document`, `fic_update_received_document` | No |
| Documenti ricevuti | `fic_delete_received_document` | Sì |
| Contabilità | `fic_list_cashbook_entries`, `fic_list_receipts`, `fic_get_receipts_monthly_totals`, `fic_list_f24_taxes`, `fic_get_f24_tax` | No |
| Contabilità | `fic_delete_f24_tax` | Sì |

</details>

## Verification

```bash
npm run typecheck
npm run build
npm test
```

## Disclaimer

ChatSDI è un server MCP non ufficiale. Non è affiliato a Fatture in Cloud né al suo editore.

Copre le operazioni principali dell’API, non l’API intera. Serve a dimostrare il collegamento: creare e modificare anagrafiche e documenti, e, con una conferma esplicita, inviare una fattura allo SDI o un’email al cliente.

Non è consigliato l’uso autonomo da parte di un’AI. I dati sono fiscali. Controlla ogni azione e tieni `FIC_READ_ONLY=true` finché non vuoi scrivere. Chi configura il token resta responsabile di ciò che viene inviato.
