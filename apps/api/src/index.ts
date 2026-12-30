import {
  LEVELS,
  STEPS,
  stepBlockers,
  AUTOMAZIONI,
  classificaMail,
  confrontaDocumenti,
  crossCheck,
  draftEmail,
  extractCarrierQuote,
  extractDocument,
  extractRfq,
  macroOf,
  modesOf,
  MACROS,
  sitoAgente,
  priceQuote,
  vociDaQuotazione,
  complete,
  listModels,
  PROVIDERS,
  DOC_LABELS,
  type DocType,
  type ProviderId,
  type DraftKind,
  type Part,
  type QuoteInput,
  type RfqExtraction,
} from '@cargonova/core';
import { and, desc, eq, gte, inArray, like, or, sql } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { getDb, type DB } from './db/client';
import { AgenteInput, InvioInput, MODALITA, SceltaInput, agenteDi, anagraficaAgenti, elencoAgenti, salvaAgente, schedaAgente, getScelta, giroAgenti, inviaRichieste, schedaNoli, usaQuotazione } from './agenti';
import { agenti, checklistStep, clienti, clientiContatti, documenti, emailInbox, llmRuns, offerte, pratiche, tariffari, utenti, vociEconomiche } from './db/schema';
import { EmailSchema, PasswordSchema, checkLogin, countUtenti, currentUser, endSession, hashPassword, pubblico, purgeExpired, revokeSessions, startSession, verifyPassword, type Utente } from './auth';
import { aggiungiContatto, allineaClienti, assegnaCliente, clienteDaMittente, elencoClienti, modificaCliente, schedaCliente, spostaPratica, unisciClienti } from './clienti';
import type { Env } from './env';
import { cambi } from './fx';
import { caselle, collega, creaBozzaGmail, getAccount, indirizzoRitorno, oauthPronto, scollega, urlConsenso } from './gmail';
import { DEFAULT_PRICING, getSetting, putSetting } from './impostazioni';
import { elaboraMail, elaboraProssima, elencoInbox, getAutomazione, getConnettori, getPosta, giroPosta, importaPosta, pulisciPosta, salvaPreventivo } from './posta';
import { migra } from './migra';
import { aggiornaInfo, giroSiti, ignoraProposte } from './sito';
import { getRouting, keyFor, logRun, providerStatus, resolveTask, runTask } from './llm';
import { PAGINA_HEADERS, accettaOfferta, emettiOfferta, getAzienda, oggi, paginaMessaggio, paginaOfferta } from './offerte';
import { azzeraSimulazione, simulaInvioDocumenti, simulaProssimo } from './connettori/cargowise';
import { CargoWiseInput, VettoreInput, provaCargoWise, salvaCargoWise, salvaVettore, statoCredenziali, togliCargoWise, togliVettore } from './connettori/credenziali';
import { cercaNoli, vettoriCollegati } from './connettori/noli';
import { aggiornaTracking, getChiavi, giroTracking, leggiTracking, salvaChiavi } from './connettori/posizioni';
import { apriPratica, avanza, completeStep, convert, createPratica, gateContext, loadPratica, nextNumeroFile, praticaFromRfq, reopenStep } from './services';

type App = { Bindings: Env; Variables: { db: DB; utente: Utente } };
const app = new Hono<App>().basePath('/api');
const db = (c: Context<App>) => c.get('db');

/** Percorsi raggiungibili senza aver fatto l'accesso */
const PUBLIC = new Set(['/api/health', '/api/auth/status', '/api/auth/login', '/api/auth/setup', '/api/auth/logout']);

app.use('*', async (c, next) => {
  try {
    await migra(c.env.DB);
  } catch (e) {
    console.error('Migrazione', e);
    return c.json({ error: 'Aggiornamento del database non riuscito: riprova tra un minuto' }, 503);
  }
  const db = getDb(c.env.DB);
  c.set('db', db);
  if (PUBLIC.has(c.req.path) || c.req.path.startsWith('/api/public/')) return next();
  const utente = await currentUser(c, db);
  if (!utente) return c.json({ error: 'Accesso richiesto' }, 401);
  // Con password provvisoria si può solo cambiarla
  if (utente.cambioPassword && !['/api/auth/me', '/api/auth/password'].includes(c.req.path)) return c.json({ error: 'Scegli una nuova password per continuare', cambioPassword: true }, 403);
  c.set('utente', utente);
  await next();
});

const soloAdmin = async (c: Context<App>, next: () => Promise<void>) => {
  if (c.get('utente')?.ruolo !== 'admin') return c.json({ error: 'Operazione riservata agli amministratori' }, 403);
  await next();
};

/* ------------------------------ Accesso e utenti ------------------------------ */

app.get('/auth/status', async (c) => c.json({ setupRequired: (await countUtenti(db(c))) === 0 }));

/** Primo avvio: crea il primo amministratore. Possibile una sola volta, quando non esiste nessun utente. */
app.post('/auth/setup', async (c) => {
  const d = db(c);
  if ((await countUtenti(d)) > 0) return c.json({ error: 'Configurazione già completata' }, 409);
  const b = z.object({ email: EmailSchema, nome: z.string().trim().min(2), password: PasswordSchema }).parse(await c.req.json());
  const [u] = await d.insert(utenti).values({ email: b.email, nome: b.nome, ruolo: 'admin', passwordHash: await hashPassword(b.password) }).returning();
  await startSession(c, d, u);
  return c.json({ utente: pubblico(u) }, 201);
});

app.post('/auth/login', async (c) => {
  const b = z.object({ email: EmailSchema, password: z.string().min(1).max(200) }).parse(await c.req.json());
  const r = await checkLogin(db(c), b.email, b.password);
  if (!r.ok) return c.json({ error: r.error }, 401);
  await startSession(c, db(c), r.utente);
  return c.json({ utente: pubblico(r.utente) });
});

app.post('/auth/logout', async (c) => {
  await endSession(c, db(c));
  return c.json({ ok: true });
});

app.get('/auth/me', async (c) => c.json({ utente: pubblico(c.get('utente')) }));

app.post('/auth/password', async (c) => {
  const u = c.get('utente');
  const b = z.object({ attuale: z.string().min(1), nuova: PasswordSchema }).parse(await c.req.json());
  if (!(await verifyPassword(b.attuale, u.passwordHash))) return c.json({ error: 'La password attuale non è corretta' }, 400);
  await db(c).update(utenti).set({ passwordHash: await hashPassword(b.nuova), cambioPassword: false }).where(eq(utenti.id, u.id));
  await revokeSessions(db(c), u.id);
  await startSession(c, db(c), u);
  return c.json({ ok: true });
});

app.get('/utenti', soloAdmin, async (c) => c.json((await db(c).select().from(utenti).orderBy(utenti.nome).all()).map(pubblico)));

app.post('/utenti', soloAdmin, async (c) => {
  const b = z.object({ email: EmailSchema, nome: z.string().trim().min(2), ruolo: z.enum(['admin', 'operatore']), password: PasswordSchema }).parse(await c.req.json());
  const exists = await db(c).select({ id: utenti.id }).from(utenti).where(eq(utenti.email, b.email)).get();
  if (exists) return c.json({ error: 'Esiste già un utente con questa email' }, 409);
  const [u] = await db(c).insert(utenti).values({ email: b.email, nome: b.nome, ruolo: b.ruolo, passwordHash: await hashPassword(b.password), cambioPassword: true }).returning();
  return c.json(pubblico(u), 201);
});

