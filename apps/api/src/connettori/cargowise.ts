/**
 * CargoWise. `applicaAggiornamento` è l'unico punto da cui i dati di CargoWise entrano in una pratica:
 * oggi riceve gli aggiornamenti del simulatore, domani quelli tradotti dai messaggi reali.
 */
import { EVENTI_CW, campiVuoti, isSimulato, prossimoEventoCw, simulaCargowise, stepAutomatici, type AggiornamentoCw } from '@cargonova/core';
import { and, eq, inArray, isNull, like } from 'drizzle-orm';
import type { DB } from '../db/client';
import { cargowiseEventi, documenti, pratiche, vociEconomiche } from '../db/schema';
import { chiudiStep, convert, gateContext, loadPratica, nextNumeroFile, reopenStep, type Pratica } from '../services';
import { oggi } from '../offerte';

type Completa = NonNullable<Awaited<ReturnType<typeof loadPratica>>>;
type Esito = { ok: true; messaggio: string } | { ok: false; status: 400 | 404 | 409; error: string };
type Cambi = (base: string) => Promise<Record<string, number>>;

const ricevuti = (data: Completa) => data.eventi.filter((e) => e.direzione === 'in').map((e) => e.evento);
const completati = (data: Completa) => data.steps.filter((s) => s.stato === 'completato').map((s) => s.step);
const aBlocchi = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export async function applicaAggiornamento(d: DB, data: Completa, a: AggiornamentoCw, cambi: Cambi): Promise<Esito> {
  const p = data.pratica;
  if (data.eventi.some((e) => e.rif === a.rif)) return { ok: false, status: 409, error: 'Aggiornamento già ricevuto' };
  const simulato = isSimulato(a.cargowiseId);
  if (p.cargowiseId && isSimulato(p.cargowiseId) !== simulato) return { ok: false, status: 409, error: 'La pratica contiene dati simulati: azzera la simulazione prima di collegarla a CargoWise' };

  const estere = a.voci.some((v) => v.valuta !== p.valuta);
  const rates = estere ? await cambi(p.valuta) : {};
  const manca = a.voci.find((v) => v.valuta !== p.valuta && !rates[v.valuta]);
  if (manca) return { ok: false, status: 400, error: `Cambio ${manca.valuta}→${p.valuta} non disponibile: aggiungilo in Impostazioni` };

  const campi: Partial<Pratica> = campiVuoti(p, a.campi);
  if (a.evento === 'conferma_ordine' && !p.numeroFile) campi.numeroFile = await nextNumeroFile(d);
  const costi = a.voci.some((v) => v.tipo === 'costo');
  const nuova: Pratica = { ...p, ...campi, ...(costi ? { fattureVerificateAt: null } : {}) };
  const fatti = completati(data);
  const chiusi = stepAutomatici(gateContext(nuova, fatti, [...data.documenti, ...a.documenti]), { eventi: [...ricevuti(data), a.evento], offertaAccettata: data.offerte.some((o) => o.stato === 'accettata') });

  const docs = a.documenti.map((x) => ({ praticaId: p.id, tipo: x.tipo, nomeFile: x.nomeFile, mime: 'application/pdf', estratto: x.estratto, fonte: 'cargowise' as const, cargowiseRef: x.rif }));
  const voci = a.voci.map((v) => ({ ...v, praticaId: p.id, fase: 'consuntivo' as const, fonte: 'cargowise', importoPratica: convert(v.importo, v.valuta, p.valuta, rates) }));
  try {
    // Tutto o niente: se il messaggio è già stato registrato l'indice univoco annulla l'intero batch
    await d.batch([
      d.insert(cargowiseEventi).values({ praticaId: p.id, direzione: 'in', evento: a.evento, rif: a.rif, messaggio: a.messaggio, campi: campi as Record<string, string>, simulato }),
      d.update(pratiche).set({ ...campi, cargowiseId: a.cargowiseId, ...(costi ? { fattureVerificateAt: null, fattureVerificateDa: null } : {}) }).where(eq(pratiche.id, p.id)),
      // D1 accetta al massimo 100 parametri per istruzione
      ...aBlocchi(docs, 8).map((x) => d.insert(documenti).values(x)),
      ...aBlocchi(voci, 6).map((x) => d.insert(vociEconomiche).values(x)),
      ...(chiusi.length ? chiudiStep(d, p, fatti, chiusi, (n) => (n <= 3 ? 'Offerta accettata' : 'CargoWise')) : []),
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(`${(e as Error).message} ${(e as { cause?: Error }).cause?.message ?? ''}`)) return { ok: false, status: 409, error: 'Aggiornamento già ricevuto: ricarica la pratica' };
    throw e;
  }
  return { ok: true, messaggio: a.messaggio };
}

/** Fa arrivare dal simulatore l'evento successivo dell'iter. */
export async function simulaProssimo(d: DB, praticaId: string, cambi: Cambi): Promise<Esito> {
  const data = await loadPratica(d, praticaId);
  if (!data) return { ok: false, status: 404, error: 'Pratica non trovata' };
  const { pratica: p } = data;
  if (p.stato === 'chiusa' || p.stato === 'persa') return { ok: false, status: 409, error: `La pratica è ${p.stato}` };
  if (p.cargowiseId && !isSimulato(p.cargowiseId)) return { ok: false, status: 409, error: 'Pratica collegata a CargoWise: la simulazione non è disponibile' };
  const fatti = completati(data);
  if (!fatti.includes(3) && !data.offerte.some((o) => o.stato === 'accettata')) return { ok: false, status: 409, error: "CargoWise invia la conferma d'ordine dopo l'accettazione dell'offerta" };
  const ev = prossimoEventoCw(ricevuti(data), fatti);
  if (!ev) return { ok: false, status: 409, error: 'Non ci sono altri eventi da ricevere' };
  return applicaAggiornamento(d, data, simulaCargowise(ev.id, p, { oggi: oggi(), voci: data.voci }), cambi);
}

/** Allinea a CargoWise i documenti nati in Cargonova. Per ora l'invio è simulato: nessun dato lascia l'app. */
export async function simulaInvioDocumenti(d: DB, praticaId: string): Promise<Esito> {
  const data = await loadPratica(d, praticaId);
  if (!data) return { ok: false, status: 404, error: 'Pratica non trovata' };
  if (!data.pratica.cargowiseId) return { ok: false, status: 409, error: 'La spedizione non è ancora aperta in CargoWise' };
  if (!isSimulato(data.pratica.cargowiseId)) return { ok: false, status: 409, error: 'Pratica collegata a CargoWise: la simulazione non è disponibile' };
  const da = data.documenti.filter((x) => !x.cargowiseRef);
  if (!da.length) return { ok: false, status: 409, error: 'I documenti sono già allineati' };
  const messaggio = da.length === 1 ? '1 documento inviato' : `${da.length} documenti inviati`;
  const rif = `SIM-OUT-${crypto.randomUUID()}`;
  await d.batch([
    d.insert(cargowiseEventi).values({ praticaId, direzione: 'out', evento: 'documenti', rif, messaggio, simulato: true }),
    ...aBlocchi(da, 80).map((x) => d.update(documenti).set({ cargowiseRef: rif }).where(and(isNull(documenti.cargowiseRef), inArray(documenti.id, x.map((y) => y.id))))),
  ]);
  return { ok: true, messaggio };
}

/** Toglie dalla pratica tutto ciò che viene dal simulatore; i dati veri restano. */
export async function azzeraSimulazione(d: DB, praticaId: string): Promise<Esito> {
  const data = await loadPratica(d, praticaId);
  if (!data) return { ok: false, status: 404, error: 'Pratica non trovata' };
  const finti = data.eventi.filter((e) => e.simulato);
  if (!finti.length) return { ok: false, status: 409, error: 'Non ci sono dati simulati' };
  const p = data.pratica as Record<string, unknown>;
  const vuota: Record<string, null> = { cargowiseId: null };
  for (const e of finti) for (const [k, v] of Object.entries(e.campi ?? {})) if (p[k] === v) vuota[k] = null; // se l'operatore l'ha corretto, resta
  const costi = data.voci.some((v) => v.fonte === 'cargowise' && v.tipo === 'costo');
  await d.batch([
    d.delete(documenti).where(and(eq(documenti.praticaId, praticaId), eq(documenti.fonte, 'cargowise'), like(documenti.cargowiseRef, 'SIM-%'))),
    d.update(documenti).set({ cargowiseRef: null }).where(and(eq(documenti.praticaId, praticaId), like(documenti.cargowiseRef, 'SIM-%'))),
    d.delete(vociEconomiche).where(and(eq(vociEconomiche.praticaId, praticaId), eq(vociEconomiche.fonte, 'cargowise'), like(vociEconomiche.numeroDocumento, 'SIM-%'))),
    d.delete(cargowiseEventi).where(and(eq(cargowiseEventi.praticaId, praticaId), eq(cargowiseEventi.simulato, true))),
    d.update(pratiche).set({ ...vuota, ...(costi ? { fattureVerificateAt: null, fattureVerificateDa: null } : {}) }).where(eq(pratiche.id, praticaId)),
  ]);
  const passi = finti.flatMap((e) => EVENTI_CW.find((x) => x.id === e.evento && e.direzione === 'in')?.step ?? []);
  if (passi.length) await reopenStep(d, praticaId, Math.min(...passi));
  return { ok: true, messaggio: 'Dati simulati eliminati' };
}
