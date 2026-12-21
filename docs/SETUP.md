# Setup e deploy

## 1. Cloudflare (piano Workers Free)

```bash
npx wrangler login
npx wrangler d1 create cargonova          # copia il database_id in apps/api/wrangler.jsonc
npx wrangler r2 bucket create cargonova-files
npm run db:migrate:remote -w apps/api
npm run deploy
```

L'app sarà su `https://cargonova.<tuo-account>.workers.dev`.

## 2. Chiavi API (secret, mai nel codice)

```bash
cd apps/api
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put GEMINI_API_KEY
```

Bastano quelle dei provider che usi. In *Impostazioni → Chi fa cosa* scegli il modello per ogni compito; se manca la chiave del provider scelto l'app usa il parser a regole e lo segnala.

## 3. Gmail (lettura automatica delle richieste)

1. Google Cloud Console → nuovo progetto → abilita **Gmail API**.
2. Schermata consenso OAuth (tipo «Esterno», aggiungi te stesso come utente di test).
3. Credenziali → **ID client OAuth** di tipo «Applicazione desktop».
4. Ottieni un refresh token con scope `https://www.googleapis.com/auth/gmail.modify` (ad esempio con OAuth Playground, usando il tuo client ID/secret).
5. Salva i secret:

```bash
npx wrangler secret put GMAIL_CLIENT_ID
npx wrangler secret put GMAIL_CLIENT_SECRET
npx wrangler secret put GMAIL_REFRESH_TOKEN
# facoltativo: npx wrangler secret put GMAIL_QUERY   (default: in:inbox is:unread)
```

Il Cron Trigger controlla la casella ogni 5 minuti; dall'Inbox puoi anche forzare il controllo.

## 4. Proteggere l'accesso

- **Consigliato**: Cloudflare Zero Trust → Access → applicazione self-hosted sul dominio del Worker, con login via email o Google.
- **Per la PoC**: `npx wrangler secret put APP_TOKEN` e nella PWA salva lo stesso valore in `localStorage['cn.appToken']`.

## 5. Modelli locali

Esempio con Ollama:

```bash
ollama pull qwen3:14b
OLLAMA_ORIGINS="https://cargonova.<tuo-account>.workers.dev,http://localhost:5173" ollama serve
```

In *Impostazioni* inserisci l'endpoint (default `http://localhost:11434/v1`), premi «Collega e cerca modelli» e assegna il provider «Modello locale» ai compiti che vuoi. Funziona anche con llama.cpp server (`--port 8080`, endpoint `http://localhost:8080/v1`), vLLM e LM Studio.

I modelli locali ricevono solo testo: per i PDF usa un provider cloud oppure incolla il testo.