app.patch('/utenti/:id', soloAdmin, async (c) => {
  const id = c.req.param('id')!;
  const me = c.get('utente');
  const b = z.object({ nome: z.string().trim().min(2).optional(), ruolo: z.enum(['admin', 'operatore']).optional(), attivo: z.boolean().optional(), password: PasswordSchema.optional() }).parse(await c.req.json());
  if (id === me.id && (b.ruolo === 'operatore' || b.attivo === false)) return c.json({ error: 'Non puoi togliere a te stesso il ruolo di amministratore o disattivarti' }, 400);
  const set: Partial<Utente> = {};
  if (b.nome) set.nome = b.nome;
  if (b.ruolo) set.ruolo = b.ruolo;
  if (b.attivo !== undefined) set.attivo = b.attivo;
  if (b.password) Object.assign(set, { passwordHash: await hashPassword(b.password), cambioPassword: true, tentativiFalliti: 0, bloccatoFino: null });
  const [u] = await db(c).update(utenti).set(set).where(eq(utenti.id, id)).returning();
  if (!u) return c.json({ error: 'Utente non trovato' }, 404);
  if (b.attivo === false || b.password) await revokeSessions(db(c), id);
  return c.json(pubblico(u));
});

app.delete('/utenti/:id', soloAdmin, async (c) => {
  const id = c.req.param('id')!;
  if (id === c.get('utente').id) return c.json({ error: 'Non puoi eliminare il tuo account' }, 400);
  await db(c).delete(utenti).where(eq(utenti.id, id));
  return c.json({ ok: true });
});

app.onError((err, c) => {
  if (err instanceof z.ZodError) return c.json({ error: err.issues[0]?.message ?? 'Dati non validi' }, 400);
  console.error(err);
  const e = err as Error & { status?: number; detail?: string };
  return c.json({ error: e.message, detail: e.detail }, (e.status && e.status >= 400 && e.status < 600 ? e.status : 500) as 500);
});


/* -------------------------------- Impostazioni ------------------------------- */

/** Finché le API non sono collegate si può lavorare con dati finti, oppure spegnere il simulatore. */
const ConnettoriInput = z.object({ noli: z.enum(['simulato', 'off']), cargowise: z.enum(['simulato', 'off']) });
app.get('/settings', async (c) => {
  const d = db(c);
  const [tutte, account, posta, tracking] = await Promise.all([caselle(c.env, d), getAccount(d), getPosta(d), getChiavi(d)]);
  return c.json({
    llm_routing: await getRouting(db(c)),
    pricing: await getSetting(db(c), 'pricing', DEFAULT_PRICING),
    gmail: {
      configured: tutte.length > 0,
      caselle: tutte.map((x) => x.id),
      credenziali: oauthPronto(c.env),
      ritorno: indirizzoRitorno(new URL(c.req.url).origin),
      account: account ? { email: account.email, collegatoAt: account.collegatoAt, ultimoControllo: account.ultimoControllo ?? null, errore: account.errore ?? null } : null,
      automazione: posta.livello,
      valutaTutti: Boolean(posta.tutti),
    },
    connettori: { ...(await getConnettori(db(c))), vettori: vettoriCollegati(c.env), tracking: { adsb: !!tracking.adsb, ais: !!tracking.ais }, credenziali: await statoCredenziali(c.env, d) },
  });
});

/** Credenziali di CargoWise e dei vettori: ogni risposta riporta lo stato aggiornato, mai i segreti. */
const credenziali = async (c: Context<App>) => c.json(await statoCredenziali(c.env, db(c)));
app.put('/credenziali/cargowise', soloAdmin, async (c) => {
  await salvaCargoWise(c.env, db(c), CargoWiseInput.parse(await c.req.json()));
  return credenziali(c);
});
app.delete('/credenziali/cargowise', soloAdmin, async (c) => {
  await togliCargoWise(db(c));
  return credenziali(c);
});
app.post('/credenziali/cargowise/prova', soloAdmin, async (c) => c.json(await provaCargoWise(c.env, db(c))));
app.post('/credenziali/vettori', soloAdmin, async (c) => {
  await salvaVettore(c.env, db(c), VettoreInput.parse(await c.req.json()));
  return credenziali(c);
});
app.put('/credenziali/vettori/:id', soloAdmin, async (c) => {
  await salvaVettore(c.env, db(c), VettoreInput.parse(await c.req.json()), c.req.param('id')!);
  return credenziali(c);
});
app.delete('/credenziali/vettori/:id', soloAdmin, async (c) => {
  await togliVettore(db(c), c.req.param('id')!);
  return credenziali(c);
});

/** Chiavi dei servizi di tracking: vuota = tolta, assente = invariata. */
const ChiaveInput = z.string().trim().max(200).regex(/^[\w.:~+/=-]*$/, 'La chiave contiene caratteri non validi').optional();
app.put('/settings/tracking', soloAdmin, async (c) => {
  await salvaChiavi(db(c), z.object({ adsb: ChiaveInput, ais: ChiaveInput }).parse(await c.req.json()));
  return c.json({ ok: true });
});

/* ---------------------------- Agenti e richiesta noli --------------------------- */

app.get('/agenti', async (c) => c.json({ agenti: await anagraficaAgenti(db(c)), scelta: await getScelta(db(c)) }));
app.get('/agenti/:id', async (c) => {
  const r = await schedaAgente(db(c), c.req.param('id'));
  return r ? c.json(r) : c.json({ error: 'Agente non trovato' }, 404);
});
app.post('/agenti', soloAdmin, async (c) => {
  const r = await salvaAgente(db(c), AgenteInput.parse(await c.req.json()));
  return r.ok ? c.json({ id: r.id }, 201) : c.json({ error: r.error }, r.status);
});
app.put('/agenti/:id', soloAdmin, async (c) => {
  const r = await salvaAgente(db(c), AgenteInput.parse(await c.req.json()), c.req.param('id')!);
  return r.ok ? c.json({ id: r.id }) : c.json({ error: r.error }, r.status);
});
/** Cerca di nuovo le informazioni sul sito dell'agente, o su quello indicato. */
app.post('/agenti/:id/info', soloAdmin, async (c) => {
  const { sito } = z.object({ sito: z.string().trim().max(200).nullish() }).parse(await c.req.json());
  if (sito && !sitoAgente('', sito)) return c.json({ error: 'Indirizzo del sito non valido' }, 400);
  const r = await aggiornaInfo(c.env, db(c), c.req.param('id')!, sito);
  return r ? c.json(r) : c.json({ error: 'Agente non trovato' }, 404);
});
app.post('/agenti/:id/ignora', soloAdmin, async (c) => {
  const { voci } = z.object({ voci: z.array(z.string().max(10)).min(1).max(50) }).parse(await c.req.json());
  return (await ignoraProposte(db(c), c.req.param('id')!, voci)) ? c.json({ ok: true }) : c.json({ error: 'Agente non trovato' }, 404);
});
app.delete('/agenti/:id', soloAdmin, async (c) => {
  await db(c).delete(agenti).where(eq(agenti.id, c.req.param('id')!));
  return c.json({ ok: true });
});

