import {
  DEFAULT_ZRH,
  LEVELS,
  STEPS,
  stepBlockers,
  buildAirExwZrhLines,
  chargeableWeight,
  confrontaDocumenti,
  crossCheck,
  draftEmail,
  extractCarrierQuote,
  extractDocument,
  extractRfq,
  macroOf,
  modesOf,
  MACROS,
  priceQuote,
  complete,
  listModels,
  PROVIDERS,
  DOC_LABELS,
  type DocType,
  type ProviderId,
  type CostLine,
  type DraftKind,
  type Part,
  type QuoteInput,
  type RfqExtraction,
  type TaskId,
} from '@cargonova/core';
import { and, desc, eq, gte, inArray, like, or, sql } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { getDb, type DB } from './db/client';
import { checklistStep, documenti, emailInbox, impostazioni, llmRuns, offerte, pratiche, tariffari, utenti, vociEconomiche } from './db/schema';
import { EmailSchema, PasswordSchema, checkLogin, countUtenti, currentUser, endSession, hashPassword, pubblico, purgeExpired, revokeSessions, startSession, verifyPassword, type Utente } from './auth';
import type { Env } from './env';
import { cambi } from './fx';
import { caselle, classify, creaBozzaGmail, fetchUnread, gmailConfigured, markProcessed } from './gmail';
import { getRouting, keyFor, logRun, providerStatus, resolveTask } from './llm';
import { PAGINA_HEADERS, accettaOfferta, emettiOfferta, getAzienda, oggi, paginaMessaggio, paginaOfferta } from './offerte';
import { azzeraSimulazione, simulaInvioDocumenti, simulaProssimo } from './connettori/cargowise';
import { cercaNoli, vettoriCollegati } from './connettori/noli';
import { avanza, completeStep, convert, createPratica, gateContext, loadPratica, nextNumeroFile, praticaFromRfq, reopenStep } from './services';

type App = { Bindings: Env; Variables: { db: DB; utente: Utente } };
const app = new Hono<App>().basePath('/api');
const db = (c: Context<App>) => c.get('db');

/** Percorsi raggiungibili senza aver fatto l'accesso */
const PUBLIC = new Set(['/api/health', '/api/auth/status', '/api/auth/login', '/api/auth/setup', '/api/auth/logout']);

