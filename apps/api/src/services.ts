import { STEPS, checkFatturePassive, stepAutomatici, currentLevel, direzioneDi, fxRate, leggiMittente, stepBlockers, type DocType, type PraticaField, type RfqExtraction } from '@cargonova/core';
import { and, desc, eq, like, sql } from 'drizzle-orm';
import { assegnaCliente } from './clienti';
import type { DB } from './db/client';
import { cargowiseEventi, checklistStep, documenti, offerte, pratiche, vociEconomiche } from './db/schema';

export type Pratica = typeof pratiche.$inferSelect;

export async function nextNumeroFile(db: DB): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `CN-${year}-`;
  const row = await db
    // Il massimo e non il conteggio: dopo un'eliminazione il conteggio darebbe un numero già usato
    .select({ n: sql<number | null>`max(cast(substr(${pratiche.numeroFile}, ${prefix.length + 1}) as integer))` })
    .from(pratiche)
    .where(like(pratiche.numeroFile, `${prefix}%`))
    .get();
  return `${prefix}${String((row?.n ?? 0) + 1).padStart(4, '0')}`;
}

/** Crea pratica + 15 righe di checklist (una per step) e la assegna al suo cliente. */
export async function createPratica(db: DB, data: Partial<typeof pratiche.$inferInsert>): Promise<string> {
  const id = crypto.randomUUID();
  const clienteId = await assegnaCliente(db, { azienda: data.clienteAzienda, nome: data.clienteNome, email: data.clienteEmail, telefono: data.rfq?.customer.phone });
  await db.batch([
    db.insert(pratiche).values({ ...data, id, clienteId }),
    db.insert(checklistStep).values(STEPS.map((s) => ({ praticaId: id, step: s.n }))),
  ]);
  return id;
}

export function praticaFromRfq(rfq: RfqExtraction, sourceEmail?: string, paese?: string): Partial<typeof pratiche.$inferInsert> {
  const mittente = leggiMittente(sourceEmail);
  return {
    stato: 'bozza',
    clienteNome: rfq.customer.name ?? mittente.nome,
    clienteAzienda: rfq.customer.company,
    clienteEmail: rfq.customer.email ?? mittente.email,
    modalita: rfq.mode === 'unknown' ? null : rfq.mode,
    direzione: direzioneDi(rfq.origin.country, rfq.destination.country, paese),
    incoterm: rfq.incoterm,
    origine: rfq.origin,
    destinazione: rfq.destination,
    merce: rfq.cargo,
    pesoKg: rfq.cargo.totalGrossKg,
    cbm: rfq.cargo.totalCbm,
    adr: rfq.cargo.adr.dangerous,
    rfq,
  };
}

export async function loadPratica(db: DB, id: string) {
  const p = await db.select().from(pratiche).where(eq(pratiche.id, id)).get();
  if (!p) return null;
  const [steps, docs, voci, off, eventi] = await Promise.all([
    db.select().from(checklistStep).where(eq(checklistStep.praticaId, id)).orderBy(checklistStep.step).all(),
    db.select().from(documenti).where(eq(documenti.praticaId, id)).orderBy(desc(documenti.createdAt)).all(),
    db.select().from(vociEconomiche).where(eq(vociEconomiche.praticaId, id)).orderBy(vociEconomiche.createdAt).all(),
    db.select().from(offerte).where(eq(offerte.praticaId, id)).orderBy(desc(offerte.revisione)).all(),
    db.select().from(cargowiseEventi).where(eq(cargowiseEventi.praticaId, id)).orderBy(cargowiseEventi.createdAt).all(),
  ]);
  const completed = steps.filter((s) => s.stato === 'completato').map((s) => s.step);
  const ctx = gateContext(p, completed, docs);
  const blockers = Object.fromEntries(STEPS.map((s) => [s.n, completed.includes(s.n) ? [] : stepBlockers(s.n, ctx)]));
  return { pratica: p, steps, eventi, documenti: docs, voci, blockers, pl: profitAndLoss(voci), offerte: off, checkFatture: checkFatturePassive(voci, docs, { valuta: p.valuta }) };
}

export function gateContext(p: Pratica, completedSteps: number[], docs: { tipo: string }[]) {
  const fields: Partial<Record<PraticaField, unknown>> = {
    cliente: p.clienteAzienda || p.clienteNome || p.clienteEmail,
    modalita: p.modalita,
    incoterm: p.incoterm,
    origine: p.origine?.city,
    destinazione: p.destinazione?.city,
    peso_kg: p.pesoKg,
    numero_file: p.numeroFile,
    booking_ref: p.bookingRef,
    etd: p.etd,
    atd: p.atd,
    ata: p.ata,
    fatture_verificate: p.fattureVerificateAt,
  };
  return { completedSteps, documents: docs.map((d) => ({ tipo: d.tipo as DocType })), fields };
}

export function profitAndLoss(voci: (typeof vociEconomiche.$inferSelect)[]) {
  const sum = (tipo: 'costo' | 'ricavo', fase: 'preventivo' | 'consuntivo') =>
    Math.round(voci.filter((v) => v.tipo === tipo && v.fase === fase).reduce((a, v) => a + v.importoPratica, 0) * 100) / 100;
  const pc = sum('costo', 'preventivo');
  const pr = sum('ricavo', 'preventivo');
  const cc = sum('costo', 'consuntivo');
  const cr = sum('ricavo', 'consuntivo');
  return {
    preventivo: { costi: pc, ricavi: pr, margine: Math.round((pr - pc) * 100) / 100 },
    consuntivo: { costi: cc, ricavi: cr, margine: Math.round((cr - cc) * 100) / 100 },
    scostamentoCosti: pc ? Math.round(((cc - pc) / pc) * 1000) / 10 : null,
  };
}