const ModoInput = z.enum(MODALITA);
app.get('/pratiche/:id/noli', async (c) => {
  const s = await schedaNoli(c.env, db(c), c.req.param('id'), ModoInput.optional().parse(c.req.query('mode') || undefined));
  return s ? c.json(s) : c.json({ error: 'Pratica non trovata' }, 404);
});
app.post('/pratiche/:id/noli/richieste', async (c) => {
  const r = await inviaRichieste(c.env, db(c), c.req.param('id'), InvioInput.parse(await c.req.json()));
  return r.ok ? c.json(r) : c.json({ error: r.error }, r.status);
});
app.post('/pratiche/:id/noli/usa', async (c) => {
  const id = c.req.param('id');
  const r = await usaQuotazione(c.env, db(c), id, z.object({ id: z.string().max(80), mode: ModoInput }).parse(await c.req.json()));
  return r.ok ? c.json(await loadPratica(db(c), id)) : c.json({ error: r.error }, r.status);
});

app.put('/settings/:key', soloAdmin, async (c) => {
  const key = c.req.param('key')!;
  if (!['llm_routing', 'pricing', 'connettori', 'automazione', 'agenti'].includes(key)) return c.json({ error: 'Impostazione sconosciuta' }, 400);
  const corpo = await c.req.json();
  await putSetting(db(c), key, key === 'connettori' ? ConnettoriInput.parse(corpo) : key === 'agenti' ? SceltaInput.parse(corpo) : key === 'automazione' ? z.object({ livello: z.enum(AUTOMAZIONI), tutti: z.boolean().default(false) }).parse(corpo) : corpo);
  return c.json({ ok: true });
});

/** Dati e carta intestata dell'azienda, usati nelle offerte in PDF. */
app.get('/azienda', async (c) => c.json(await getAzienda(db(c))));

const immagineUrl = (tipi: string, max: number, cosa: string) => z.string().max(max, `${cosa}: file troppo grande`).regex(new RegExp(`^data:(${tipi});base64,[A-Za-z0-9+/=]+$`), `${cosa}: formato non valido`).nullable();
const AziendaInput = z.object({
  nome: z.string().trim().max(120),
  indirizzo: z.string().trim().max(160),
  localita: z.string().trim().max(120),
  paese: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'Il paese va scritto con due lettere, es. CH o IT'),
  piva: z.string().trim().max(40),
  telefono: z.string().trim().max(40),
  email: z.string().trim().max(120),
  web: z.string().trim().max(120),
  condizioni: z.string().max(4000),
  piede: z.string().max(400),
  validitaGiorni: z.number().int().min(1).max(365),
  transitAereo: z.string().trim().max(80),
  // Vuoto = nessun logo, null = logo predefinito
  logo: z.literal('').or(immagineUrl('image/png|image/jpeg', 420_000, 'Logo')),
  sfondo: immagineUrl('application/pdf|image/png|image/jpeg', 1_400_000, 'Carta intestata'),
  margineAltoMm: z.number().min(10).max(120),
  margineBassoMm: z.number().min(10).max(100),
});

app.put('/azienda', soloAdmin, async (c) => {
  const valore = AziendaInput.parse(await c.req.json());
  await putSetting(db(c), 'azienda', valore);
  return c.json(valore);
});

app.get('/fx', async (c) => {
  const base = (c.req.query('base') ?? '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(base)) return c.json({ error: 'Valuta non valida' }, 400);
  return c.json(await cambi(c.env, db(c), base, await getSetting(db(c), 'pricing', DEFAULT_PRICING), c.req.query('aggiorna') === '1'));
});

/* ------------------------------------ LLM ----------------------------------- */

app.get('/llm/providers', (c) => c.json(providerStatus(c.env)));

/** Modelli disponibili per un provider: letti dall'API con la chiave configurata, altrimenti dal catalogo. */
app.get('/llm/models/:provider', async (c) => {
  const provider = c.req.param('provider') as ProviderId;
  const catalog = PROVIDERS.find((p) => p.id === provider)?.models.map((m) => ({ id: m.id, label: m.label })) ?? [];
  const apiKey = keyFor(c.env, provider);
  if (!['anthropic', 'openai', 'gemini'].includes(provider) || !apiKey) return c.json({ live: false, models: catalog });
  try {
    const models = await listModels({ provider, model: '', apiKey });
    return c.json({ live: true, models: models.length ? models : catalog });
  } catch (e) {
    return c.json({ live: false, models: catalog, error: (e as Error).message });
  }
});

app.post('/llm/test', async (c) => {
  const body = z.object({ provider: z.enum(['anthropic', 'openai', 'gemini', 'demo']), model: z.string() }).parse(await c.req.json());
  const r = await resolveTask(c.env, db(c), 'drafting', body);
  if (r.fallback) return c.json({ ok: false, error: `Chiave API per ${body.provider} non configurata (wrangler secret put)` }, 400);
  const out = await complete(r.cfg, { system: 'Rispondi in una riga.', user: [{ type: 'text', text: 'Conferma in italiano che sei operativo e indica il tuo nome di modello.' }], maxTokens: 300 });
  await logRun(db(c), { task: 'test', provider: out.provider, model: out.model, inputTokens: out.usage.inputTokens, outputTokens: out.usage.outputTokens, latencyMs: out.latencyMs, ok: true });
  return c.json({ ok: true, text: out.text, latencyMs: out.latencyMs });
});

app.get('/llm/usage', async (c) => {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const rows = await db(c)
    .select({
      provider: llmRuns.provider,
      model: llmRuns.model,
      task: llmRuns.task,
      calls: sql<number>`count(*)`,
      errors: sql<number>`sum(case when ${llmRuns.ok} = 0 then 1 else 0 end)`,
      inputTokens: sql<number>`coalesce(sum(${llmRuns.inputTokens}),0)`,
      outputTokens: sql<number>`coalesce(sum(${llmRuns.outputTokens}),0)`,
      avgLatency: sql<number>`round(avg(${llmRuns.latencyMs}))`,
    })
    .from(llmRuns)
    .where(gte(llmRuns.createdAt, since))
    .groupBy(llmRuns.provider, llmRuns.model, llmRuns.task)
    .all();
  return c.json(rows);
});

/* ------------------------------------ RFQ ----------------------------------- */

app.post('/rfq/parse', async (c) => {
  const { text } = z.object({ text: z.string().min(10) }).parse(await c.req.json());
  const res = await runTask(c.env, db(c), 'rfq_extraction', (cfg) => extractRfq(cfg, text));
  return c.json(res);
});

/* --------------------------------- Preventivi -------------------------------- */

app.post('/quote/calculate', async (c) => {
  const input = (await c.req.json()) as QuoteInput;
  return c.json(priceQuote(input));
});

/** Step 2: noli dei vettori per la tratta. Senza API collegate risponde il simulatore, se attivo. */
app.post('/quote/noli', async (c) => {
  const r = z
    .object({ mode: z.enum(MODALITA), grossKg: z.number().min(0), cbm: z.number().min(0), origine: z.string().max(120).nullish(), destinazione: z.string().max(120).nullish() })
    .parse(await c.req.json());
  return c.json(await cercaNoli(c.env, { ...r, oggi: oggi() }, (await getConnettori(db(c))).noli === 'simulato'));
});

app.post('/quote/carrier-parse', async (c) => {
  const { text, grossKg, cbm } = z.object({ text: z.string().min(10), grossKg: z.number().optional(), cbm: z.number().optional() }).parse(await c.req.json());
  const res = await runTask(c.env, db(c), 'carrier_quote', (cfg) => extractCarrierQuote(cfg, text));
  if (res.clientSide) return c.json(res);
  const pricing = await getSetting(db(c), 'pricing', DEFAULT_PRICING);
  return c.json({ ...res, ...vociDaQuotazione(res.data, pricing.zrh, grossKg, cbm) });
});

/* ---------------------------------- Pratiche --------------------------------- */

/** Somma dei costi della pratica nella sua valuta; null se non ci sono voci. */
const sommaCosti = (fase: 'preventivo' | 'consuntivo') =>
  sql<number | null>`(select round(sum(v.importo_pratica), 2) from ${vociEconomiche} v where v.pratica_id = "pratiche"."id" and v.tipo = 'costo' and v.fase = ${fase})`;

app.get('/pratiche', async (c) => {
  const { livello, stato, q, macro, direzione, cliente } = c.req.query();
  const conds = [];
  if (cliente) conds.push(eq(pratiche.clienteId, cliente));
  if (livello) conds.push(eq(pratiche.livello, Number(livello)));
  if (stato) conds.push(eq(pratiche.stato, stato as 'bozza'));
  if (macro) conds.push(inArray(pratiche.modalita, modesOf(macro)));
  if (direzione) conds.push(eq(pratiche.direzione, direzione as 'import'));
  if (q) conds.push(or(like(pratiche.clienteAzienda, `%${q}%`), like(pratiche.clienteNome, `%${q}%`), like(pratiche.numeroFile, `%${q}%`)));
  const rows = await db(c)
    .select({
      p: pratiche,
      done: sql<number>`(select count(*) from ${checklistStep} cs where cs.pratica_id = "pratiche"."id" and cs.stato = 'completato')`,
      costoPreventivo: sommaCosti('preventivo'),
      costoConsuntivo: sommaCosti('consuntivo'),
    })
    .from(pratiche)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(pratiche.updatedAt))
    .limit(200)
    .all();
  return c.json(rows.map(({ p, done, ...costi }) => ({ ...p, stepCompletati: done, ...costi })));
});

