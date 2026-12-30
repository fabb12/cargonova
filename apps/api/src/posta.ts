/** Posta in arrivo: importa le mail di lavoro e avvia pratica, preventivo e offerta. Nulla parte verso il cliente. */
import {
  classificaMail, eRichiesta, extractCarrierQuote, extractRfq, haNoliSimulati, inputAutomatico, mancaPerQuotare, noloMigliore, numeroOfferta, priceQuote, riferimentiMail, valutaMail, vociDaQuotazione,
  type Automazione, type CostLine, type Part, type ProviderConfig, type QuoteInput, type TaskResult,
} from '@cargonova/core';
import { and, desc, eq, getTableColumns, inArray, isNull, like, lt, sql } from 'drizzle-orm';
import { clienteDaMittente, clienteDellaPratica } from './clienti';
import { cercaNoli } from './connettori/noli';
import type { DB } from './db/client';
import { clienti, documenti, emailInbox, offerte, pratiche, vociEconomiche } from './db/schema';
import type { Env } from './env';
import { cambi } from './fx';
import { ETICHETTA, accesso, caselle, elencoMail, getAccount, leggiMail, scaricaPdf, segnaCoda, segnaControllo, type Casella } from './gmail';
import { DEFAULT_PRICING, getSetting } from './impostazioni';
import { resolveTask, runTask } from './llm';
import { agenteDi, elencoAgenti, registraRisposta, richiestaDaCodici, scegliMigliore } from './agenti';
import { emettiOfferta, getAzienda, oggi } from './offerte';
import { createPratica, loadPratica, praticaFromRfq, type Pratica } from './services';

export type Mail = typeof emailInbox.$inferSelect;
/** `tutti`: l'AI valuta anche le mail dubbie di chi non è in anagrafica. Spento finché non lo sceglie l'operatore, perché così legge anche la posta personale. */
export const getPosta = (d: DB) => getSetting<{ livello: Automazione; tutti?: boolean }>(d, 'automazione', { livello: 'offerta', tutti: false });
export const getAutomazione = async (d: DB) => (await getPosta(d)).livello;
export const getConnettori = (d: DB) => getSetting<{ noli: 'simulato' | 'off'; cargowise: 'simulato' | 'off' }>(d, 'connettori', { noli: 'simulato', cargowise: 'simulato' });

/** Mail lette per volta: il piano gratuito limita richieste e query di ogni esecuzione. */
const PER_GIRO = 6;
/** Il codice contiene casella e conversazione: così si riconoscono le risposte. */
const codice = (c: Casella, m: { id: string; threadId: string }) => `${c.id}:${m.threadId}:${m.id}`;

