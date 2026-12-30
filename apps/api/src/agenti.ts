/** Richiesta noli agli agenti: elenco, invio delle mail, risposte e scelta del prezzo. */
import {
  DEFAULT_SCELTA_AGENTI, MAX_AGENTI, codiceRichiesta, conCodice, confrontaQuotazioni, haNoliSimulati, inputAutomatico, mancaPerAgenti, priceQuote, proponiAgenti, quotazioneDa, vociDaQuotazione,
  leggiMittente, nomeProvvisorio, type CarrierQuote, type CostLine, type QuoteInput, type TransportMode,
} from '@cargonova/core';
import { and, count, desc, eq, getTableColumns, inArray, isNotNull, lt, max, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { EmailSchema } from './auth';
import { cercaNoli } from './connettori/noli';
import type { DB } from './db/client';
import { agenti, agentiEmail, agentiInfo, emailInbox, offerte, pratiche, richiesteAgenti } from './db/schema';
import type { Env } from './env';
import { cambi } from './fx';
import { caselle, getAccount, postino } from './gmail';
import { DEFAULT_PRICING, getSetting } from './impostazioni';
import { getAzienda, oggi } from './offerte';
import { getAutomazione, getConnettori, preparaOfferta, salvaPreventivo, type Contesto } from './posta';
import type { Pratica } from './services';

export const MODALITA = ['air', 'sea_lcl', 'sea_fcl', 'road', 'rail', 'express'] as const;
export const AgenteInput = z.object({
  /** Vuoto: lo si prende dal sito */
  nome: z.string().trim().max(120),
  email: EmailSchema,
  altreEmail: z.array(EmailSchema).max(10, 'Al massimo 10 indirizzi in più').default([]),
  lingua: z.enum(['it', 'en']),
  modalita: z.array(z.enum(MODALITA)).max(6),
  paesi: z.array(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'I Paesi si scrivono con il codice di due lettere, es. CN')).max(60),
  attivo: z.boolean(),
  note: z.string().trim().max(1000).nullable(),
});
export const SceltaInput = z.object({ auto: z.boolean(), quanti: z.number().int().min(1).max(MAX_AGENTI) });
export const getScelta = (d: DB) => getSetting(d, 'agenti', DEFAULT_SCELTA_AGENTI);
/** Una sola query anche con gli altri indirizzi: la lettura della posta ha poche query a disposizione. */
const colonne = { ...getTableColumns(agenti), altre: sql<string | null>`(select group_concat(e.email) from agenti_email e where e.agente_id = "agenti"."id")` };
const conEmail = <T extends { altre: string | null }>({ altre, ...a }: T) => ({ ...a, altreEmail: altre ? altre.split(',') : [] });
export const elencoAgenti = async (d: DB) => (await d.select(colonne).from(agenti).orderBy(agenti.nome).all()).map(conEmail);

/** L'agente che ha scritto la mail. Contano gli indirizzi esatti: allo stesso dominio possono scrivere altri. */
export const agenteDi = <T extends { email: string; altreEmail?: string[] }>(tutti: T[], mittente?: string | null) => {
  const { email } = leggiMittente(mittente);
  return email ? tutti.find((a) => a.email === email || a.altreEmail?.includes(email)) : undefined;
};

/** Crea o modifica un agente. Un indirizzo può stare in una sola scheda, altrimenti non si sa di chi è la risposta. */
export async function salvaAgente(d: DB, { altreEmail, ...x }: z.infer<typeof AgenteInput>, id?: string): Promise<{ ok: true; id: string } | { ok: false; status: 404 | 409; error: string }> {
  const b = { ...x, nome: x.nome || nomeProvvisorio(x.email) };
  const altri = (await elencoAgenti(d)).filter((a) => a.id !== id);
  const extra = [...new Set(altreEmail)].filter((e) => e !== b.email);
  for (const e of [b.email, ...extra]) {
    const altro = agenteDi(altri, e);
    if (altro) return { ok: false, status: 409, error: `${e} è già l’indirizzo di ${altro.nome}` };
  }
  const agenteId = id ?? crypto.randomUUID();
  if (id && !(await d.select({ id: agenti.id }).from(agenti).where(eq(agenti.id, id)).get())) return { ok: false, status: 404, error: 'Agente non trovato' };
  await d.batch([
    id ? d.update(agenti).set(b).where(eq(agenti.id, id)) : d.insert(agenti).values({ ...b, id: agenteId }),
    d.delete(agentiEmail).where(eq(agentiEmail.agenteId, agenteId)),
    ...extra.map((email) => d.insert(agentiEmail).values({ email, agenteId })),
  ]);
  return { ok: true, id: agenteId };
}