app.post('/pratiche', async (c) => {
  const body = (await c.req.json()) as { rfq?: RfqExtraction; rfqText?: string; origine?: 'email' | 'manuale' } & Record<string, unknown>;
  const base = body.rfq ? praticaFromRfq(body.rfq, undefined, (await getAzienda(db(c))).paese) : {};
  const id = await createPratica(db(c), { ...base, origineRichiesta: body.origine ?? 'manuale' });
  if (body.rfqText) {
    // L'email originale diventa il primo documento (requisito dello step 1)
    await db(c).insert(documenti).values({ praticaId: id, tipo: 'rfq_email', nomeFile: 'richiesta-cliente.txt', mime: 'text/plain', dimensione: body.rfqText.length, estratto: { testo: body.rfqText } });
  }
  return c.json({ id }, 201);
});

app.get('/pratiche/:id', async (c) => {
  const data = await loadPratica(db(c), c.req.param('id'));
  return data ? c.json(data) : c.json({ error: 'Pratica non trovata' }, 404);
});

const PATCHABLE = ['clienteNome', 'clienteAzienda', 'clienteEmail', 'modalita', 'direzione', 'incoterm', 'origine', 'destinazione', 'pesoKg', 'cbm', 'adr', 'vettore', 'bookingRef', 'volo', 'awb', 'nave', 'mmsi', 'etd', 'atd', 'eta', 'ata', 'valuta', 'note', 'stato'] as const;

app.patch('/pratiche/:id', async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const set = Object.fromEntries(Object.entries(body).filter(([k]) => (PATCHABLE as readonly string[]).includes(k)));
  const clienteId = typeof body.clienteId === 'string' && body.clienteId ? body.clienteId : undefined;
  if (!Object.keys(set).length && !clienteId) return c.json({ error: 'Nessun campo modificabile' }, 400);
  const d = db(c);
  const id = c.req.param('id');
  const prima = await d.select().from(pratiche).where(eq(pratiche.id, id)).get();
  if (!prima) return c.json({ error: 'Pratica non trovata' }, 404);
  if (clienteId && !(await d.select({ id: clienti.id }).from(clienti).where(eq(clienti.id, clienteId)).get())) return c.json({ error: 'Cliente non trovato' }, 404);
  const [p] = Object.keys(set).length ? await d.update(pratiche).set(set).where(eq(pratiche.id, id)).returning() : [prima];
  // Il profilo scelto a mano vale sempre; altrimenti si ricalcola se cambia l'indirizzo, se arriva la ragione sociale o se manca il profilo
  if (clienteId && clienteId !== prima.clienteId) await spostaPratica(d, id, clienteId);
  else if (!prima.clienteId || (p.clienteEmail && (p.clienteEmail !== prima.clienteEmail || (p.clienteAzienda && !prima.clienteAzienda)))) {
    const trovato = await assegnaCliente(d, { azienda: p.clienteAzienda, nome: p.clienteNome, email: p.clienteEmail });
    if (trovato && trovato !== prima.clienteId) await spostaPratica(d, id, trovato);
  }
  return c.json(await loadPratica(d, id));
});

app.delete('/pratiche/:id', async (c) => {
  const id = c.req.param('id')!;
  const docs = await db(c).select().from(documenti).where(eq(documenti.praticaId, id)).all();
  if (c.env.FILES) await Promise.all(docs.filter((d) => d.storageKey).map((d) => c.env.FILES!.delete(d.storageKey!)));
  await db(c).batch([
    // Le mail restano nello storico del cliente e possono aprire una nuova pratica
    db(c).update(emailInbox).set({ praticaId: null, esito: 'La pratica collegata è stata eliminata' }).where(eq(emailInbox.praticaId, id)),
    db(c).delete(pratiche).where(eq(pratiche.id, id)),
  ]);
  return c.json({ ok: true });
});

app.post('/pratiche/:id/numero-file', async (c) => {
  const id = c.req.param('id')!;
  const p = await db(c).select().from(pratiche).where(eq(pratiche.id, id)).get();
  if (!p) return c.json({ error: 'Pratica non trovata' }, 404);
  if (!p.numeroFile) await db(c).update(pratiche).set({ numeroFile: await nextNumeroFile(db(c)), stato: 'attiva' }).where(eq(pratiche.id, id));
  return c.json(await loadPratica(db(c), id));
});

/** Step 4 senza CargoWise: conferma d'ordine registrata dall'operatore, numero file e chiusura dello step. */
app.post('/pratiche/:id/apri', async (c) => {
  const b = z.object({ riferimento: z.string().trim().max(80).optional(), note: z.string().trim().max(1000).optional() }).parse(await c.req.json());
  const r = await apriPratica(db(c), c.req.param('id'), { riferimento: b.riferimento || undefined, note: b.note || undefined }, c.get('utente').nome);
  return r.ok ? c.json(r.pratica) : c.json({ error: r.error }, r.status);
});

app.post('/pratiche/:id/steps/:n/complete', async (c) => {
  const r = await completeStep(db(c), c.req.param('id'), Number(c.req.param('n')), c.get('utente').nome);
  if (!r.ok) return c.json({ error: r.error, blockers: 'blockers' in r ? r.blockers : undefined }, r.status as 404);
  // Se i dati successivi sono già arrivati da CargoWise l'iter prosegue da solo
  return c.json(await avanza(db(c), c.req.param('id')));
});

app.post('/pratiche/:id/steps/:n/reopen', async (c) => {
  await reopenStep(db(c), c.req.param('id'), Number(c.req.param('n')));
  return c.json(await loadPratica(db(c), c.req.param('id')));
});

/* --------------------------------- Tracking --------------------------------- */