app.use('*', async (c, next) => {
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

const DEFAULT_PRICING = {
  quoteCurrency: 'CHF',
  fx: { USD: 0.86, EUR: 0.94 } as Record<string, number>,
  /** Maggiorazione prudenziale sui cambi, in % */
  fxMarkupPct: 2,
  marginPct: 10,
  marginFixed: 0,
  zrh: DEFAULT_ZRH,
};

/** Finché le API non sono collegate si può lavorare con dati finti, oppure spegnere il simulatore. */
const ConnettoriInput = z.object({ noli: z.enum(['simulato', 'off']), cargowise: z.enum(['simulato', 'off']) });
type Connettori = z.infer<typeof ConnettoriInput>;
const DEFAULT_CONNETTORI: Connettori = { noli: 'simulato', cargowise: 'simulato' };
const getConnettori = (d: DB) => getSetting(d, 'connettori', DEFAULT_CONNETTORI);

async function getSetting<T>(d: DB, key: string, fallback: T): Promise<T> {
  const row = await d.select().from(impostazioni).where(eq(impostazioni.chiave, key)).get();
  return row ? ({ ...fallback, ...(row.valore as object) } as T) : fallback;
}

app.get('/settings', async (c) => {
  return c.json({
    llm_routing: await getRouting(db(c)),
    pricing: await getSetting(db(c), 'pricing', DEFAULT_PRICING),
    gmail: { configured: gmailConfigured(c.env), caselle: caselle(c.env).map((x) => x.id) },
    connettori: { ...(await getConnettori(db(c))), vettori: vettoriCollegati(c.env) },
  });
});

app.put('/settings/:key', soloAdmin, async (c) => {
  const key = c.req.param('key')!;
  if (!['llm_routing', 'pricing', 'connettori'].includes(key)) return c.json({ error: 'Impostazione sconosciuta' }, 400);
  const valore = key === 'connettori' ? ConnettoriInput.parse(await c.req.json()) : await c.req.json();
  await db(c)
    .insert(impostazioni)
    .values({ chiave: key, valore })
    .onConflictDoUpdate({ target: impostazioni.chiave, set: { valore, updatedAt: new Date().toISOString() } });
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
  logo: immagineUrl('image/png|image/jpeg', 420_000, 'Logo'),
  sfondo: immagineUrl('application/pdf|image/png|image/jpeg', 1_400_000, 'Carta intestata'),
  margineAltoMm: z.number().min(10).max(120),
  margineBassoMm: z.number().min(10).max(100),
});

app.put('/azienda', soloAdmin, async (c) => {
  const valore = AziendaInput.parse(await c.req.json());
  await db(c)
    .insert(impostazioni)
    .values({ chiave: 'azienda', valore })
    .onConflictDoUpdate({ target: impostazioni.chiave, set: { valore, updatedAt: new Date().toISOString() } });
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

/** Esegue un compito LLM registrando l'esito. */
async function runTask<T>(c: Context<App>, task: TaskId, fn: (cfg: Awaited<ReturnType<typeof resolveTask>>['cfg']) => Promise<{ data: T; raw: { provider: string; model: string; usage: { inputTokens?: number; outputTokens?: number }; latencyMs: number } }>, praticaId?: string) {
  const r = await resolveTask(c.env, db(c), task);
  if (r.clientSide) return { clientSide: true as const, model: r.cfg.model };
  try {
    const out = await fn(r.cfg);
    await logRun(db(c), { task, provider: out.raw.provider, model: out.raw.model, inputTokens: out.raw.usage.inputTokens, outputTokens: out.raw.usage.outputTokens, latencyMs: out.raw.latencyMs, ok: true, praticaId });
    return { clientSide: false as const, data: out.data, provider: out.raw.provider, model: out.raw.model, fallback: r.fallback, latencyMs: out.raw.latencyMs };
  } catch (e) {
    await logRun(db(c), { task, provider: r.cfg.provider, model: r.cfg.model, ok: false, errore: (e as Error).message.slice(0, 500), praticaId });
    throw e;
  }
}

/* ------------------------------------ RFQ ----------------------------------- */

app.post('/rfq/parse', async (c) => {
  const { text } = z.object({ text: z.string().min(10) }).parse(await c.req.json());
  const res = await runTask(c, 'rfq_extraction', (cfg) => extractRfq(cfg, text));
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
    .object({ mode: z.enum(['air', 'sea_lcl', 'sea_fcl', 'road', 'express']), grossKg: z.number().min(0), cbm: z.number().min(0), origine: z.string().max(120).nullish(), destinazione: z.string().max(120).nullish() })
    .parse(await c.req.json());
  return c.json(await cercaNoli(c.env, { ...r, oggi: oggi() }, (await getConnettori(db(c))).noli === 'simulato'));
});

app.post('/quote/carrier-parse', async (c) => {
  const { text, grossKg, cbm } = z.object({ text: z.string().min(10), grossKg: z.number().optional(), cbm: z.number().optional() }).parse(await c.req.json());
  const res = await runTask(c, 'carrier_quote', (cfg) => extractCarrierQuote(cfg, text));
  if (res.clientSide) return c.json(res);
  const q = res.data;
  const pricing = await getSetting(db(c), 'pricing', DEFAULT_PRICING);
  const mode = q.mode === 'unknown' ? 'air' : q.mode;
  const kg = q.chargeableKg ?? chargeableWeight(mode, grossKg ?? q.grossKg ?? 0, cbm ?? q.cbm ?? 0);
  const freight = q.charges.find((x) => x.category === 'freight' && x.basis === 'per_kg');
  // Preset v1 (aereo → ZRH) se la quotazione è aerea e la destinazione è Zurigo, altrimenti voci 1:1.
  let lines: CostLine[];
  if (mode === 'air' && /ZRH|ZUR/i.test(q.destination ?? q.routing ?? '') && freight) {
    const pick = (re: RegExp) => q.charges.find((x) => re.test(x.label));
    lines = buildAirExwZrhLines(
      { ratePerKg: freight.rate, currency: freight.currency, terminalPerKg: pick(/terminal/i)?.rate, docHandlingFlat: pick(/doc|handl/i)?.rate, truckingFlat: pick(/truck|trasporto/i)?.rate },
      kg,
      pricing.zrh,
    );
  } else {
    lines = q.charges.map((x, i) => ({ code: `L${i + 1}`, label: x.label, category: x.category, basis: x.basis, rate: x.rate, currency: x.currency, minimum: x.minimum ?? undefined, source: 'llm' as const }));
  }
  return c.json({ ...res, mode, chargeableKg: kg, lines });
});

/* ---------------------------------- Pratiche --------------------------------- */

/** Somma dei costi della pratica nella sua valuta; null se non ci sono voci. */
const sommaCosti = (fase: 'preventivo' | 'consuntivo') =>
  sql<number | null>`(select round(sum(v.importo_pratica), 2) from ${vociEconomiche} v where v.pratica_id = "pratiche"."id" and v.tipo = 'costo' and v.fase = ${fase})`;

app.get('/pratiche', async (c) => {
  const { livello, stato, q, macro, direzione } = c.req.query();
  const conds = [];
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

const PATCHABLE = ['clienteNome', 'clienteAzienda', 'clienteEmail', 'modalita', 'direzione', 'incoterm', 'origine', 'destinazione', 'pesoKg', 'cbm', 'adr', 'vettore', 'bookingRef', 'volo', 'awb', 'etd', 'atd', 'eta', 'ata', 'valuta', 'note', 'stato'] as const;

app.patch('/pratiche/:id', async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const set = Object.fromEntries(Object.entries(body).filter(([k]) => (PATCHABLE as readonly string[]).includes(k)));
  if (!Object.keys(set).length) return c.json({ error: 'Nessun campo modificabile' }, 400);
  await db(c).update(pratiche).set(set).where(eq(pratiche.id, c.req.param('id')));
  return c.json(await loadPratica(db(c), c.req.param('id')));
});

app.delete('/pratiche/:id', async (c) => {
  const id = c.req.param('id')!;
  const docs = await db(c).select().from(documenti).where(eq(documenti.praticaId, id)).all();
  if (c.env.FILES) await Promise.all(docs.filter((d) => d.storageKey).map((d) => c.env.FILES!.delete(d.storageKey!)));
  await db(c).delete(pratiche).where(eq(pratiche.id, id));
  return c.json({ ok: true });
});

app.post('/pratiche/:id/numero-file', async (c) => {
  const id = c.req.param('id')!;
  const p = await db(c).select().from(pratiche).where(eq(pratiche.id, id)).get();
  if (!p) return c.json({ error: 'Pratica non trovata' }, 404);
  if (!p.numeroFile) await db(c).update(pratiche).set({ numeroFile: await nextNumeroFile(db(c)), stato: 'attiva' }).where(eq(pratiche.id, id));
  return c.json(await loadPratica(db(c), id));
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
  const extractable = form.get('estrai') === '1' && (file.type === 'application/pdf' || file.type.startsWith('image/'));
  if (extractable) {
    try {
      const parts: Part[] = [{ type: 'file', mediaType: file.type, data: toBase64(buf), name: file.name }];
      const res = await runTask(c, tipo === 'pod' ? 'pod_vision' : 'document_extraction', (cfg) => extractDocument(cfg, parts, tipo), praticaId);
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
  const input = (await c.req.json()) as QuoteInput;
  const r = priceQuote(input);
  // Una voce senza cambio verrebbe esclusa dal totale: meglio non salvare un prezzo troppo basso
  if (r.lines.length !== input.lines.length) return c.json({ error: r.warnings[0] ?? 'Preventivo incompleto' }, 400);
  const d = db(c);
  await d.delete(vociEconomiche).where(and(eq(vociEconomiche.praticaId, praticaId), eq(vociEconomiche.fase, 'preventivo')));
  const rows = [
    ...r.lines.map((l) => ({ praticaId, tipo: 'costo' as const, fase: 'preventivo' as const, codice: l.code, descrizione: l.label, categoria: l.category, importo: l.amount, valuta: l.currency, importoPratica: l.amountQuote, fonte: l.source })),
    { praticaId, tipo: 'ricavo' as const, fase: 'preventivo' as const, codice: 'OFFERTA', descrizione: 'Totale offerta cliente', categoria: 'other', importo: r.sellTotal, valuta: r.currency, importoPratica: r.sellTotal, fonte: 'calcolo' },
  ];
  // D1 accetta al massimo 100 parametri per query: una insert per riga, in un'unica transazione batch.
  const [first, ...rest] = rows.map((row) => d.insert(vociEconomiche).values(row));
  await d.batch([first, ...rest]);
  await d.update(pratiche).set({ totaleOfferta: r.sellTotal, valuta: r.currency, preventivo: input }).where(eq(pratiche.id, praticaId));
  return c.json({ quote: r, pratica: await loadPratica(d, praticaId) });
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
  if (!gmailConfigured(c.env)) return c.json({ error: 'Gmail non è collegato: scarica la mail con allegato' }, 400);
  const o = await offertaPerId(c);
  if (!o) return c.json({ error: 'Offerta non trovata' }, 404);
  const casella = await creaBozzaGmail(c.env, o.dati.direzione, { to: b.to, subject: b.subject, body: b.body, allegato: { nome: b.nomeFile, base64: b.pdf } });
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
  const res = await runTask(c, 'drafting', (cfg) => draftEmail(cfg, kind as DraftKind, context, p.rfq?.language ?? 'it'), p.id);
  return c.json({ ...res, context });
});

app.post('/pratiche/:id/cross-check', async (c) => {
  const praticaId = c.req.param('id');
  const docs = await db(c).select().from(documenti).where(eq(documenti.praticaId, praticaId)).all();
  const usable = docs.filter((d) => d.estratto && ['commercial_invoice', 'packing_list', 'bl_draft', 'awb_draft', 'cmr'].includes(d.tipo));
  if (usable.length < 2) return c.json({ error: 'Servono almeno due documenti letti dall’AI (fattura, packing list, B/L, AWB o CMR)' }, 400);
  const res = await runTask(c, 'cross_check', (cfg) => crossCheck(cfg, usable.map((d) => ({ name: `${d.tipo} – ${d.nomeFile}`, data: d.estratto }))), praticaId);
  if (!res.clientSide) {
    // Senza LLM si confrontano i campi principali a regole
    if (res.provider === 'demo') res.data = confrontaDocumenti(usable.map((d) => ({ name: DOC_LABELS[d.tipo as DocType], data: d.estratto })));
    const alerts = res.data.discrepancies.map((x) => ({ severity: x.severity, message: `${x.field}: ${x.suggestion}` }));
    await db(c).update(checklistStep).set({ alertAi: alerts }).where(and(eq(checklistStep.praticaId, praticaId), eq(checklistStep.step, 8)));
  }
  return c.json(res);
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
  const inbox = await d.select({ n: sql<number>`count(*)` }).from(emailInbox).where(eq(emailInbox.stato, 'nuova')).get();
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

app.get('/inbox', async (c) => c.json(await db(c).select().from(emailInbox).orderBy(desc(emailInbox.createdAt)).limit(100).all()));

/** Inserisce manualmente un'email (utile senza Gmail configurato, e per i test). */
app.post('/inbox', async (c) => {
  const b = z.object({ mittente: z.string().optional(), oggetto: z.string().optional(), corpo: z.string().min(5), direzione: z.enum(['import', 'export']).nullish() }).parse(await c.req.json());
  const [row] = await db(c)
    .insert(emailInbox)
    .values({ ...b, messageId: `manuale-${crypto.randomUUID()}`, ricevutaAt: new Date().toISOString(), classificazione: classify(b.corpo) })
    .returning();
  return c.json(row, 201);
});

app.post('/inbox/poll', async (c) => {
  if (!gmailConfigured(c.env)) return c.json({ error: 'Gmail non configurato: imposta i secret GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET e almeno un GMAIL_REFRESH_TOKEN (anche _IMPORT o _EXPORT)' }, 400);
  return c.json(await pollInbox(c.env));
});

/** Trasforma un'email in pratica: estrazione RFQ + scheda in bozza + email come documento. */
app.post('/inbox/:id/convert', async (c) => {
  const d = db(c);
  const mail = await d.select().from(emailInbox).where(eq(emailInbox.id, c.req.param('id'))).get();
  if (!mail?.corpo) return c.json({ error: 'Email non trovata' }, 404);
  const res = await runTask(c, 'rfq_extraction', (cfg) => extractRfq(cfg, mail.corpo!));
  if (res.clientSide) return c.json(res);
  const base = praticaFromRfq(res.data, mail.mittente ?? undefined, (await getAzienda(d)).paese);
  const id = await createPratica(d, { ...base, direzione: mail.direzione ?? base.direzione, origineRichiesta: 'email' });
  await d.insert(documenti).values({ praticaId: id, tipo: 'rfq_email', nomeFile: `${mail.oggetto ?? 'email'}.txt`, mime: 'text/plain', dimensione: mail.corpo.length, estratto: { testo: mail.corpo, mittente: mail.mittente } });
  await d.update(emailInbox).set({ stato: 'elaborata', praticaId: id }).where(eq(emailInbox.id, mail.id));
  return c.json({ id, extraction: res.data, provider: res.provider, fallback: res.fallback }, 201);
});

async function pollInbox(env: Env) {
  const d = getDb(env.DB);
  let nuove = 0;
  let lette = 0;
  const errori: string[] = [];
  for (const casella of caselle(env)) {
    // Una casella con l'accesso scaduto non deve fermare le altre
    try {
      const r = await pollCasella(env, d, casella);
      nuove += r.nuove;
      lette += r.lette;
    } catch (e) {
      console.error(`Casella ${casella.id}`, e);
      errori.push(`casella ${casella.id}: ${(e as Error).message.slice(0, 200)}`);
    }
  }
  if (errori.length && errori.length === caselle(env).length) throw new Error(errori.join(' · '));
  return { lette, nuove, errori };
}

async function pollCasella(env: Env, d: DB, casella: ReturnType<typeof caselle>[number]) {
  const { token, emails } = await fetchUnread(env, casella);
  let nuove = 0;
  for (const m of emails) {
    // Gli id Gmail valgono dentro una casella: il prefisso evita scambi tra caselle diverse
    const messageId = casella.id === 'generale' ? m.messageId : `${casella.id}:${m.messageId}`;
    const exists = await d.select({ id: emailInbox.id }).from(emailInbox).where(eq(emailInbox.messageId, messageId)).get();
    if (exists) continue;
    await d.insert(emailInbox).values({ messageId, direzione: m.direzione, mittente: m.from, oggetto: m.subject, corpo: m.body, ricevutaAt: m.date, classificazione: classify(`${m.subject}\n${m.body}`) });
    await markProcessed(token, m.messageId);
    nuove++;
  }
  return { lette: emails.length, nuove };
}

app.get('/health', (c) => c.json({ ok: true, version: '2.0.0-poc' }));

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(purgeExpired(getDb(env.DB)).catch(() => {}));
    if (gmailConfigured(env)) ctx.waitUntil(pollInbox(env).catch((e) => console.error('Polling Gmail', e)));
  },
} satisfies ExportedHandler<Env>;