export const anagraficaAgenti = async (d: DB) =>
  (await d
    .select({ ...colonne, richieste: count(richiesteAgenti.id), risposte: count(richiesteAgenti.quotazione), ultima: max(richiesteAgenti.createdAt) })
    .from(agenti)
    .leftJoin(richiesteAgenti, eq(richiesteAgenti.agenteId, agenti.id))
    .groupBy(agenti.id)
    .orderBy(agenti.nome)
    .all()).map(conEmail);

export async function schedaAgente(d: DB, id: string) {
  const riga = await d.select(colonne).from(agenti).where(eq(agenti.id, id)).get();
  if (!riga) return null;
  const agente = conEmail(riga);
  const [richieste, mail, info] = await Promise.all([
    d
      .select({ ...getTableColumns(richiesteAgenti), numeroFile: pratiche.numeroFile, origine: pratiche.origine, destinazione: pratiche.destinazione })
      .from(richiesteAgenti)
      .innerJoin(pratiche, eq(pratiche.id, richiesteAgenti.praticaId))
      .where(eq(richiesteAgenti.agenteId, id))
      .orderBy(desc(richiesteAgenti.createdAt))
      .limit(100)
      .all(),
    d.select().from(emailInbox).where(or(...[agente.email, ...agente.altreEmail].map((e) => sql`instr(lower(${emailInbox.mittente}), ${e}) > 0`))).orderBy(desc(emailInbox.createdAt)).limit(100).all(),
    d.select().from(agentiInfo).where(eq(agentiInfo.agenteId, id)).get(),
  ]);
  return { agente, richieste, info: info ?? null, mail: mail.filter((m) => agenteDi([agente], m.mittente)) };
}

type Richiesta = typeof richiesteAgenti.$inferSelect;
type Errore = { ok: false; status: 400 | 404 | 409; error: string };

export async function richiestaDaCodici(d: DB, codici: string[]): Promise<Richiesta | undefined> {
  if (!codici.length) return undefined;
  const r = await d.select().from(richiesteAgenti).where(inArray(richiesteAgenti.codice, codici)).limit(2).all();
  return r.length === 1 ? r[0] : undefined;
}

/* ----------------------------------- confronto ---------------------------------- */

async function base(env: Env, d: DB, p: Pratica, mode: TransportMode) {
  const prezzi = await getSetting(d, 'pricing', DEFAULT_PRICING);
  const { rates } = await cambi(env, d, prezzi.quoteCurrency, prezzi);
  return { prezzi, input: inputAutomatico({ ...p, modalita: mode }, prezzi, rates, []) };
}
const noliPer = async (env: Env, d: DB, p: Pratica, i: QuoteInput, simulatore?: boolean) =>
  cercaNoli(env, { mode: i.mode, grossKg: i.grossKg, cbm: i.cbm, origine: p.origine?.city, destinazione: p.destinazione?.city, oggi: oggi() }, simulatore ?? (await getConnettori(d)).noli === 'simulato');
const quotate = (r: Richiesta[]) => r.filter((x) => x.quotazione).map((x) => ({ id: x.id, nome: x.agenteNome, mode: x.modalita, quotazione: x.quotazione! }));