/** C'è un modello con chiave che può leggere le mail dal server? */
async function aiPronta(env: Env, d: DB) {
  const r = await resolveTask(env, d, 'rfq_extraction');
  return !r.clientSide && r.cfg.provider !== 'demo';
}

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

  if (!daLeggere.length) return { nuove: 0, lette: 0, restano: false };
  const { livello, tutti } = await getPosta(d);
  // Le mail che le regole non riconoscono passano all'AI, se c'è e se può avviare le procedure
  const ai = livello !== 'proposta' && (await aiPronta(env, d));
  const noti = await elencoAgenti(d);

  let nuove = 0;
  for (const m of daLeggere.slice(0, max)) {
    const mail = await leggiMail(token, c, m.id);
    const messageId = codice(c, m);
    const forzata = forzate.has(m.id);
    const agente = mail ? agenteDi(noti, mail.from) : undefined;
    const letta = mail ? classificaMail({ oggetto: mail.subject, corpo: mail.body, massiva: mail.massiva && !forzata && !agente, allegati: mail.allegati.map((a) => a.nome) }) : 'altro';
    // Un agente che parla di merce e pesi non è un cliente che chiede un prezzo: la pratica, se serve, la apre l'operatore
    const classe = agente && !forzata && letta === 'rfq_cliente' ? 'altro' : letta;
    const rif = riferimentiMail(mail ? `${mail.subject}\n${mail.body}` : '');
    const cliente = mail && !mail.massiva && !agente ? await clienteDaMittente(d, mail.from) : undefined;
    const daValutare = mail && !mail.massiva && !agente && ai && (cliente || tutti);
    const daElaborare = mail && (daValutare || forzata || classe !== 'altro' || rif.offerte.length > 0 || rif.pratiche.length > 0 || rif.richieste.length > 0 || !!(await praticaDelThread(d, messageId)));
    // Di un cliente o di un agente noto si conserva tutta la corrispondenza, anche quella che non apre procedure
    const interessa = mail && (daElaborare || cliente || agente);
    if (!interessa) {
      // Mail personali o pubblicità: si ricorda solo il codice, per non rileggerle. Nessun contenuto salvato.
      await d.insert(emailInbox).values({ messageId, stato: 'ignorata' }).onConflictDoNothing();
      continue;
    }
    const corpo = (mail.body.slice(0, 100_000) || '(mail senza testo)') + (mail.allegati.length ? `\n\n[Allegati, da aprire in Gmail: ${mail.allegati.map((a) => a.nome).join(', ')}]` : '');
    const riga = { direzione: mail.direzione, mittente: mail.from, oggetto: mail.subject, corpo, ricevutaAt: mail.date, classificazione: forzata && classe === 'altro' ? 'rfq_cliente' : classe, clienteId: cliente?.id ?? null, ...(daElaborare ? { stato: 'nuova' as const, esito: null } : { stato: 'elaborata' as const, esito: `Archiviata nello storico di ${(agente ?? cliente)!.nome}` }) };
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
  const chiesta = await richiestaDaCodici(d, r.richieste);
  if (chiesta) return chiesta.praticaId;
  if (r.pratiche.length) {
    const p = await d.select({ id: pratiche.id }).from(pratiche).where(inArray(pratiche.numeroFile, r.pratiche)).limit(2).all();
    if (p.length === 1) return p[0].id;
  }
  return praticaDelThread(d, m.messageId);
}

/** Senza chiave la mail è letta dal parser a regole: va detto, perché i dati possono essere incompleti. */
const SENZA_AI = '. Letta senza AI: manca la chiave API';

