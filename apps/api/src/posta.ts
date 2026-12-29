/** Posta in arrivo: importa le mail di lavoro e avvia pratica, preventivo e offerta. Nulla parte verso il cliente. */
import {
  classificaMail, eRichiesta, extractCarrierQuote, extractRfq, haNoliSimulati, inputAutomatico, mancaPerQuotare, noloMigliore, numeroOfferta, priceQuote, riferimentiMail, vociDaQuotazione,
  type Automazione, type CostLine, type QuoteInput,
} from '@cargonova/core';
import { and, desc, eq, getTableColumns, inArray, isNull, like, lt, sql } from 'drizzle-orm';
import { clienteDaMittente, clienteDellaPratica } from './clienti';
import { cercaNoli } from './connettori/noli';
import type { DB } from './db/client';
import { clienti, documenti, emailInbox, offerte, pratiche, vociEconomiche } from './db/schema';
import type { Env } from './env';
import { cambi } from './fx';
import { ETICHETTA, accesso, caselle, elencoMail, getAccount, leggiMail, segnaControllo, type Casella } from './gmail';
import { DEFAULT_PRICING, getSetting } from './impostazioni';
import { runTask } from './llm';
import { emettiOfferta, getAzienda, oggi } from './offerte';
import { createPratica, loadPratica, praticaFromRfq, type Pratica } from './services';

export type Mail = typeof emailInbox.$inferSelect;
export const getAutomazione = async (d: DB) => (await getSetting<{ livello: Automazione }>(d, 'automazione', { livello: 'offerta' })).livello;
export const getConnettori = (d: DB) => getSetting<{ noli: 'simulato' | 'off'; cargowise: 'simulato' | 'off' }>(d, 'connettori', { noli: 'simulato', cargowise: 'simulato' });

/** Mail lette per volta: il piano gratuito limita richieste e query di ogni esecuzione. */
const PER_GIRO = 6;
/** Il codice contiene casella e conversazione: così si riconoscono le risposte. */
const codice = (c: Casella, m: { id: string; threadId: string }) => `${c.id}:${m.threadId}:${m.id}`;

/* --------------------------------- importazione -------------------------------- */

export async function importaPosta(env: Env, d: DB, tutte: Casella[]) {
  let nuove = 0;
  let lette = 0;
  let restano = false;
  const errori: string[] = [];
  for (const c of tutte) {
    let errore: string | null = null;
    // Una casella con l'accesso scaduto non deve fermare le altre
    try {
      const r = await importaCasella(env, d, c, Math.max(1, Math.floor(PER_GIRO / tutte.length)));
      nuove += r.nuove;
      lette += r.lette;
      restano ||= r.restano;
    } catch (e) {
      errore = (e as Error).message.slice(0, 200);
      console.error(`Casella ${c.id}`, errore);
      errori.push(errore);
    }
    if (c.dal) await segnaControllo(d, errore);
  }
  return { nuove, lette, restano, errori };
}

