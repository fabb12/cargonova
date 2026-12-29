# Da Cargonova v1 a v2

| v1 (Flask, `master`) | v2 | Note |
|---|---|---|
| `EmailProcessor.check_email` (IMAP + password app) | `apps/api/src/gmail.ts` + Cron Trigger | Gmail API con OAuth, nessuna password nel codice |
| `is_quotation_email`, `is_shipping_request_email` | `classify()` in `gmail.ts`, parser demo in `core/llm/demo.ts` | Stesse euristiche, usate come pre-filtro e fallback |
| `ProcessTextAI` (Claude 3.5 Sonnet, thread) | `core/llm/providers.ts` + `tasks.ts` | Claude, OpenAI, Gemini, locali; output strutturato e validato |
| Prompt `generate_ai_prompt_for_shipping_data` / `_for_quotation` | `extractRfq`, `extractCarrierQuote` | Schemi zod con ADR, Incoterm, UN/LOCODE, più colli |
| `process_ai_result`, `/calcola_totale` | `priceQuote` + `buildAirExwZrhLines` | Stesso risultato della v1 (test di parità), più modalità e valute |
| `calcola_costo_trasporto` (griglia ZRH-Ticino) | `GRID_ZRH_TICINO` + `gridCost` | Griglie configurabili come tariffari |
| `config.json` (cambio, margine, spese ZRH) | Tabella `impostazioni`, pagina Impostazioni | |
| SeaRates / DHL, MSC, DCSA (`services.py`) | Da collegare in `connettori/noli.ts`; per ora risponde un simulatore | I parametri erano fissi o finti nella v1 |
| Link «Accetta offerta» | Comando nel PDF dell'offerta, pagina `/api/public/offerta/:token`, step 3 → 4 del workflow | |

## Sicurezza

Il branch `master` contiene in chiaro una chiave Anthropic, la password app di Gmail, un token SeaRates, `credentials.json` e `token.json`. Vanno **revocati e rigenerati**: restano nella cronologia git anche se rimossi. La v2 non contiene credenziali.
