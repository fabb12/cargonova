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

**Aggiornamenti**: se una versione contiene nuove migrazioni, applica prima `npm run db:migrate:remote -w apps/api` e poi `npm run deploy`. La migrazione `0002` aggiunge offerte, direzione import/export e controllo fatture senza toccare i dati esistenti; la `0003` aggiunge il registro degli eventi CargoWise e i riferimenti sui documenti; la `0004` aggiunge l'anagrafica clienti e recupera la data di creazione delle pratiche. La `0004` la applica anche il Worker da solo al primo avvio, se manca. I profili delle pratiche esistenti si creano alla prima apertura della pagina *Clienti*.

## 2. Chiavi API (secret, mai nel codice)

```bash
cd apps/api
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put GEMINI_API_KEY
```

Bastano quelle dei provider che usi. In *Impostazioni → Chi fa cosa* scegli il modello per ogni compito; se manca la chiave del provider scelto l'app usa un altro provider configurato, con un modello dello stesso livello. Senza alcuna chiave usa il parser a regole e lo segnala, anche nell'esito delle mail.

## 3. Gmail (lettura automatica delle richieste)

**Una sola volta, su [Google Cloud Console](https://console.cloud.google.com/):**

1. Crea un progetto e abilita la **Gmail API** (API e servizi → Libreria).
2. Configura la **schermata di consenso OAuth**: tipo «Esterno», con il tuo indirizzo come contatto.
3. Pubblica l'app: **stato di pubblicazione → In produzione**. In stato «Test» [il collegamento scade dopo 7 giorni](https://developers.google.com/identity/protocols/oauth2#expiration). Per un uso personale puoi non chiedere la verifica: al collegamento Google mostra l'avviso «app non verificata», si prosegue da *Avanzate*.
4. Credenziali → **ID client OAuth** → tipo **Applicazione web**. In *URI di reindirizzamento autorizzati* incolla l'indirizzo mostrato in *Impostazioni → Posta in arrivo*: `https://cargonova.<tuo-account>.workers.dev/api/gmail/ritorno`.
5. Salva ID e segreto nel Worker:

```bash
cd apps/api
npx wrangler secret put GMAIL_CLIENT_ID
npx wrangler secret put GMAIL_CLIENT_SECRET
```

**Poi, nell'app:** *Impostazioni → Posta in arrivo → Collega Gmail*, scegli l'account e lascia entrambi i permessi, lettura e bozze.

**Cosa succede.** Ogni minuto l'app controlla le mail arrivate dopo il collegamento:

| Mail | Risultato |
|---|---|
| Richiesta di un cliente | Pratica in bozza, preventivo con il nolo più basso e offerta in PDF da controllare |
| Richiesta incompleta o merce ADR | Pratica in bozza, con l'indicazione di cosa manca |
| Risposta con numero di offerta o di pratica, o nella stessa conversazione | Collegata alla pratica |
| Quotazione di un agente con quel riferimento | Collegata; se il preventivo usava noli simulati, lo aggiorna ed emette una nuova revisione |
| Altra mail di un cliente già in anagrafica (stesso indirizzo o dominio aziendale) | La valuta l'AI: se è una richiesta apre la pratica, altrimenti va nello storico del cliente |
| Mail personali, newsletter, risposte automatiche | Restano in Gmail; qui non si salva alcun contenuto |

- Nulla parte verso il cliente: l'offerta si controlla e si invia a mano. In *Quando arriva una richiesta* si può limitare l'automatismo alla sola pratica o alla sola lettura.
- La casella non viene modificata: le mail non vengono segnate come lette né spostate.
- Una richiesta non riconosciuta si recupera assegnandole in Gmail l'etichetta `cargonova`.
- I PDF allegati a richieste e quotazioni vengono letti dall'AI insieme al testo: al massimo 3 per mail e 5 MB in tutto. L'esito dice quali sono stati letti. Non vengono conservati: si riaprono da Gmail. Gli altri allegati compaiono solo per nome.
- Le mail dubbie di mittenti sconosciuti restano escluse, a meno di attivare *Fai valutare all'AI anche i mittenti sconosciuti*: in quel caso il provider AI riceve anche la posta personale, e l'app cancella il contenuto di ciò che non è lavoro.
- Il token di accesso è cifrato nel database con una chiave derivata da `GMAIL_CLIENT_SECRET`. Se cambi il segreto o la password di Google, ricollega l'account.
- Senza la chiave di un LLM (punto 2) le mail si leggono con il parser a regole, meno preciso sui testi liberi.

**Caselle import ed export separate** (facoltativo): salva come secret `GMAIL_REFRESH_TOKEN_IMPORT` e `GMAIL_REFRESH_TOKEN_EXPORT`, ottenuti accedendo con ciascuna casella (ad esempio con OAuth Playground e lo stesso ID client). Le mail arrivano già classificate; con una sola casella la direzione si ricava dagli indirizzi `import`/`export` o dalla tratta. `GMAIL_QUERY` sostituisce la ricerca predefinita.

Con Gmail collegato, «Prepara mail» crea una **bozza con il PDF allegato**; l'invio resta manuale. Senza Gmail si scarica un file `.eml` da aprire con Outlook, Apple Mail o Thunderbird.

## 4. Proteggere l'accesso

- **Consigliato**: Cloudflare Zero Trust → Access → applicazione self-hosted sul dominio del Worker, con login via email o Google.
- **Importante per «Accetta offerta»**: i clienti non hanno un account, quindi il percorso `/api/public/*` deve restare raggiungibile. In Access crea una seconda applicazione self-hosted sullo stesso dominio con percorso `api/public` e criterio **Bypass → Everyone**. La pagina mostra solo l'offerta del link ricevuto, che contiene un codice casuale.
- **Per la PoC**: `npx wrangler secret put APP_TOKEN` e nella PWA salva lo stesso valore in `localStorage['cn.appToken']`.

## 5. Carta intestata e offerte

In *Impostazioni → Carta intestata e offerte* inserisci i dati dell'azienda. Il logo predefinito è già presente: si può sostituire, togliere o ripristinare. In alternativa carica la carta intestata completa in A4 (PDF, PNG o JPG fino a 1 MB) e regola i margini in alto e in basso. Lì si modificano anche condizioni, validità e transit time predefinito. «Anteprima» mostra il risultato.

## 6. Cambi

Senza configurazione si usano i cambi di riferimento BCE (servizio Frankfurter). Con un account XE Currency Data:

```bash
npx wrangler secret put XE_ACCOUNT_ID
npx wrangler secret put XE_API_KEY
```

Se il servizio non risponde valgono gli ultimi cambi letti o quelli scritti in Impostazioni. La fonte è sempre indicata nel preventivo e ogni cambio si può correggere a mano, per esempio con il valore OANDA.

## 7. Noli dei vettori e CargoWise

In *Impostazioni → Collegamenti esterni* si accendono o spengono i due simulatori (accesi di partenza). Le offerte calcolate con noli finti riportano «OFFERTA DI PROVA» nel PDF e nella pagina di accettazione e `[PROVA]` nell'oggetto della mail. In una pratica, *CargoWise → Azzera la simulazione* elimina solo i dati finti.

**Collegare un vettore**: in `apps/api/src/connettori/noli.ts` scrivi un `FornitoreNoli` che traduce la risposta dell'API in `OffertaNolo`, leggi le credenziali da un secret e aggiungilo a `VETTORI`. Da quel momento il simulatore non viene più usato: tariffe vere e finte non si mescolano.

**Collegare CargoWise**: resta da scrivere la ricezione dei messaggi e l'invio dei documenti. Il messaggio ricevuto va tradotto in `AggiornamentoCw` e passato ad `applicaAggiornamento` (`apps/api/src/connettori/cargowise.ts`), che scrive dati, documenti e fatture, scarta i doppioni e fa avanzare gli step. Servono da CargoWise: modulo di integrazione attivo (eAdaptor), indirizzo e credenziali, specifiche dei messaggi, codici azienda e corrispondenza dei tipi di documento e delle voci di costo.

## 8. Modelli locali

Esempio con Ollama:

```bash
ollama pull qwen3:14b
OLLAMA_ORIGINS="https://cargonova.<tuo-account>.workers.dev,http://localhost:5173" ollama serve
```

In *Impostazioni* inserisci l'endpoint (default `http://localhost:11434/v1`), premi «Collega e cerca modelli» e assegna il provider «Modello locale» ai compiti che vuoi. Funziona anche con llama.cpp server (`--port 8080`, endpoint `http://localhost:8080/v1`), vLLM e LM Studio.

I modelli locali ricevono solo testo: per i PDF usa un provider cloud oppure incolla il testo.