async function importaCasella(env: Env, d: DB, c: Casella, max: number) {
  const token = await accesso(env, c);
  const dal = Math.floor(Math.max(Date.now() - 3 * 864e5, c.dal ? Date.parse(c.dal) : 0) / 1000);
  const [arrivate, scelte] = await Promise.all([elencoMail(token, env.GMAIL_QUERY ?? `in:inbox after:${dal}`, 50), elencoMail(token, `label:${ETICHETTA}`, 25)]);
  const forzate = new Set(scelte.map((m) => m.id));
  const candidate = [...new Map([...arrivate, ...scelte].map((m) => [m.id, m])).values()];
  if (!candidate.length) return { nuove: 0, lette: 0, restano: false };
  const viste = new Map((await d.select({ m: emailInbox.messageId, stato: emailInbox.stato }).from(emailInbox).where(inArray(emailInbox.messageId, candidate.map((m) => codice(c, m)))).all()).map((r) => [r.m, r.stato]));
  const daLeggere = candidate.filter((m) => !viste.has(codice(c, m)) || (forzate.has(m.id) && viste.get(codice(c, m)) === 'ignorata')).reverse();

  let nuove = 0;
  for (const m of daLeggere.slice(0, max)) {
    const mail = await leggiMail(token, c, m.id);
    const messageId = codice(c, m);
    const forzata = forzate.has(m.id);
    const classe = mail ? classificaMail({ oggetto: mail.subject, corpo: mail.body, massiva: mail.massiva && !forzata }) : 'altro';
    const rif = riferimentiMail(mail ? `${mail.subject}\n${mail.body}` : '');
    const daElaborare = mail && (forzata || classe !== 'altro' || rif.offerte.length > 0 || rif.pratiche.length > 0 || !!(await praticaDelThread(d, messageId)));
    const cliente = mail && !mail.massiva ? await clienteDaMittente(d, mail.from) : undefined;
    // Di un cliente noto si conserva tutta la corrispondenza, anche quella che non apre procedure
    const interessa = mail && (daElaborare || cliente);
    if (!interessa) {
      // Mail personali o pubblicità: si ricorda solo il codice, per non rileggerle. Nessun contenuto salvato.
      await d.insert(emailInbox).values({ messageId, stato: 'ignorata' }).onConflictDoNothing();
      continue;
    }
    const corpo = (mail.body.slice(0, 100_000) || '(mail senza testo)') + (mail.allegati.length ? `\n\n[Allegati, da aprire in Gmail: ${mail.allegati.join(', ')}]` : '');
    const riga = { direzione: mail.direzione, mittente: mail.from, oggetto: mail.subject, corpo, ricevutaAt: mail.date, classificazione: forzata && classe === 'altro' ? 'rfq_cliente' : classe, clienteId: cliente?.id ?? null, ...(daElaborare ? { stato: 'nuova' as const, esito: null } : { stato: 'elaborata' as const, esito: `Archiviata nello storico di ${cliente!.nome}` }) };
    const messe = await d.insert(emailInbox).values({ messageId, ...riga }).onConflictDoUpdate({ target: emailInbox.messageId, set: riga, setWhere: eq(emailInbox.stato, 'ignorata') }).returning({ id: emailInbox.id });
    nuove += messe.length;
  }
  return { nuove, lette: Math.min(daLeggere.length, max), restano: daLeggere.length > max };
}

/* --------------------------------- elaborazione -------------------------------- */

const conversazione = (messageId: string) => (messageId.split(':').length === 3 ? messageId.slice(0, messageId.lastIndexOf(':') + 1) : null);

async function praticaDelThread(d: DB, messageId: string) {
  const conv = conversazione(messageId);
  if (!conv) return null;
  // Intervallo e non LIKE: così la ricerca usa l'indice su message_id
  const r = await d.select({ id: emailInbox.praticaId }).from(emailInbox).innerJoin(pratiche, eq(pratiche.id, emailInbox.praticaId)).where(and(sql`${emailInbox.messageId} >= ${conv}`, sql`${emailInbox.messageId} < ${`${conv}~`}`)).limit(1).get();
  return r?.id ?? null;
}

async function trovaPratica(d: DB, m: Mail): Promise<string | null> {
  const r = riferimentiMail(`${m.oggetto ?? ''}\n${m.corpo ?? ''}`);
  if (r.offerte.length) {
    const o = await d.selectDistinct({ id: offerte.praticaId }).from(offerte).where(inArray(offerte.numero, r.offerte)).limit(2).all();
    if (o.length === 1) return o[0].id;
  }
  if (r.pratiche.length) {
    const p = await d.select({ id: pratiche.id }).from(pratiche).where(inArray(pratiche.numeroFile, r.pratiche)).limit(2).all();
    if (p.length === 1) return p[0].id;
  }
  return praticaDelThread(d, m.messageId);
}

/** Senza chiave la mail è letta dal parser a regole: va detto, perché i dati possono essere incompleti. */
const SENZA_AI = '. Letta senza AI: manca la chiave API';

type Esito = { praticaId?: string; esito: string; clientSide?: true; model?: string };
interface Contesto {
  env: Env;
  d: DB;
  livello: Automazione;
  origine?: string;
  da: string;
}