/** `fine`: archiviata nello storico del cliente, oppure scartata senza conservarne il contenuto. */
type Esito = { praticaId?: string; esito: string; clientSide?: true; model?: string; fine?: 'archiviata' | 'scartata' };
export interface Contesto {
  env: Env;
  d: DB;
  livello: Automazione;
  tutti?: boolean;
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
export async function preparaOfferta(k: Contesto, p: Pratica, voci?: { lines: CostLine[]; vettore?: string }): Promise<string> {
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

interface Letture {
  /** Un compito AI con testo e PDF; se il modello rifiuta i PDF si riprova con il solo testo. */
  esegui: <T>(fn: (cfg: ProviderConfig, pdf: Part[]) => Promise<TaskResult<T>>) => (cfg: ProviderConfig) => Promise<TaskResult<T>>;
  /** Da aggiungere all'esito: quali PDF sono stati letti e quali no. */
  nota: () => string;
}

/** I PDF si scaricano da Gmail solo se c'è un modello che li legge. Se non riesce, la mail si elabora lo stesso. */
async function allegatiPdf(k: Contesto, m: Mail): Promise<Letture> {
  let pdf = { parti: [] as Part[], letti: [] as string[], saltati: [] as string[] };
  const [casella, , id] = m.messageId.split(':');
  if (id && m.corpo!.includes('[Allegati, da aprire in Gmail:') && (await aiPronta(k.env, k.d))) {
    try {
      const c = (await caselle(k.env, k.d)).find((x) => x.id === casella);
      if (c) pdf = await scaricaPdf(await accesso(k.env, c), c, id);
    } catch (e) {
      console.error('PDF della mail', (e as Error).message);
      pdf.saltati.push('allegati non scaricati');
    }
  }
  return {
    esegui: (fn) => async (cfg) => {
      try {
        return await fn(cfg, pdf.parti);
      } catch (e) {
        if (!pdf.parti.length) throw e;
        console.error('Lettura con PDF', (e as Error).message);
        pdf = { parti: [], letti: [], saltati: [...pdf.saltati, ...pdf.letti] };
        return fn(cfg, []);
      }
    },
    nota: () => (pdf.letti.length ? `. Letto anche: ${pdf.letti.join(', ')}` : '') + (pdf.saltati.length ? `. Da controllare in Gmail, non letto: ${pdf.saltati.join(', ')}` : ''),
  };
}

/** Legge i prezzi nella risposta a una nostra richiesta e li mette nel confronto. */
async function leggiPrezzi(k: Contesto, m: Mail, r: NonNullable<Awaited<ReturnType<typeof richiestaDaCodici>>>): Promise<string> {
  let nota = '';
  try {
    const pdf = await allegatiPdf(k, m);
    const q = await runTask(k.env, k.d, 'carrier_quote', pdf.esegui((cfg, parti) => extractCarrierQuote(cfg, m.corpo!, parti)), r.praticaId);
    if (!q.clientSide) {
      nota = pdf.nota() + (q.fallback ? SENZA_AI : '');
      const letta = await registraRisposta(k, r, q.data, nota);
      return `${letta ? 'aggiunta al confronto' : 'da leggere a mano: nolo non trovato'}${nota}`;
    }
  } catch (e) {
    console.error('Quotazione agente', (e as Error).message);
  }
  await registraRisposta(k, r, null, nota);
  return 'da leggere a mano: i prezzi non sono stati letti';
}

async function risposta(k: Contesto, m: Mail, praticaId: string): Promise<Esito> {
  const chiesta = await richiestaDaCodici(k.d, riferimentiMail(`${m.oggetto ?? ''}\n${m.corpo ?? ''}`).richieste);
  if (chiesta?.praticaId === praticaId && m.classificazione !== 'quotazione_agente') {
    m = { ...m, classificazione: 'quotazione_agente' };
    await k.d.update(emailInbox).set({ classificazione: 'quotazione_agente' }).where(eq(emailInbox.id, m.id));
  }
  const nome = m.classificazione === 'quotazione_agente' ? 'Quotazione' : 'Risposta';
  await k.d.batch([
    k.d.insert(documenti).values({ praticaId, tipo: 'altro', nomeFile: `${nome} - ${(m.oggetto || 'senza oggetto').slice(0, 120)}.txt`, mime: 'text/plain', dimensione: m.corpo!.length, estratto: { testo: m.corpo, mittente: m.mittente } }),
    k.d.update(emailInbox).set({ praticaId, clienteId: clienteDellaPratica(praticaId) }).where(eq(emailInbox.id, m.id)),
  ]);
  const collegata = `${nome} collegata alla pratica`;
  if (chiesta?.praticaId === praticaId) {
    const letta = await leggiPrezzi(k, m, chiesta);
    // La mail è già collegata: un errore nella scelta automatica non deve farla risultare non elaborata
    const scelta = await scegliMigliore(k, praticaId).catch((e) => (console.error('Scelta automatica', e), null));
    return { praticaId, esito: `Quotazione di ${chiesta.agenteNome} ${letta}${scelta ? `. ${scelta}` : ''}` };
  }
  if (m.classificazione !== 'quotazione_agente' || k.livello !== 'offerta') return { praticaId, esito: collegata };
  const data = await loadPratica(k.d, praticaId);
  const p = data!.pratica;
  // Un prezzo deciso dall'operatore o già accettato non si tocca
  if (['chiusa', 'persa'].includes(p.stato) || data!.offerte.some((o) => o.stato === 'accettata')) return { praticaId, esito: collegata };
  if (p.preventivo && !haNoliSimulati(p.preventivo.lines)) return { praticaId, esito: `${collegata}. C’è già un preventivo: aggiornalo tu se serve` };
  const pdf = await allegatiPdf(k, m);
  const q = await runTask(k.env, k.d, 'carrier_quote', pdf.esegui((cfg, parti) => extractCarrierQuote(cfg, m.corpo!, parti)), praticaId);
  if (q.clientSide) return { praticaId, esito: `${collegata}. Importala dal preventivo: la lettura è affidata al modello locale` };
  const { lines, mode } = vociDaQuotazione(q.data, (await getSetting(k.d, 'pricing', DEFAULT_PRICING)).zrh, p.pesoKg ?? undefined, p.cbm ?? undefined);
  const nota = pdf.nota() + (q.fallback ? SENZA_AI : '');
  if (!lines.some((l) => l.category === 'freight') || (p.modalita && q.data.mode !== 'unknown' && mode !== p.modalita)) return { praticaId, esito: `${collegata}. Voci da controllare a mano nel preventivo${nota}` };
  return { praticaId, esito: `${collegata}. ${await preparaOfferta(k, p, { lines, vettore: q.data.carrier ?? q.data.agent ?? undefined })}${nota}` };
}

/** Fa decidere all'AI se una mail non riconosciuta dalle regole è una richiesta. Se non lo è restituisce l'esito finale. */
async function valuta(k: Contesto, m: Mail, pdf: Letture): Promise<'richiesta_cliente' | 'quotazione_vettore' | Esito> {
  const nome = m.clienteId ? (await k.d.select({ nome: clienti.nome }).from(clienti).where(eq(clienti.id, m.clienteId)).get())?.nome : undefined;
  const archiviata = `Archiviata nello storico di ${nome}`;
  try {
    const r = await runTask(k.env, k.d, 'rfq_extraction', pdf.esegui((cfg, parti) => valutaMail(cfg, m.corpo ? `Oggetto: ${m.oggetto ?? ''}\n\n${m.corpo}` : '', parti)));
    if (r.clientSide) return nome ? { fine: 'archiviata', esito: archiviata } : { esito: 'Da valutare: la lettura è affidata al modello locale' };
    if (r.data.tipo !== 'altro') {
      await k.d.update(emailInbox).set({ classificazione: r.data.tipo === 'richiesta_cliente' ? 'rfq_cliente' : 'quotazione_agente' }).where(eq(emailInbox.id, m.id));
      return r.data.tipo;
    }
  } catch (e) {
    if (!nome) throw e;
    console.error('Valutazione mail', (e as Error).message);
    return { fine: 'archiviata', esito: `${archiviata}. L’AI non è riuscita a valutarla: se è una richiesta, avvia tu la pratica` };
  }
  if (nome) return { fine: 'archiviata', esito: archiviata };
  const rif = riferimentiMail(`${m.oggetto ?? ''}\n${m.corpo ?? ''}`);
  // Chi cita un numero nostro scrive per lavoro: la mail resta, anche se il numero non corrisponde
  if (rif.offerte.length || rif.pratiche.length) return { esito: 'Il numero citato non corrisponde a nessuna pratica: controlla' };
  return { fine: 'scartata', esito: 'Non è una mail di lavoro' };
}

/** Avvia le procedure per una mail. `manuale`: l'ha chiesto l'operatore, quindi la pratica si apre comunque. */
async function procedi(k: Contesto, m: Mail, manuale: boolean): Promise<Esito> {
  const esistente = await trovaPratica(k.d, m);
  if (esistente) return risposta(k, m, esistente);
  const quotazione = { esito: 'Quotazione senza numero di offerta o pratica: usala nel preventivo giusto' };
  const dubbia = !manuale && !agenteDi(await elencoAgenti(k.d), m.mittente) && m.classificazione !== 'rfq_cliente' && Boolean(m.clienteId || k.tutti);
  if (!dubbia && !manuale && m.classificazione === 'quotazione_agente') return quotazione;
  const pdf = await allegatiPdf(k, m);
  if (dubbia) {
    const v = await valuta(k, m, pdf);
    if (v === 'quotazione_vettore') return quotazione;
    if (typeof v === 'object') return m.classificazione === 'quotazione_agente' ? quotazione : v;
  }
  const res = await runTask(k.env, k.d, 'rfq_extraction', pdf.esegui((cfg, parti) => extractRfq(cfg, cfg.provider !== 'demo' && m.oggetto ? `Oggetto: ${m.oggetto}\n\n${m.corpo}` : m.corpo!, parti)));
  if (res.clientSide) return { clientSide: true, model: res.model, esito: 'Lettura affidata al modello locale: apri la pratica da Nuova richiesta' };
  const nota = pdf.nota() + (res.fallback ? SENZA_AI : '');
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
    await k.d
      .update(emailInbox)
      // Di una mail personale resta solo il codice, come per quelle ignorate all'arrivo
      .set(r.fine === 'scartata' ? { stato: 'ignorata', esito: null, mittente: null, oggetto: null, corpo: null } : { stato: r.praticaId || r.fine ? 'elaborata' : 'nuova', esito: maiuscola(r.esito) })
      .where(eq(emailInbox.id, id));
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
  const { livello, tutti } = await getPosta(d);
  if (livello === 'proposta') return { restano: 0 };
  const attesa = await d
    .select({ id: emailInbox.id })
    .from(emailInbox)
    .where(and(eq(emailInbox.stato, 'nuova'), isNull(emailInbox.esito), like(emailInbox.messageId, '%:%:%')))
    .orderBy(emailInbox.ricevutaAt)
    .limit(20)
    .all();
  if (!attesa.length) return { restano: 0 };
  const r = await elaboraMail({ env, d, livello, tutti, origine: origine ?? (await getAccount(d))?.origine, da: 'Posta in arrivo' }, attesa[0].id, false);
  return { esito: r.ok ? r.esito : r.error, restano: attesa.length - 1 };
}

/**
 * Giro automatico, ogni minuto: elabora una mail in attesa oppure importa quelle nuove. Mai tutte e due,
 * perché insieme supererebbero le 50 query per esecuzione del piano gratuito.
 */
export async function giroPosta(env: Env, d: DB, minuto: number) {
  const tutte = await caselle(env, d);
  if (!tutte.length) return;
  const salvata = tutte.some((c) => c.coda);
  const segna = async (v: boolean) => {
    coda = v;
    if (v !== salvata) await segnaCoda(d, v);
  };
  // Senza novità la coda si controlla solo ogni 10 minuti: le letture gratuite del database sono limitate
  if (coda || salvata || minuto % 10 === 0) {
    const r = await elaboraProssima(env, d);
    await segna(r.restano > 0);
    if (r.esito) return;
  }
  if ((await importaPosta(env, d, tutte)).nuove) await segna(true);
}
/** Memoria dell'istanza, per le caselle nei secret: l'account collegato la salva nel database. */
let coda = false;

/** Toglie i codici delle mail ignorate ormai fuori dalla finestra di lettura e sblocca quelle interrotte. */
export async function pulisciPosta(d: DB) {
  const fa = (ms: number) => new Date(Date.now() - ms).toISOString();
  await d.batch([
    d.delete(emailInbox).where(and(eq(emailInbox.stato, 'ignorata'), lt(emailInbox.createdAt, fa(7 * 864e5)))),
    d.update(emailInbox).set({ stato: 'errore', esito: 'Elaborazione interrotta: controlla se la pratica è completa' }).where(and(eq(emailInbox.stato, 'in_corso'), lt(emailInbox.esito, fa(15 * 60e3)))),
  ]);
}

export async function elencoInbox(d: DB) {
  const [mail, noti] = await Promise.all([righeInbox(d), elencoAgenti(d)]);
  return mail.map((m) => {
    const a = agenteDi(noti, m.mittente);
    return { ...m, agenteId: a?.id ?? null, agenteNome: a?.nome ?? null };
  });
}
const righeInbox = (d: DB) => d.select({ ...getTableColumns(emailInbox), clienteNome: clienti.nome }).from(emailInbox).leftJoin(clienti, eq(clienti.id, emailInbox.clienteId)).where(inArray(emailInbox.stato, ['nuova', 'elaborata', 'errore', 'in_corso'])).orderBy(desc(emailInbox.createdAt)).limit(100).all();
