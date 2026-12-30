# Cargonova v2 · Ufficio Spedizioni Digitale

Web app (PWA) che porta una pratica di spedizione internazionale dalla richiesta del cliente alla chiusura contabile: **5 fasi e 15 step**, con database relazionale, API di quotazione e motore LLM multi-provider.

> Stato: **proof of concept**. L'architettura è pensata per passare in produzione senza riscrivere l'app (vedi «Dalla PoC alla produzione»).

**App online:** https://cargonova.fabio-fargnoli.workers.dev (accesso con Cloudflare Access). L'indirizzo https://fabb12.github.io/cargonova/ reindirizza qui.

**Demo con dati di esempio:** https://fabb12.github.io/cargonova/demo/ (nessun account, LLM simulati).

**Manuale:** [italiano](docs/MANUALE.md) · [English](docs/MANUAL.md), anche dentro l'app alla voce *Manuale*.

## Cosa fa

| Fase | Step | Cosa succede |
|---|---|---|
| 1. Quotazione | 1–3 | L'LLM legge l'email RFQ e compila la scheda; segnala i dati mancanti; il motore preventivi calcola noli, spese, assicurazione e margine |
| 2. Booking | 4–6 | Conferma d'ordine da CargoWise e numero file automatico, lettura PDF del booking, bozza dell'ordine di ritiro |
| 3. Documenti e dogana | 7–9 | Lettura di fattura e packing list, controllo incrociato con B/L o AWB, DAE |
| 4. In viaggio | 10–12 | Pre-Alert, ATD/ATA, verifica POD con AI Vision |
| 5. Fatturazione | 13–15 | Fatture passive vs preventivo, extra (soste, demurrage), P&L |

Ogni step ha **blocchi operativi**: non si chiude se mancano lo step precedente, i documenti o i dati richiesti.

Funzioni trasversali:

- **Mare, aereo, terra, treno**: Panoramica, Pratiche e Preventivo si dividono per macro area; le pratiche e le mail sono distinte in import ed export.
- **Posta in arrivo**: si collega un account Gmail da Impostazioni; le richieste dei clienti aprono da sole pratica, preventivo e offerta da controllare. L'AI legge anche i PDF allegati e valuta le mail dubbie dei clienti in anagrafica. Al cliente non parte nulla senza conferma.
- **Noli dagli agenti**: allo step 2 si scrive agli agenti adatti a modalità e Paesi. Le risposte entrano nel confronto dei prezzi con le tariffe dei vettori, e il migliore si usa nel preventivo con un clic o da solo.
- **Clienti**: ogni richiesta crea o aggiorna il profilo del cliente, riconosciuto da indirizzo, dominio aziendale e ragione sociale. Il profilo raccoglie contatti, note, mail, pratiche, offerte e storico; i doppioni si uniscono a mano. Le mail inviate da Gmail non vengono lette.
- **Riquota**: margine in % più importo addizionale, sempre in evidenza e mai visibile al cliente. I costi in valuta estera usano il cambio del giorno più una maggiorazione (2% di partenza).
- **Via aerea**: offerta in tre voci, A nolo, B sbarco, C consegna, con transit time precompilato «7/10 giorni door to door».
- **Offerta in PDF su carta intestata**, numerata e con revisioni, pronta come allegato di una bozza Gmail o di un file `.eml`. Il comando «Accetta offerta» nel PDF apre una pagina di conferma: l'app mostra un pop-up, archivia la conferma e scrive nelle note documenti e contatti necessari.
- **Tracking in tempo reale** sulla mappa della pratica: posizione reale dell'aereo (dal numero di volo) o della nave (dall'MMSI), con percorso registrato ogni mezz'ora anche a pagina chiusa. Volo, nave e AWB letti nei documenti vengono proposti. Restano i collegamenti a Flightradar24, FlightAware, Track-Trace e VesselFinder. I trasporti su strada non hanno una fonte pubblica.
- **Italiano e inglese**: l'app segue la lingua del dispositivo o quella scelta a mano. I testi inglesi stanno in `apps/web/src/lingue`: `en.ts` per quelli scritti nell'app (il controllo dei tipi segnala quelli mancanti), `en-server.ts` per quelli che arrivano da server e core. L'offerta e le mail al cliente restano in italiano.
- **Controllo fatture passive**: doppioni, costi non previsti e scostamenti dal preventivo; lo step 13 si chiude solo dopo la verifica.
- **Noli dei vettori e CargoWise (simulati)**: le API non sono ancora collegate. Al loro posto due simulatori producono dati finti, riconoscibili dal prefisso `SIM-` ed eliminabili, per provare l'iter fino alla chiusura.

### Dopo l'accettazione dell'offerta

1. Il cliente accetta: si chiudono gli step 1–3. **Non è ancora la conferma d'ordine.**
2. CargoWise manda la **conferma d'ordine**, che apre la pratica e genera il numero file (step 4). Se arriva per mail o telefono la registra l'operatore con «Registra conferma e apri».
3. Arrivano booking, ritiro, documenti, dogana, partenza, consegna e fatture: ogni evento compila i dati mancanti, senza sovrascrivere quelli inseriti a mano, e chiude il suo step.
4. Restano sempre all'operatore il controllo incrociato (8), il controllo delle fatture passive (13) e il P&L (15).
5. I documenti nati in Cargonova si allineano a CargoWise dalla scheda *CargoWise* della pratica.

## Architettura

```
apps/web      PWA React + Vite + Tailwind (installabile, lettura offline)
apps/api      Cloudflare Worker (Hono) + D1 (SQLite) + R2 (PDF) + Cron (Gmail)
packages/core Logica condivisa, senza dipendenze dal runtime:
              workflow 15 step · motore preventivi · schemi zod · adattatori LLM
```

- **Un solo deploy**: il Worker serve sia le API (`/api/*`) sia la PWA compilata.
- **LLM multi-provider** con la stessa interfaccia: Anthropic Claude, OpenAI, Google Gemini, modelli locali (Ollama, llama.cpp, vLLM, LM Studio) e un parser a regole per lavorare senza chiavi. In *Impostazioni* si sceglie il modello per ogni compito.
- I **modelli locali** vengono chiamati dal browser, perché il cloud non può raggiungere il tuo PC: i dati restano nella rete locale.
- Output degli LLM sempre **strutturato e validato** (JSON Schema dal provider + zod lato app, con un tentativo di correzione).

## Avvio in locale

```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # chiavi API facoltative
npm run dev                                       # API su :8787, PWA su :5173
node apps/api/seed/seed.mjs                       # (facoltativo) pratiche di esempio
npm test                                          # test del core
```

Senza chiavi API l'app funziona con il parser a regole (eredità della v1).

## Deploy su Cloudflare (piano gratuito)

Vedi [docs/SETUP.md](docs/SETUP.md): creazione di D1 e R2, secret, collegamento Gmail OAuth, protezione con Cloudflare Access, modelli locali.

## Dalla PoC alla produzione

- **Database**: lo schema Drizzle (`apps/api/src/db/schema.ts`) si porta su PostgreSQL (Neon o Supabase) cambiando il dialetto; le colonne JSON diventano JSONB.
- **Accesso**: account personali (email e password, PBKDF2) con ruoli amministratore/operatore; il primo avvio crea l'amministratore.
- **Limiti free**: D1 500 MB per database; Workers 100.000 richieste al giorno.

## Da Cargonova v1

La v1 (branch `master`) è stata rifatta; la logica di business è stata portata nel core. Dettaglio in [docs/LEGACY.md](docs/LEGACY.md).