export async function salvaPreventivo(d: DB, praticaId: string, input: QuoteInput) {
  const r = priceQuote(input);
  // Una voce senza cambio verrebbe esclusa dal totale: meglio non salvare un prezzo troppo basso
  if (r.lines.length !== input.lines.length) return { ok: false as const, error: r.warnings[0] ?? 'Preventivo incompleto' };
  await d.batch([
    d.delete(vociEconomiche).where(and(eq(vociEconomiche.praticaId, praticaId), eq(vociEconomiche.fase, 'preventivo'))),
    // D1 accetta al massimo 100 parametri per istruzione: una insert per riga
    ...r.lines.map((l) => d.insert(vociEconomiche).values({ praticaId, tipo: 'costo', fase: 'preventivo', codice: l.code, descrizione: l.label, categoria: l.category, importo: l.amount, valuta: l.currency, importoPratica: l.amountQuote, fonte: l.source })),
    d.insert(vociEconomiche).values({ praticaId, tipo: 'ricavo', fase: 'preventivo', codice: 'OFFERTA', descrizione: 'Totale offerta cliente', categoria: 'other', importo: r.sellTotal, valuta: r.currency, importoPratica: r.sellTotal, fonte: 'calcolo' }),
    d.update(pratiche).set({ totaleOfferta: r.sellTotal, valuta: r.currency, preventivo: input }).where(eq(pratiche.id, praticaId)),
  ]);
  return { ok: true as const, quote: r };
}

/** Preventivo e offerta per una pratica con i dati completi; `voci` arriva dalla quotazione di un agente. */
async function preparaOfferta(k: Contesto, p: Pratica, voci?: { lines: CostLine[]; vettore?: string }): Promise<string> {
  if (p.adr) return 'Merce pericolosa: il preventivo va fatto a mano';
  const manca = mancaPerQuotare(p);
  if (manca.length) return `Per il preventivo mancano: ${manca.join(', ')}`;
  const prezzi = await getSetting(k.d, 'pricing', DEFAULT_PRICING);
  const { rates } = await cambi(k.env, k.d, prezzi.quoteCurrency, prezzi);
  const base = inputAutomatico(p, prezzi, rates, []);
  let input = { ...base, lines: voci?.lines ?? [], vettore: voci?.vettore };
  if (!voci) {
    const noli = await cercaNoli(k.env, { mode: base.mode, grossKg: base.grossKg, cbm: base.cbm, origine: p.origine?.city, destinazione: p.destinazione?.city, oggi: oggi() }, (await getConnettori(k.d)).noli === 'simulato');
    const scelto = noloMigliore(noli.offerte, base);
    if (!scelto) return 'Manca il nolo: chiedi una quotazione o inserisci le voci nel preventivo';
    input = { ...input, lines: scelto.lines, vettore: scelto.vettore };
  }
  const r = await salvaPreventivo(k.d, p.id, input);
  if (!r.ok) return `Preventivo da completare: ${r.error}`;
  if (!k.origine) return 'Preventivo pronto: genera l’offerta dalla pratica';
  const o = await emettiOfferta(k.d, p.id, {}, k.origine, k.da);
  if (!o.ok) return `Preventivo pronto, offerta da generare: ${o.error}`;
  return `Offerta ${numeroOfferta(o.offerta)} pronta da controllare${haNoliSimulati(input.lines) ? ' (di prova: noli simulati)' : ''}`;
}

const maiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