/** Tutto ciò che serve alla scheda Noli per una modalità. */
export async function schedaNoli(env: Env, d: DB, praticaId: string, mode?: TransportMode) {
  const p = await d.select().from(pratiche).where(eq(pratiche.id, praticaId)).get();
  if (!p) return null;
  const richieste = await d.select().from(richiesteAgenti).where(eq(richiesteAgenti.praticaId, praticaId)).orderBy(desc(richiesteAgenti.createdAt)).all();
  const scelta = await getScelta(d);
  const azienda = await getAzienda(d);
  const comune = { scelta, manca: mancaPerAgenti(p), firma: azienda.nome || 'Ufficio Spedizioni', gmail: (await caselle(env, d)).length > 0 };
  if (!mode) return { ...comune, richieste, proposte: [], confronto: [], errori: [], valuta: p.valuta };
  const tutti = await elencoAgenti(d);
  const passati = await d
    .select({ praticaId: richiesteAgenti.praticaId, agenteId: richiesteAgenti.agenteId, costo: richiesteAgenti.costo, valuta: richiesteAgenti.valuta, origine: pratiche.origine, destinazione: pratiche.destinazione })
    .from(richiesteAgenti)
    .innerJoin(pratiche, eq(pratiche.id, richiesteAgenti.praticaId))
    .where(and(eq(richiesteAgenti.modalita, mode), isNotNull(richiesteAgenti.costo), isNotNull(richiesteAgenti.agenteId), ne(richiesteAgenti.praticaId, praticaId)))
    .orderBy(desc(richiesteAgenti.createdAt))
    .limit(500)
    .all();
  const simili = passati.filter((x) => x.origine?.country === p.origine?.country && x.destinazione?.country === p.destinazione?.country);
  const { input } = await base(env, d, p, mode);
  const noli = input.grossKg || input.cbm ? await noliPer(env, d, p, input) : { offerte: [], errori: [] };
  return {
    ...comune,
    richieste,
    proposte: proponiAgenti(tutti, simili.map((x) => ({ praticaId: x.praticaId, agenteId: x.agenteId!, costo: x.costo!, valuta: x.valuta ?? '' })), { mode, paesi: [p.origine?.country, p.destinazione?.country] }, scelta.quanti),
    confronto: confrontaQuotazioni(quotate(richieste), noli.offerte, input, oggi()),
    errori: noli.errori,
    valuta: input.quoteCurrency,
  };
}

/* ------------------------------------- invio ------------------------------------ */

export const InvioInput = z.object({
  mode: z.enum(MODALITA),
  scadenza: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** gmail: spedisce l'app · manuale: l'operatore le ha spedite dal suo programma di posta */
  via: z.enum(['gmail', 'manuale']),
  messaggi: z.array(z.object({ agenteId: z.string().max(60), oggetto: z.string().trim().min(3).max(300), corpo: z.string().trim().min(10).max(20_000) })).min(1).max(MAX_AGENTI),
});

export async function inviaRichieste(env: Env, d: DB, praticaId: string, b: z.infer<typeof InvioInput>): Promise<Errore | { ok: true; inviate: number; errori: string[] }> {
  const p = await d.select().from(pratiche).where(eq(pratiche.id, praticaId)).get();
  if (!p) return { ok: false, status: 404, error: 'Pratica non trovata' };
  if (['chiusa', 'persa'].includes(p.stato)) return { ok: false, status: 409, error: `La pratica è ${p.stato}` };
  if (b.scadenza < oggi()) return { ok: false, status: 400, error: 'La scadenza per rispondere è già passata' };
  // L'indirizzo si prende dall'elenco agenti, mai dal messaggio ricevuto
  const scelti = await d.select().from(agenti).where(and(inArray(agenti.id, b.messaggi.map((m) => m.agenteId)), eq(agenti.attivo, true))).all();
  const messaggi = [...new Map(b.messaggi.map((m) => [m.agenteId, m])).values()].flatMap((m) => {
    const a = scelti.find((x) => x.id === m.agenteId);
    return a ? [{ ...m, a, codice: codiceRichiesta(praticaId, a.id, b.mode) }] : [];
  });
  if (!messaggi.length) return { ok: false, status: 400, error: 'Nessun agente attivo selezionato' };

  let spedisci: Awaited<ReturnType<typeof postino>> | undefined;
  if (b.via === 'gmail') {
    const tutte = await caselle(env, d);
    if (!tutte.length) return { ok: false, status: 400, error: 'Gmail non è collegato: invia le mail dal tuo programma di posta' };
    spedisci = await postino(env, tutte, p.direzione);
  }
  const errori: string[] = [];
  for (const m of messaggi) {
    const oggetto = conCodice(m.oggetto, m.codice);
    const riga = {
      praticaId, agenteId: m.a.id, agenteNome: m.a.nome, email: m.a.email, modalita: b.mode, oggetto, corpo: m.corpo, scadenza: b.scadenza,
      stato: 'in_invio' as const, inviataAt: null, rispostaAt: null, quotazione: null, costo: null, valuta: null, nota: null,
    };
    // Prima si registra, poi si spedisce: una risposta trova sempre la sua richiesta
    await d.insert(richiesteAgenti).values({ ...riga, codice: m.codice }).onConflictDoUpdate({ target: richiesteAgenti.codice, set: riga });
    let esito: Partial<Richiesta> = { stato: 'inviata', inviataAt: new Date().toISOString() };
    try {
      await spedisci?.({ to: m.a.email, subject: oggetto, body: m.corpo });
    } catch (e) {
      esito = { stato: 'errore', nota: (e as Error).message.slice(0, 200) };
      errori.push(`${m.a.nome}: ${esito.nota}`);
    }
    await d.update(richiesteAgenti).set(esito).where(eq(richiesteAgenti.codice, m.codice));
  }
  return { ok: true, inviate: messaggi.length - errori.length, errori };
}