/** Chiude uno step rispettando i blocchi operativi; aggiorna livello e stato della pratica. */
export async function completeStep(db: DB, praticaId: string, stepN: number, by: string) {
  const data = await loadPratica(db, praticaId);
  if (!data) return { ok: false as const, status: 404, error: 'Pratica non trovata' };
  const blockers = data.blockers[stepN] ?? [];
  if (data.steps.find((s) => s.step === stepN)?.stato === 'completato') return { ok: true as const };
  if (blockers.length) return { ok: false as const, status: 409, error: 'Step bloccato', blockers };

  const completed = [...data.steps.filter((s) => s.stato === 'completato').map((s) => s.step), stepN];
  const level = currentLevel(completed);
  await db.batch([
    db
      .update(checklistStep)
      .set({ stato: 'completato', completatoAt: new Date().toISOString(), completatoDa: by })
      .where(and(eq(checklistStep.praticaId, praticaId), eq(checklistStep.step, stepN))),
    db
      .update(pratiche)
      .set({ livello: Math.min(level, 5), stato: level === 6 ? 'chiusa' : stepN >= 1 && data.pratica.stato === 'bozza' ? 'attiva' : data.pratica.stato })
      .where(eq(pratiche.id, praticaId)),
  ]);
  return { ok: true as const };
}

/**
 * Step 4 senza CargoWise: l'operatore registra la conferma d'ordine arrivata per mail o telefono.
 * Documento, numero file e chiusura dello step in un solo passaggio.
 */
export async function apriPratica(db: DB, praticaId: string, o: { riferimento?: string; note?: string }, by: string) {
  const data = await loadPratica(db, praticaId);
  if (!data) return { ok: false as const, status: 404 as const, error: 'Pratica non trovata' };
  const { pratica: p } = data;
  if (['chiusa', 'persa'].includes(p.stato)) return { ok: false as const, status: 409 as const, error: `La pratica è ${p.stato}` };
  const prima = data.blockers[4]?.find((b) => b.kind === 'previous_step');
  if (prima) return { ok: false as const, status: 409 as const, error: prima.message };
  const nomeFile = `Conferma d'ordine${o.riferimento ? ` ${o.riferimento}` : ''} (registrata a mano)`;
  if (!data.documenti.some((x) => x.tipo === 'conferma_ordine'))
    await db.insert(documenti).values({ praticaId, tipo: 'conferma_ordine', nomeFile, mime: 'text/plain', estratto: { riferimento: o.riferimento, note: o.note, registrataDa: by } });
  if (!p.numeroFile) await db.update(pratiche).set({ numeroFile: await nextNumeroFile(db) }).where(eq(pratiche.id, praticaId));
  const r = await completeStep(db, praticaId, 4, by);
  if (!r.ok) return { ok: false as const, status: 409 as const, error: r.error };
  return { ok: true as const, pratica: await avanza(db, praticaId) };
}

/** Istruzioni per chiudere più step insieme, da eseguire in un unico batch. */
export function chiudiStep(db: DB, p: Pratica, completati: number[], nuovi: number[], by: (step: number) => string) {
  const level = currentLevel([...completati, ...nuovi]);
  const quando = new Date().toISOString();
  return [
    ...nuovi.map((n) => db.update(checklistStep).set({ stato: 'completato' as const, completatoAt: quando, completatoDa: by(n) }).where(and(eq(checklistStep.praticaId, p.id), eq(checklistStep.step, n)))),
    db.update(pratiche).set({ livello: Math.min(level, 5), stato: 'attiva' as const }).where(eq(pratiche.id, p.id)),
  ];
}

/** Chiude gli step già coperti dall'accettazione del cliente o dagli eventi CargoWise ricevuti. */
export async function avanza(db: DB, praticaId: string) {
  const data = await loadPratica(db, praticaId);
  if (!data || ['chiusa', 'persa'].includes(data.pratica.stato)) return data;
  const fatti = data.steps.filter((s) => s.stato === 'completato').map((s) => s.step);
  const nuovi = stepAutomatici(gateContext(data.pratica, fatti, data.documenti), { eventi: data.eventi.filter((e) => e.direzione === 'in').map((e) => e.evento), offertaAccettata: data.offerte.some((o) => o.stato === 'accettata') });
  if (!nuovi.length) return data;
  const [primo, ...altri] = chiudiStep(db, data.pratica, fatti, nuovi, (n) => (n <= 3 ? 'Offerta accettata' : 'CargoWise'));
  await db.batch([primo, ...altri]);
  return loadPratica(db, praticaId);
}

export async function reopenStep(db: DB, praticaId: string, stepN: number) {
  // Riaprire uno step riapre anche i successivi: la continuità dati va ricontrollata.
  await db
    .update(checklistStep)
    .set({ stato: 'da_fare', completatoAt: null, completatoDa: null })
    .where(and(eq(checklistStep.praticaId, praticaId), sql`${checklistStep.step} >= ${stepN}`));
  const rows = await db.select().from(checklistStep).where(and(eq(checklistStep.praticaId, praticaId), eq(checklistStep.stato, 'completato'))).all();
  const level = currentLevel(rows.map((r) => r.step));
  await db.update(pratiche).set({ livello: Math.min(level, 5), stato: 'attiva' }).where(eq(pratiche.id, praticaId));
}

export function convert(amount: number, from: string, to: string, fx: Record<string, number>) {
  return Math.round(amount * fxRate(from, to, fx) * 100) / 100;
}