async function risposta(k: Contesto, m: Mail, praticaId: string): Promise<Esito> {
  const nome = m.classificazione === 'quotazione_agente' ? 'Quotazione' : 'Risposta';
  await k.d.batch([
    k.d.insert(documenti).values({ praticaId, tipo: 'altro', nomeFile: `${nome} - ${(m.oggetto || 'senza oggetto').slice(0, 120)}.txt`, mime: 'text/plain', dimensione: m.corpo!.length, estratto: { testo: m.corpo, mittente: m.mittente } }),
    k.d.update(emailInbox).set({ praticaId, clienteId: clienteDellaPratica(praticaId) }).where(eq(emailInbox.id, m.id)),
  ]);
  const collegata = `${nome} collegata alla pratica`;
  if (m.classificazione !== 'quotazione_agente' || k.livello !== 'offerta') return { praticaId, esito: collegata };
  const data = await loadPratica(k.d, praticaId);
  const p = data!.pratica;
  // Un prezzo deciso dall'operatore o già accettato non si tocca
  if (['chiusa', 'persa'].includes(p.stato) || data!.offerte.some((o) => o.stato === 'accettata')) return { praticaId, esito: collegata };
  if (p.preventivo && !haNoliSimulati(p.preventivo.lines)) return { praticaId, esito: `${collegata}. C’è già un preventivo: aggiornalo tu se serve` };
  const q = await runTask(k.env, k.d, 'carrier_quote', (cfg) => extractCarrierQuote(cfg, m.corpo!), praticaId);
  if (q.clientSide) return { praticaId, esito: `${collegata}. Importala dal preventivo: la lettura è affidata al modello locale` };
  const { lines, mode } = vociDaQuotazione(q.data, (await getSetting(k.d, 'pricing', DEFAULT_PRICING)).zrh, p.pesoKg ?? undefined, p.cbm ?? undefined);
  const nota = q.fallback ? SENZA_AI : '';
  if (!lines.some((l) => l.category === 'freight') || (p.modalita && q.data.mode !== 'unknown' && mode !== p.modalita)) return { praticaId, esito: `${collegata}. Voci da controllare a mano nel preventivo${nota}` };
  return { praticaId, esito: `${collegata}. ${await preparaOfferta(k, p, { lines, vettore: q.data.carrier ?? q.data.agent ?? undefined })}${nota}` };
}

/** Avvia le procedure per una mail. `manuale`: l'ha chiesto l'operatore, quindi la pratica si apre comunque. */
async function procedi(k: Contesto, m: Mail, manuale: boolean): Promise<Esito> {
  const esistente = await trovaPratica(k.d, m);
  if (esistente) return risposta(k, m, esistente);
  if (m.classificazione === 'quotazione_agente' && !manuale) return { esito: 'Quotazione senza numero di offerta o pratica: usala nel preventivo giusto' };
  const res = await runTask(k.env, k.d, 'rfq_extraction', (cfg) => extractRfq(cfg, m.corpo!));
  if (res.clientSide) return { clientSide: true, model: res.model, esito: 'Lettura affidata al modello locale: apri la pratica da Nuova richiesta' };
  const nota = res.fallback ? SENZA_AI : '';
  if (!manuale && !eRichiesta(res.data)) return { esito: `Pochi dati su tratta e merce: controlla e, se serve, apri tu la pratica${nota}` };
  const base = praticaFromRfq(res.data, m.mittente ?? undefined, (await getAzienda(k.d)).paese);
  const praticaId = await createPratica(k.d, { ...base, direzione: m.direzione ?? base.direzione, origineRichiesta: 'email' });
  await k.d.batch([
    // Subito il collegamento: se il resto non riesce la mail non apre una seconda pratica
    k.d.update(emailInbox).set({ praticaId, clienteId: clienteDellaPratica(praticaId) }).where(eq(emailInbox.id, m.id)),
    k.d.insert(documenti).values({ praticaId, tipo: 'rfq_email', nomeFile: `${m.oggetto || 'email'}.txt`, mime: 'text/plain', dimensione: m.corpo!.length, estratto: { testo: m.corpo, mittente: m.mittente } }),
  ]);
  if (k.livello !== 'offerta') return { praticaId, esito: `Pratica aperta in bozza${nota}` };
  const p = (await k.d.select().from(pratiche).where(eq(pratiche.id, praticaId)).get())!;
  try {
    return { praticaId, esito: (await preparaOfferta(k, p)) + nota };
  } catch (e) {
    console.error('Offerta automatica', e);
    return { praticaId, esito: `Pratica aperta in bozza. Preventivo non riuscito: ${(e as Error).message.slice(0, 150)}${nota}` };
  }
}