/** GET legge le posizioni salvate; POST cerca anche quella di adesso. */
app.on(['GET', 'POST'], '/pratiche/:id/tracking', async (c) => {
  const p = await db(c).select().from(pratiche).where(eq(pratiche.id, c.req.param('id')!)).get();
  if (!p) return c.json({ error: 'Pratica non trovata' }, 404);
  return c.json(await (c.req.method === 'POST' ? aggiornaTracking : leggiTracking)(db(c), p));
});

/* --------------------------------- CargoWise -------------------------------- */

const cambiPratica = (c: Context<App>) => async (base: string): Promise<Record<string, number>> => (await cambi(c.env, db(c), base, await getSetting(db(c), 'pricing', DEFAULT_PRICING))).rates;

async function cargowise(c: Context<App>, fn: (d: DB, id: string) => ReturnType<typeof simulaProssimo>, soloAttivo = true) {
  const d = db(c);
  const id = c.req.param('id')!;
  if (soloAttivo && (await getConnettori(d)).cargowise !== 'simulato') return c.json({ error: 'CargoWise non è ancora collegato e la simulazione è disattivata in Impostazioni' }, 409);
  const r = await fn(d, id);
  if (!r.ok) return c.json({ error: r.error }, r.status);
  return c.json({ messaggio: r.messaggio, pratica: await loadPratica(d, id) });
}
app.post('/pratiche/:id/cargowise/ricevi', (c) => cargowise(c, (d, id) => simulaProssimo(d, id, cambiPratica(c))));
app.post('/pratiche/:id/cargowise/invia', (c) => cargowise(c, simulaInvioDocumenti));
app.delete('/pratiche/:id/cargowise/simulazione', (c) => cargowise(c, azzeraSimulazione, false));

/* --------------------------------- Documenti -------------------------------- */

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

app.post('/pratiche/:id/documenti', async (c) => {
  const praticaId = c.req.param('id');
  const form = await c.req.formData();
  const file = form.get('file') as File | null;
  const tipo = String(form.get('tipo') ?? 'altro');
  if (!file) return c.json({ error: 'Nessun file' }, 400);
  if (file.size > 15 * 1024 * 1024) return c.json({ error: 'File oltre 15 MB' }, 413);
  const buf = await file.arrayBuffer();
  const key = `${praticaId}/${crypto.randomUUID()}-${file.name}`;
  if (c.env.FILES) await c.env.FILES.put(key, buf, { httpMetadata: { contentType: file.type } });

  let estratto: Record<string, unknown> | undefined;
  let estrattoDa: string | undefined;
  let llmNote: string | undefined;
  // Le bozze salvate come documento si rileggono anche senza archivio dei file
  if (file.type.startsWith('text/plain') && ['pickup_order', 'pre_alert'].includes(tipo)) estratto = { testo: new TextDecoder().decode(buf).slice(0, 50_000) };
  const extractable = form.get('estrai') === '1' && (file.type === 'application/pdf' || file.type.startsWith('image/'));
  if (extractable) {
    try {
      const parts: Part[] = [{ type: 'file', mediaType: file.type, data: toBase64(buf), name: file.name }];
      const res = await runTask(c.env, db(c), tipo === 'pod' ? 'pod_vision' : 'document_extraction', (cfg) => extractDocument(cfg, parts, tipo), praticaId);
      if (res.clientSide) llmNote = 'Estrazione assegnata al modello locale: non disponibile per i file lato server';
      else if (res.provider === 'demo') llmNote = 'Modalità demo: configura una chiave API per leggere i PDF';
      else {
        estratto = res.data as Record<string, unknown>;
        estrattoDa = `${res.provider}/${res.model}`;
      }
    } catch (e) {
      llmNote = `Estrazione non riuscita: ${(e as Error).message}`;
    }
  }
  const [row] = await db(c)
    .insert(documenti)
    .values({ praticaId, tipo, nomeFile: file.name, mime: file.type, dimensione: file.size, storageKey: c.env.FILES ? key : null, estratto, estrattoDa })
    .returning();
  if (tipo === 'fattura_passiva') await annullaVerificaFatture(db(c), praticaId);
  return c.json({ documento: row, note: llmNote }, 201);
});

app.get('/documenti/:id/file', async (c) => {
  const d = await db(c).select().from(documenti).where(eq(documenti.id, c.req.param('id'))).get();
  if (!d?.storageKey || !c.env.FILES) return c.json({ error: 'File non disponibile' }, 404);
  const obj = await c.env.FILES.get(d.storageKey);
  if (!obj) return c.json({ error: 'File non trovato' }, 404);
  return new Response(obj.body, { headers: { 'content-type': d.mime ?? 'application/octet-stream', 'content-disposition': `inline; filename="${encodeURIComponent(d.nomeFile)}"` } });
});

app.delete('/documenti/:id', async (c) => {
  const d = await db(c).select().from(documenti).where(eq(documenti.id, c.req.param('id'))).get();
  if (d?.storageKey && c.env.FILES) await c.env.FILES.delete(d.storageKey);
  await db(c).delete(documenti).where(eq(documenti.id, c.req.param('id')));
  return c.json({ ok: true });
});

/* ------------------------------ Voci economiche ------------------------------ */

/** Una nuova fattura passiva (o una tolta) rende superato il controllo già fatto. */
const annullaVerificaFatture = (d: DB, praticaId: string) => d.update(pratiche).set({ fattureVerificateAt: null, fattureVerificateDa: null }).where(eq(pratiche.id, praticaId));

const VoceInput = z.object({
  tipo: z.enum(['costo', 'ricavo']),
  fase: z.enum(['preventivo', 'consuntivo']),
  descrizione: z.string().min(1),
  categoria: z.string().default('other'),
  importo: z.number(),
  valuta: z.string().length(3),
  fornitore: z.string().nullish(),
  extra: z.boolean().default(false),
  codice: z.string().nullish(),
  numeroDocumento: z.string().trim().max(60).nullish(),
});

app.post('/pratiche/:id/voci', async (c) => {
  const praticaId = c.req.param('id');
  const v = VoceInput.parse(await c.req.json());
  const p = await db(c).select().from(pratiche).where(eq(pratiche.id, praticaId)).get();
  if (!p) return c.json({ error: 'Pratica non trovata' }, 404);
  // I consuntivi si convertono al cambio del giorno, senza la maggiorazione usata nei preventivi
  const { rates }: { rates: Record<string, number> } = v.valuta === p.valuta ? { rates: {} } : await cambi(c.env, db(c), p.valuta, await getSetting(db(c), 'pricing', DEFAULT_PRICING));
  if (v.valuta !== p.valuta && !rates[v.valuta]) return c.json({ error: `Cambio ${v.valuta}→${p.valuta} non disponibile: aggiungilo in Impostazioni` }, 400);
  await db(c).insert(vociEconomiche).values({ ...v, praticaId, importoPratica: convert(v.importo, v.valuta, p.valuta, rates) });
  if (v.tipo === 'costo' && v.fase === 'consuntivo') await annullaVerificaFatture(db(c), praticaId);
  return c.json(await loadPratica(db(c), praticaId), 201);
});

app.delete('/voci/:id', async (c) => {
  const [v] = await db(c).delete(vociEconomiche).where(eq(vociEconomiche.id, c.req.param('id'))).returning();
  if (v?.tipo === 'costo' && v.fase === 'consuntivo') await annullaVerificaFatture(db(c), v.praticaId);
  return c.json({ ok: true });
});