/* ----------------------------------- risposte ----------------------------------- */

/** Registra la quotazione letta. false se non c'è un nolo: la risposta resta da leggere a mano. */
export async function registraRisposta(k: Contesto, r: Richiesta, q: CarrierQuote | null, nota: string): Promise<boolean> {
  const rispostaAt = new Date().toISOString();
  const p = q && (await k.d.select().from(pratiche).where(eq(pratiche.id, r.praticaId)).get());
  const { prezzi, input } = p ? await base(k.env, k.d, p, r.modalita) : { prezzi: undefined, input: undefined };
  // Se l'agente non dice la modalità vale quella chiesta
  const letta = q && p ? vociDaQuotazione(q.mode === 'unknown' ? { ...q, mode: r.modalita } : q, prezzi!.zrh, p.pesoKg ?? undefined, p.cbm ?? undefined) : undefined;
  if (!letta?.lines.some((l) => l.category === 'freight')) {
    // Un «vi rispondiamo domani» o un avviso di ferie non è una quotazione: l'attesa continua, e una già letta resta
    if (!r.quotazione) await k.d.update(richiesteAgenti).set({ rispostaAt, nota: `Ha scritto, ma senza prezzi riconosciuti: leggi la risposta nei documenti${nota}` }).where(eq(richiesteAgenti.id, r.id));
    return false;
  }
  const quotazione = quotazioneDa(q!, letta);
  const [riga] = confrontaQuotazioni([{ id: r.id, nome: r.agenteNome, mode: r.modalita, quotazione }], [], input!, oggi());
  await k.d.update(richiesteAgenti).set({ stato: 'risposta', rispostaAt, nota: nota.replace(/^\. /, '') || null, quotazione, costo: riga.avviso ? null : riga.costo, valuta: input!.quoteCurrency }).where(eq(richiesteAgenti.id, r.id));
  return true;
}

/**
 * Scelta automatica, se attiva: quando hanno risposto tutti, o la scadenza è passata, il prezzo migliore entra nel
 * preventivo. Un prezzo vero già presente o un'offerta accettata non si toccano. Restituisce l'esito, o null se non c'è nulla da fare.
 */
export async function scegliMigliore(k: Contesto, praticaId: string): Promise<string | null> {
  if (k.livello !== 'offerta' || !(await getScelta(k.d)).auto) return null;
  const p = await k.d.select().from(pratiche).where(eq(pratiche.id, praticaId)).get();
  if (!p?.modalita || ['chiusa', 'persa'].includes(p.stato)) return null;
  if (p.preventivo && !haNoliSimulati(p.preventivo.lines)) return null;
  if (await k.d.select({ id: offerte.id }).from(offerte).where(and(eq(offerte.praticaId, praticaId), eq(offerte.stato, 'accettata'))).get()) return null;
  const mode = p.modalita as TransportMode;
  const richieste = await k.d.select().from(richiesteAgenti).where(and(eq(richiesteAgenti.praticaId, praticaId), eq(richiesteAgenti.modalita, mode))).all();
  const attese = richieste.filter((r) => r.stato === 'inviata' && r.scadenza >= oggi()).length;
  if (attese) return `In attesa di altre risposte: ${attese}`;
  const { input } = await base(k.env, k.d, p, mode);
  const noli = await noliPer(k.env, k.d, p, input, false);
  const migliore = confrontaQuotazioni(quotate(richieste), noli.offerte, input, oggi()).find((r) => r.migliore);
  if (!migliore) return null;
  const lines = vociDi(migliore, richieste, noli.offerte)!;
  return `Prezzo migliore: ${migliore.nome}. ${await preparaOfferta(k, p, { lines, vettore: migliore.nome })}`;
}