/** Prende in carico la mail (una sola esecuzione per volta), avvia le procedure e registra l'esito. */
export async function elaboraMail(k: Contesto, id: string, manuale: boolean): Promise<(Esito & { ok: true }) | { ok: false; error: string }> {
  const libera = manuale ? inArray(emailInbox.stato, ['nuova', 'errore', 'elaborata']) : and(eq(emailInbox.stato, 'nuova'), isNull(emailInbox.esito));
  const [m] = await k.d.update(emailInbox).set({ stato: 'in_corso', esito: new Date().toISOString() }).where(and(eq(emailInbox.id, id), libera, isNull(emailInbox.praticaId))).returning();
  if (!m?.corpo) return { ok: false, error: 'Questa mail è già stata elaborata: aggiorna la pagina' };
  try {
    const r = await procedi(k, m, manuale);
    await k.d.update(emailInbox).set({ stato: r.praticaId ? 'elaborata' : 'nuova', esito: maiuscola(r.esito) }).where(eq(emailInbox.id, id));
    return { ok: true, ...r };
  } catch (e) {
    const testo = (e as Error).message.slice(0, 200);
    console.error('Mail non elaborata', testo);
    await k.d.update(emailInbox).set({ stato: 'errore', esito: `Elaborazione non riuscita: ${testo}` }).where(eq(emailInbox.id, id));
    return { ok: false, error: testo };
  }
}

/** Elabora la mail più vecchia in attesa. Una per esecuzione, per restare nei limiti del piano gratuito. */
export async function elaboraProssima(env: Env, d: DB, origine?: string): Promise<{ esito?: string; restano: number }> {
  const livello = await getAutomazione(d);
  if (livello === 'proposta') return { restano: 0 };
  const attesa = await d
    .select({ id: emailInbox.id })
    .from(emailInbox)
    .where(and(eq(emailInbox.stato, 'nuova'), isNull(emailInbox.esito), like(emailInbox.messageId, '%:%:%')))
    .orderBy(emailInbox.ricevutaAt)
    .limit(20)
    .all();
  if (!attesa.length) return { restano: 0 };
  const r = await elaboraMail({ env, d, livello, origine: origine ?? (await getAccount(d))?.origine, da: 'Posta in arrivo' }, attesa[0].id, false);
  return { esito: r.ok ? r.esito : r.error, restano: attesa.length - 1 };
}

/** Giro automatico: importa e, se c'è qualcosa in attesa, avvia una procedura. */
export async function giroPosta(env: Env, d: DB, minuto: number) {
  const tutte = await caselle(env, d);
  if (!tutte.length) return;
  const r = await importaPosta(env, d, tutte);
  // Le letture gratuite del database sono limitate: senza novità la coda si controlla ogni 10 minuti
  if (r.nuove || minuto % 10 === 0 || coda) coda = (await elaboraProssima(env, d)).restano > 0;
}
/** Memoria dell'istanza: se si perde, ci pensa il controllo ogni 10 minuti. */
let coda = false;

/** Toglie i codici delle mail ignorate ormai fuori dalla finestra di lettura e sblocca quelle interrotte. */
export async function pulisciPosta(d: DB) {
  const fa = (ms: number) => new Date(Date.now() - ms).toISOString();
  await d.batch([
    d.delete(emailInbox).where(and(eq(emailInbox.stato, 'ignorata'), lt(emailInbox.createdAt, fa(7 * 864e5)))),
    d.update(emailInbox).set({ stato: 'errore', esito: 'Elaborazione interrotta: controlla se la pratica è completa' }).where(and(eq(emailInbox.stato, 'in_corso'), lt(emailInbox.esito, fa(15 * 60e3)))),
  ]);
}

export const elencoInbox = (d: DB) => d.select({ ...getTableColumns(emailInbox), clienteNome: clienti.nome }).from(emailInbox).leftJoin(clienti, eq(clienti.id, emailInbox.clienteId)).where(inArray(emailInbox.stato, ['nuova', 'elaborata', 'errore', 'in_corso'])).orderBy(desc(emailInbox.createdAt)).limit(100).all();