/** Step 13: l'operatore conferma di aver controllato le fatture passive. Le anomalie bloccanti vanno prima risolte. */
app.post('/pratiche/:id/verifica-fatture', async (c) => {
  const id = c.req.param('id');
  const data = await loadPratica(db(c), id);
  if (!data) return c.json({ error: 'Pratica non trovata' }, 404);
  const blocco = data.checkFatture.find((x) => x.severity === 'bloccante');
  if (blocco) return c.json({ error: blocco.message }, 409);
  await db(c).update(pratiche).set({ fattureVerificateAt: new Date().toISOString(), fattureVerificateDa: c.get('utente').nome }).where(eq(pratiche.id, id));
  return c.json(await loadPratica(db(c), id));
});

/** Step 3: salva il preventivo calcolato come voci economiche e fissa il totale offerta. */
app.post('/pratiche/:id/preventivo', async (c) => {
  const praticaId = c.req.param('id');
  const r = await salvaPreventivo(db(c), praticaId, (await c.req.json()) as QuoteInput);
  if (!r.ok) return c.json({ error: r.error }, 400);
  return c.json({ quote: r.quote, pratica: await loadPratica(db(c), praticaId) });
});

/* ---------------------------------- Offerte ---------------------------------- */

const DataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data non valida');

app.post('/pratiche/:id/offerte', async (c) => {
  const b = z.object({ validaFino: DataIso.optional(), transitTime: z.string().max(80).nullish(), note: z.string().max(4000).optional() }).parse(await c.req.json());
  const r = await emettiOfferta(db(c), c.req.param('id'), b, new URL(c.req.url).origin, c.get('utente').nome);
  if (!r.ok) return c.json({ error: r.error }, r.status);
  return c.json({ offertaId: r.offerta.id, pratica: await loadPratica(db(c), c.req.param('id')) }, 201);
});

const offertaPerId = (c: Context<App>) => db(c).select().from(offerte).where(eq(offerte.id, c.req.param('id')!)).get();

/** Il cliente ha confermato per telefono o per mail: l'operatore registra l'accettazione. */
app.post('/offerte/:id/accetta', async (c) => {
  const o = await offertaPerId(c);
  if (!o) return c.json({ error: 'Offerta non trovata' }, 404);
  const r = await accettaOfferta(db(c), o, { da: o.dati.cliente.nome ?? o.dati.cliente.azienda ?? 'cliente', via: 'operatore' });
  if (!r.ok) return c.json({ error: r.error }, r.status);
  return c.json(await loadPratica(db(c), o.praticaId));
});

/** Bozza in Gmail con il PDF (impaginato dal browser) già allegato. */
app.post('/offerte/:id/bozza-gmail', async (c) => {
  const b = z.object({ to: EmailSchema, subject: z.string().min(1).max(300), body: z.string().max(20000), pdf: z.string().min(100).max(8_000_000).regex(/^[A-Za-z0-9+/=]+$/), nomeFile: z.string().max(120) }).parse(await c.req.json());
  const tutte = await caselle(c.env, db(c));
  if (!tutte.length) return c.json({ error: 'Gmail non è collegato: scarica la mail con allegato' }, 400);
  const o = await offertaPerId(c);
  if (!o) return c.json({ error: 'Offerta non trovata' }, 404);
  const casella = await creaBozzaGmail(c.env, tutte, o.dati.direzione, { to: b.to, subject: b.subject, body: b.body, allegato: { nome: b.nomeFile, base64: b.pdf } });
  return c.json({ ok: true, casella });
});

/** Pop-up «Offerta accettata»: conferme arrivate dal link e non ancora prese in carico. */
app.get('/notifiche', async (c) => {
  const rows = await db(c)
    .select({ id: offerte.id, praticaId: offerte.praticaId, dati: offerte.dati, accettataDa: offerte.accettataDa, accettataAt: offerte.accettataAt })
    .from(offerte)
    .where(and(eq(offerte.stato, 'accettata'), eq(offerte.notificaVista, false)))
    .orderBy(offerte.accettataAt)
    .limit(20)
    .all();
  return c.json(rows);
});
app.post('/notifiche/:id/vista', async (c) => {
  await db(c).update(offerte).set({ notificaVista: true }).where(eq(offerte.id, c.req.param('id')));
  return c.json({ ok: true });
});

/** Pagina pubblica aperta dal comando «Accetta offerta» del PDF. Il GET non conferma nulla: gli antivirus aprono i link. */
const offertaPerToken = (c: Context<App>) => db(c).select().from(offerte).where(eq(offerte.token, c.req.param('token')!)).get();

app.get('/public/offerta/:token', async (c) => {
  const o = await offertaPerToken(c);
  return o ? c.body(paginaOfferta(o), 200, PAGINA_HEADERS) : c.body(paginaMessaggio('Offerta non trovata', 'Il link non è valido o non è completo.'), 404, PAGINA_HEADERS);
});

app.post('/public/offerta/:token', async (c) => {
  const o = await offertaPerToken(c);
  if (!o) return c.body(paginaMessaggio('Offerta non trovata', 'Il link non è valido o non è completo.'), 404, PAGINA_HEADERS);
  const testo = (max: number) => z.string().trim().max(max).optional().transform((s) => s || undefined);
  const b = z.object({ da: z.string().trim().min(2).max(120), ritiro: testo(1000), consegna: testo(1000), referente: testo(300), note: testo(1000) }).safeParse(await c.req.parseBody());
  if (!b.success) return c.body(paginaOfferta(o, 'Indicate il nome di chi conferma.'), 400, PAGINA_HEADERS);
  const r = await accettaOfferta(db(c), o, { ...b.data, via: 'link' });
  const agg = (await offertaPerToken(c))!;
  return c.body(paginaOfferta(agg, r.ok ? undefined : r.error), r.ok ? 200 : r.status, PAGINA_HEADERS);
});

/* --------------------------- Bozze e controlli AI --------------------------- */

app.post('/pratiche/:id/bozza', async (c) => {
  const { kind } = z.object({ kind: z.enum(['richiesta_dati_mancanti', 'offerta', 'pickup', 'pre_alert', 'avviso_cliente']) }).parse(await c.req.json());
  const data = await loadPratica(db(c), c.req.param('id'));
  if (!data) return c.json({ error: 'Pratica non trovata' }, 404);
  const p = data.pratica;
  const ultima = data.offerte[0];
  const context = {
    numeroFile: p.numeroFile,
    cliente: { nome: p.clienteNome, azienda: p.clienteAzienda, email: p.clienteEmail },
    modalita: p.modalita,
    incoterm: p.incoterm,
    origine: p.origine,
    destinazione: p.destinazione,
    merce: p.merce,
    pesoKg: p.pesoKg,
    cbm: p.cbm,
    booking: { vettore: p.vettore, ref: p.bookingRef, etd: p.etd, eta: p.eta },
    totaleOfferta: p.totaleOfferta ? `${p.totaleOfferta} ${p.valuta}` : null,
    offerta: ultima ? { numero: ultima.dati.numero, transitTime: ultima.dati.transitTime, validaFino: ultima.validaFino, voci: ultima.dati.voci.map((v) => `${v.label}: ${v.importo} ${ultima.valuta}`), linkAccettazione: ultima.dati.linkAccettazione, allegato: 'offerta in PDF' } : null,
    datiMancanti: p.rfq?.missingFields ?? [],
    documenti: data.documenti.map((d) => d.tipo),
  };
  const res = await runTask(c.env, db(c), 'drafting', (cfg) => draftEmail(cfg, kind as DraftKind, context, p.rfq?.language ?? 'it'), p.id);
  return c.json({ ...res, context });
});