const vociDi = (r: { id: string; tipo: 'agente' | 'vettore' }, richieste: Richiesta[], noli: { id: string; lines: CostLine[] }[]) =>
  r.tipo === 'agente' ? richieste.find((x) => x.id === r.id)?.quotazione?.lines : noli.find((x) => x.id === r.id)?.lines;

/** Scadenze passate con qualcuno che non ha risposto. Una pratica per giro, per restare nei limiti del piano gratuito. */
export async function giroAgenti(env: Env, d: DB) {
  if (!(await getScelta(d)).auto) return;
  const livello = await getAutomazione(d);
  if (livello !== 'offerta') return;
  const [r] = await d
    .select({ praticaId: richiesteAgenti.praticaId, modalita: richiesteAgenti.modalita })
    .from(richiesteAgenti)
    .where(and(eq(richiesteAgenti.stato, 'inviata'), lt(richiesteAgenti.scadenza, oggi())))
    .orderBy(richiesteAgenti.scadenza)
    .limit(1)
    .all();
  if (!r) return;
  // Chi non ha risposto esce dall'attesa, così il giro successivo passa alla pratica dopo
  await d.update(richiesteAgenti).set({ stato: 'scaduta' }).where(and(eq(richiesteAgenti.praticaId, r.praticaId), eq(richiesteAgenti.stato, 'inviata'), lt(richiesteAgenti.scadenza, oggi())));
  const esito = await scegliMigliore({ env, d, livello, origine: (await getAccount(d))?.origine, da: 'Richiesta agli agenti' }, r.praticaId);
  if (esito) console.log('Scelta automatica', esito);
}

/** L'operatore sceglie una riga del confronto: le voci entrano nel preventivo con i margini già impostati. */
export async function usaQuotazione(env: Env, d: DB, praticaId: string, b: { id: string; mode: TransportMode }): Promise<Errore | { ok: true }> {
  const p = await d.select().from(pratiche).where(eq(pratiche.id, praticaId)).get();
  if (!p) return { ok: false, status: 404, error: 'Pratica non trovata' };
  if (['chiusa', 'persa'].includes(p.stato)) return { ok: false, status: 409, error: `La pratica è ${p.stato}` };
  if (await d.select({ id: offerte.id }).from(offerte).where(and(eq(offerte.praticaId, praticaId), eq(offerte.stato, 'accettata'))).get()) return { ok: false, status: 409, error: 'L’offerta è già stata accettata: il prezzo non si cambia da qui' };
  const richiesta = await d.select().from(richiesteAgenti).where(and(eq(richiesteAgenti.id, b.id), eq(richiesteAgenti.praticaId, praticaId))).get();
  const mode = richiesta?.quotazione?.mode ?? b.mode;
  const { input } = await base(env, d, p, mode);
  const nolo = richiesta ? undefined : (await noliPer(env, d, p, input)).offerte.find((o) => o.id === b.id);
  const lines = richiesta?.quotazione?.lines ?? nolo?.lines;
  if (!lines?.length) return { ok: false, status: 404, error: 'Quotazione non più disponibile: aggiorna la pagina' };
  const prec = p.preventivo?.quoteCurrency === input.quoteCurrency ? { marginPct: p.preventivo.marginPct, marginFixed: p.preventivo.marginFixed, fxMarkupPct: p.preventivo.fxMarkupPct } : {};
  const nuovo: QuoteInput = { ...input, ...prec, lines, vettore: richiesta?.agenteNome ?? nolo!.vettore };
  if (priceQuote(nuovo).costTotal <= 0) return { ok: false, status: 400, error: 'Il costo risulta zero: controlla peso e volume della pratica' };
  const r = await salvaPreventivo(d, praticaId, nuovo);
  if (!r.ok) return { ok: false, status: 400, error: r.error };
  if (p.modalita !== mode) await d.update(pratiche).set({ modalita: mode }).where(eq(pratiche.id, praticaId));
  return { ok: true };
}
