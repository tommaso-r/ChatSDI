<p align="center">
  <img src="assets/readme-banner.png" alt="ChatSDI" width="840">
</p>

# ChatSDI

**Collega il tuo assistente AI a Fatture in Cloud.** ChatSDI è un server [Model Context Protocol](https://modelcontextprotocol.io/) (MCP) scritto in TypeScript. Da un client come Cursor o Claude Desktop puoi consultare i dati aziendali, lavorare su anagrafiche e documenti e seguire il flusso di fatturazione elettronica tramite l’API v2 di Fatture in Cloud.

[Avvio rapido](#avvio-rapido) · [Configurazione dei client](#configurazione-dei-client) · [Strumenti MCP](#strumenti-mcp) · [Come contribuire](#come-contribuire) · [Licenza](#licenza)

## Cosa puoi fare

- **Consultare l’attività aziendale.** Cerca clienti, fornitori, prodotti e documenti emessi o ricevuti. Consulta movimenti di prima nota, corrispettivi e F24.
- **Preparare documenti.** Recupera le aliquote IVA e i metodi di pagamento, calcola i totali e crea o aggiorna i documenti in Fatture in Cloud.
- **Gestire la fatturazione elettronica.** Verifica l’XML, simula l’invio e trasmetti la fattura al Sistema di Interscambio (SdI) con una conferma esplicita. Puoi anche consultare il motivo di un eventuale scarto.

Per iniziare in sola lettura, imposta `FIC_READ_ONLY=true`. Puoi usare ChatSDI in locale via stdio oppure via Streamable HTTP, anche con Docker.

## Avvio rapido

Servono Node.js 20 o successivo e un token API. Puoi generarlo in Fatture in Cloud → Applicazioni → Autenticazione manuale.

```bash
git clone https://github.com/tommaso-r/ChatSDI.git
cd ChatSDI
npm ci
npm run build
FIC_ACCESS_TOKEN="a/your-token" FIC_COMPANY_ID="12345" FIC_READ_ONLY=true npm start
```

### Streamable HTTP

Il server espone l’endpoint MCP su `/mcp` e il controllo di stato su `GET /healthz`.

```bash
export MCP_HTTP_AUTH_TOKEN="$(openssl rand -hex 32)"

FIC_ACCESS_TOKEN="a/your-token" \
MCP_TRANSPORT=http \
MCP_HTTP_HOST=0.0.0.0 \
MCP_HTTP_PORT=3000 \
FIC_READ_ONLY=true \
npm run start:http
```

### Docker

```bash
docker build -t chatsdi-mcp .

docker run --rm -p 3000:3000 \
  -e FIC_ACCESS_TOKEN="a/your-token" \
  -e FIC_COMPANY_ID="12345" \
  -e FIC_READ_ONLY=true \
  -e MCP_HTTP_AUTH_TOKEN="your-strong-secret" \
  -e MCP_CONFIRMATION_SECRET="your-confirmation-secret" \
  chatsdi-mcp
```

## Configurazione dei client

### Cursor via stdio

```json
{
  "mcpServers": {
    "fatture-in-cloud": {
      "command": "node",
      "args": ["/path/to/ChatSDI/dist/index.js"],
      "env": {
        "FIC_ACCESS_TOKEN": "a/your-token",
        "FIC_COMPANY_ID": "12345",
        "FIC_READ_ONLY": "true"
      }
    }
  }
}
```

### Claude Desktop via stdio

Usa `--read-only` per registrare solo gli strumenti di lettura.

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

### Client HTTP remoto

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

## Variabili d’ambiente

Elenco completo in [`.env.example`](.env.example).

| Variabile | Obbligatoria | Valore predefinito | Descrizione |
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

## Strumenti MCP

La creazione del documento e la trasmissione al SdI sono operazioni distinte. L’invio al SdI, la programmazione di un’email al cliente e le cancellazioni richiedono un passaggio di conferma.

<details>
<summary>Elenco completo degli strumenti</summary>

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

## Come contribuire

Puoi segnalare problemi o proporre funzionalità nelle [issue](https://github.com/tommaso-r/ChatSDI/issues). Le pull request sono benvenute. Prima di aprirne una, esegui questi controlli dalla radice del repository.

```bash
npm run typecheck
npm run build
npm test
```

## Licenza

Il core self-hosted di ChatSDI è codice pubblico / source-available, rilasciato sotto la **Elastic License 2.0 (ELv2)** (vedi [`LICENSE`](LICENSE)).

L’uso interno self-hosted è consentito. È vietato offrirlo a terzi come servizio gestito o come SaaS concorrente.

**ChatSDI Cloud** ([chatsdi.it](https://chatsdi.it)) è il servizio commerciale gestito da Yacon S.r.l.

## Disclaimer

ChatSDI è un progetto dimostrativo indipendente, senza affiliazione con Fatture in Cloud o con il suo editore. L’integrazione copre le operazioni elencate nella sezione [Strumenti MCP](#strumenti-mcp).

Il server accede a dati fiscali. È sconsigliato affidarne l’uso autonomo a un assistente AI. Verifica le operazioni prima di eseguirle e mantieni `FIC_READ_ONLY=true` finché ti serve solo consultare i dati. Chi configura il token resta responsabile di ciò che viene inviato.