app.post('/pratiche/:id/cross-check', async (c) => {
  const praticaId = c.req.param('id');
  const docs = await db(c).select().from(documenti).where(eq(documenti.praticaId, praticaId)).all();
  const usable = docs.filter((d) => d.estratto && ['commercial_invoice', 'packing_list', 'bl_draft', 'awb_draft', 'cmr'].includes(d.tipo));
  if (usable.length < 2) return c.json({ error: 'Servono almeno due documenti letti dall’AI (fattura, packing list, B/L, AWB o CMR)' }, 400);
  const res = await runTask(c.env, db(c), 'cross_check', (cfg) => crossCheck(cfg, usable.map((d) => ({ name: `${d.tipo} – ${d.nomeFile}`, data: d.estratto }))), praticaId);
  if (!res.clientSide) {
    // Senza LLM si confrontano i campi principali a regole
    if (res.provider === 'demo') res.data = confrontaDocumenti(usable.map((d) => ({ name: DOC_LABELS[d.tipo as DocType], data: d.estratto })));
    const alerts = res.data.discrepancies.map((x) => ({ severity: x.severity, message: `${x.field}: ${x.suggestion}` }));
    await db(c).update(checklistStep).set({ alertAi: alerts }).where(and(eq(checklistStep.praticaId, praticaId), eq(checklistStep.step, 8)));
  }
  return c.json(res);
});

/* ---------------------------------- Clienti ---------------------------------- */

const testoCliente = (max: number) => z.string().trim().max(max).nullish().transform((s) => (s === undefined ? undefined : s || null));

app.get('/clienti', async (c) => c.json(await elencoClienti(db(c), c.req.query('q')?.trim())));
app.post('/clienti/allinea', async (c) => c.json(await allineaClienti(db(c))));

app.get('/clienti/:id', async (c) => {
  const r = await schedaCliente(db(c), c.req.param('id'));
  return r ? c.json(r) : c.json({ error: 'Cliente non trovato' }, 404);
});

app.patch('/clienti/:id', async (c) => {
  const b = z.object({ nome: z.string().trim().min(1, 'Il nome non può essere vuoto').max(160).optional(), telefono: testoCliente(60), indirizzo: testoCliente(300), piva: testoCliente(40), note: testoCliente(5000) }).parse(await c.req.json());
  await modificaCliente(db(c), c.req.param('id'), b);
  return c.json({ ok: true });
});

app.post('/clienti/:id/contatti', async (c) => {
  const b = z.object({ email: EmailSchema, nome: testoCliente(120) }).parse(await c.req.json());
  const errore = await aggiungiContatto(db(c), c.req.param('id'), b);
  return errore ? c.json({ error: errore }, 409) : c.json({ ok: true }, 201);
});

app.delete('/clienti/:id/contatti/:contatto', async (c) => {
  await db(c).delete(clientiContatti).where(and(eq(clientiContatti.id, c.req.param('contatto')), eq(clientiContatti.clienteId, c.req.param('id'))));
  return c.json({ ok: true });
});

/** Unisce il profilo a un altro: quello dell'indirizzo sparisce. */
app.post('/clienti/:id/unisci', async (c) => {
  const { con } = z.object({ con: z.string().min(1) }).parse(await c.req.json());
  return (await unisciClienti(db(c), c.req.param('id'), con)) ? c.json({ id: con }) : c.json({ error: 'Scegli un altro cliente' }, 400);
});

/* --------------------------------- Tariffari -------------------------------- */

app.get('/tariffari', async (c) => c.json(await db(c).select().from(tariffari).orderBy(desc(tariffari.createdAt)).all()));
app.post('/tariffari', async (c) => {
  const body = (await c.req.json()) as typeof tariffari.$inferInsert;
  const [row] = await db(c).insert(tariffari).values(body).returning();
  return c.json(row, 201);
});
app.delete('/tariffari/:id', async (c) => {
  await db(c).delete(tariffari).where(eq(tariffari.id, c.req.param('id')));
  return c.json({ ok: true });
});

/* -------------------------------- Dashboard --------------------------------- */

app.get('/dashboard', async (c) => {
  const d = db(c);
  const macro = c.req.query('macro');
  const perLevel = await d
    .select({ livello: pratiche.livello, modalita: pratiche.modalita, n: sql<number>`count(*)` })
    .from(pratiche)
    .where(or(eq(pratiche.stato, 'attiva'), eq(pratiche.stato, 'bozza')))
    .groupBy(pratiche.livello, pratiche.modalita)
    .all();
  const stati = await d.select({ stato: pratiche.stato, n: sql<number>`count(*)` }).from(pratiche).groupBy(pratiche.stato).all();
  const rfqTime = await d
    .select({ h: sql<number>`avg((julianday(${checklistStep.completatoAt}) - julianday(${pratiche.createdAt})) * 24)` })
    .from(checklistStep)
    .innerJoin(pratiche, eq(pratiche.id, checklistStep.praticaId))
    .where(and(eq(checklistStep.step, 3), eq(checklistStep.stato, 'completato')))
    .get();
  const margin = await d
    .select({
      ricavi: sql<number>`coalesce(sum(case when tipo='ricavo' then importo_pratica end),0)`,
      costi: sql<number>`coalesce(sum(case when tipo='costo' then importo_pratica end),0)`,
    })
    .from(vociEconomiche)
    .where(eq(vociEconomiche.fase, 'preventivo'))
    .get();
  const inbox = await d.select({ n: sql<number>`count(*)` }).from(emailInbox).where(inArray(emailInbox.stato, ['nuova', 'errore'])).get();
  const since = new Date(Date.now() - 864e5).toISOString();
  const llm = await d
    .select({ calls: sql<number>`count(*)`, tokens: sql<number>`coalesce(sum(input_tokens + output_tokens),0)` })
    .from(llmRuns)
    .where(gte(llmRuns.createdAt, since))
    .get();
  // Cose da gestire e agenda: calcolate sulle pratiche aperte (PoC: fino a 100)
  const aperte = await d.select().from(pratiche).where(or(eq(pratiche.stato, 'attiva'), eq(pratiche.stato, 'bozza'))).orderBy(pratiche.createdAt).limit(100).all();
  // Due letture per tutte le pratiche: D1 limita le query per richiesta
  const inCorso = or(eq(pratiche.stato, 'attiva'), eq(pratiche.stato, 'bozza'));
  const [passi, docs] = await Promise.all([
    d.select({ praticaId: checklistStep.praticaId, step: checklistStep.step }).from(checklistStep).innerJoin(pratiche, eq(pratiche.id, checklistStep.praticaId)).where(and(inCorso, eq(checklistStep.stato, 'completato'))).all(),
    d.selectDistinct({ praticaId: documenti.praticaId, tipo: documenti.tipo }).from(documenti).innerJoin(pratiche, eq(pratiche.id, documenti.praticaId)).where(inCorso).all(),
  ]);
  const attenzione = [];
  const visibili = macro ? aperte.filter((p) => macroOf(p.modalita) === macro) : aperte;
  for (const p of visibili) {
    const done = passi.filter((s) => s.praticaId === p.id).map((s) => s.step);
    const next = STEPS.find((s) => !done.includes(s.n));
    if (!next) continue;
    const bl = stepBlockers(next.n, gateContext(p, done, docs.filter((x) => x.praticaId === p.id)));
    attenzione.push({ praticaId: p.id, numeroFile: p.numeroFile, cliente: p.clienteAzienda ?? p.clienteNome, origine: p.origine, destinazione: p.destinazione, modalita: p.modalita, adr: p.adr, step: { n: next.n, title: next.title }, motivo: bl[0]?.message ?? null, bloccata: bl.length > 0, createdAt: p.createdAt });
  }
  const agenda = visibili
    .flatMap((p) => [
      p.etd && !p.atd ? { praticaId: p.id, numeroFile: p.numeroFile, cliente: p.clienteAzienda, tipo: 'partenza', data: p.etd, origine: p.origine, destinazione: p.destinazione, modalita: p.modalita, vettore: p.vettore } : null,
      p.eta && !p.ata ? { praticaId: p.id, numeroFile: p.numeroFile, cliente: p.clienteAzienda, tipo: 'arrivo', data: p.eta, origine: p.origine, destinazione: p.destinazione, modalita: p.modalita, vettore: p.vettore } : null,
    ])
    .filter(Boolean)
    .sort((a, b) => a!.data.localeCompare(b!.data))
    .slice(0, 8);
  const n = Object.fromEntries(stati.map((s) => [s.stato, s.n]));
  const won = (n.attiva ?? 0) + (n.chiusa ?? 0);
  const conta = (f: (x: (typeof perLevel)[number]) => boolean) => perLevel.filter(f).reduce((a, x) => a + x.n, 0);
  return c.json({
    macro: Object.fromEntries(MACROS.map((m) => [m.id, conta((x) => macroOf(x.modalita) === m.id)])),
    livelli: LEVELS.map((l) => ({ ...l, pratiche: conta((x) => x.livello === l.n && (!macro || macroOf(x.modalita) === macro)), steps: STEPS.filter((s) => s.level === l.n).map((s) => s.n) })),
    stati: n,
    attenzione: attenzione.sort((a, b) => Number(b.bloccata) - Number(a.bloccata) || a.createdAt.localeCompare(b.createdAt)).slice(0, 8),
    agenda,
    kpi: {
      attive: conta(() => true),
      inQuotazione: conta((x) => x.livello === 1),
      inViaggio: conta((x) => x.livello === 4),
      arrivi: aperte.filter((p) => p.eta && !p.ata).length,
      tempoRispostaRfqOre: rfqTime?.h ? Math.round(rfqTime.h * 10) / 10 : null,
      winRate: won + (n.persa ?? 0) ? Math.round((won / (won + (n.persa ?? 0))) * 100) : null,
      marginePreventivato: margin ? Math.round((margin.ricavi - margin.costi) * 100) / 100 : 0,
      emailDaGestire: inbox?.n ?? 0,
      chiamateLlm24h: llm?.calls ?? 0,
      tokenLlm24h: llm?.tokens ?? 0,
    },
  });
});

/* ---------------------------------- Inbox ----------------------------------- */

app.get('/inbox', async (c) => c.json(await elencoInbox(db(c))));

/** Inserisce manualmente un'email (utile senza Gmail collegato, e per le prove). */
app.post('/inbox', async (c) => {
  const b = z.object({ mittente: z.string().optional(), oggetto: z.string().optional(), corpo: z.string().min(5), direzione: z.enum(['import', 'export']).nullish() }).parse(await c.req.json());
  const agente = agenteDi(await elencoAgenti(db(c)), b.mittente);
  const [row] = await db(c)
    .insert(emailInbox)
    .values({ ...b, clienteId: agente ? null : (await clienteDaMittente(db(c), b.mittente))?.id, messageId: `manuale-${crypto.randomUUID()}`, ricevutaAt: new Date().toISOString(), classificazione: classificaMail(b) })
    .returning();
  return c.json(row, 201);
});

app.post('/inbox/poll', async (c) => {
  const tutte = await caselle(c.env, db(c));
  if (!tutte.length) return c.json({ error: 'Nessuna casella collegata: collega Gmail da Impostazioni' }, 400);
  const r = await importaPosta(c.env, db(c), tutte);
  if (r.errori.length === tutte.length) return c.json({ error: r.errori.join(' · ') }, 502);
  return c.json(r);
});

/** Avvia le procedure per la prossima mail in attesa: «Controlla ora» la chiama finché ne restano. */
app.post('/inbox/prossima', async (c) => c.json(await elaboraProssima(c.env, db(c), new URL(c.req.url).origin)));

/** Avvio chiesto dall'operatore per una mail precisa. */
app.post('/inbox/:id/avvia', async (c) => {
  const d = db(c);
  const livello = await getAutomazione(d);
  const r = await elaboraMail({ env: c.env, d, livello: livello === 'proposta' ? 'pratica' : livello, origine: new URL(c.req.url).origin, da: c.get('utente').nome }, c.req.param('id'), true);
  return r.ok ? c.json(r) : c.json({ error: r.error }, 409);
});

/* ------------------------------- Account Gmail ------------------------------- */

const COOKIE_STATO = 'cn_gmail';
const cookieStato = (c: Context<App>, v: string, secondi: number) => `${COOKIE_STATO}=${v}; Path=/api/gmail; HttpOnly; SameSite=Lax; Max-Age=${secondi}${new URL(c.req.url).protocol === 'https:' ? '; Secure' : ''}`;

/** Porta alla pagina di consenso di Google. Il cookie lega il ritorno a chi è partito da qui. */
app.get('/gmail/collega', soloAdmin, (c) => {
  if (!oauthPronto(c.env)) return c.redirect('/impostazioni?gmail=credenziali');
  const stato = crypto.randomUUID();
  c.header('set-cookie', cookieStato(c, stato, 600));
  return c.redirect(urlConsenso(c.env, new URL(c.req.url).origin, stato));
});

app.get('/gmail/ritorno', soloAdmin, async (c) => {
  const atteso = (c.req.header('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE_STATO}=([\\w-]+)`))?.[1];
  c.header('set-cookie', cookieStato(c, '', 0));
  const { code, state, error } = c.req.query();
  const esito = !atteso || state !== atteso ? 'scaduto' : error || !code ? 'negato' : await collega(c.env, db(c), code, new URL(c.req.url).origin);
  return c.redirect(`/impostazioni?gmail=${esito}`);
});

app.delete('/gmail', soloAdmin, async (c) => {
  await scollega(c.env, db(c));
  return c.json({ ok: true });
});

app.get('/health', (c) => c.json({ ok: true, version: '2.0.0-poc' }));

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    // Il giro in cui si aggiorna il database finisce qui, per restare nei limiti di query del piano gratuito
    if (await migra(env.DB)) return;
    const d = getDb(env.DB);
    const minuto = new Date(event.scheduledTime).getUTCMinutes();
    if (minuto === 0) ctx.waitUntil(purgeExpired(d).catch(() => {}));
    if (minuto % 15 === 0) ctx.waitUntil(pulisciPosta(d).catch((e) => console.error('Pulizia posta', e)));
    if (minuto % 15 === 4) ctx.waitUntil(giroAgenti(env, d).catch((e) => console.error('Agenti', e)));
    if (minuto % 5 === 2) ctx.waitUntil(giroSiti(env, d).catch((e) => console.error('Siti agenti', e)));
    if (minuto % 30 === 7) ctx.waitUntil(giroTracking(d).catch((e) => console.error('Tracking', e)));
    ctx.waitUntil(giroPosta(env, d, minuto).catch((e) => console.error('Posta', e)));
  },
} satisfies ExportedHandler<Env>;
