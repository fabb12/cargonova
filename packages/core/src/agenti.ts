/**
 * Richiesta noli agli agenti (step 2): a chi scrivere, testo delle mail e confronto delle risposte.
 * Stesse regole nell'API e nella demo.
 */
import { costoNolo, hash, haNoliSimulati, type OffertaNolo } from './noli';
import { MODE_LABELS, type CostLine, type QuoteInput, type TransportMode } from './pricing';
import type { CarrierQuote, RfqExtraction } from './schemas';

export interface Agente {
  id: string;
  nome: string;
  /** A questo si scrive */
  email: string;
  /** Da questi può rispondere */
  altreEmail?: string[];
  lingua: 'it' | 'en';
  /** Vuoto = tutte */
  modalita: TransportMode[];
  /** Codici ISO dei Paesi coperti, in partenza o in arrivo. Vuoto = tutti */
  paesi: string[];
  attivo: boolean;
  note: string | null;
}

/** `auto`: a risposte complete, o alla scadenza, il prezzo migliore entra da solo nel preventivo. */
export interface SceltaAgenti {
  auto: boolean;
  /** Quanti agenti preselezionare quando c'è uno storico */
  quanti: number;
}
export const DEFAULT_SCELTA_AGENTI: SceltaAgenti = { auto: false, quanti: 3 };
/** Invii per volta: il piano gratuito del Worker limita le chiamate di ogni esecuzione. */
export const MAX_AGENTI = 10;

/** Quotazione letta dalla risposta di un agente. */
export interface QuotazioneAgente {
  lines: CostLine[];
  /** Modalità quotata: può essere diversa da quella chiesta */
  mode: TransportMode;
  vettore: string | null;
  transito: string | null;
  validita: string | null;
}

/** Codice nell'oggetto della mail: collega la risposta alla richiesta. Uguale se si riscrive allo stesso agente. */
export function codiceRichiesta(praticaId: string, agenteId: string, mode: TransportMode): string {
  return `RN-${hash(`${praticaId}|${agenteId}|${mode}`).toString(16).toUpperCase().padStart(8, '0')}`;
}

/* ------------------------------- a chi scrivere ------------------------------ */

/** Costo già ricevuto da un agente su una tratta simile. */
export interface PrezzoPassato {
  praticaId: string;
  agenteId: string;
  costo: number;
  valuta: string;
}

export interface Proposta {
  agente: Agente;
  /** Quanto costa in media rispetto al migliore della stessa gara: 1 = sempre il più basso. null = nessun confronto */
  indice: number | null;
  gare: number;
  selezionato: boolean;
}

/** Agenti adatti a modalità e Paesi, dal più conveniente in passato. I preselezionati si possono cambiare. */
export function proponiAgenti(agenti: Agente[], storico: PrezzoPassato[], t: { mode: TransportMode; paesi: (string | null | undefined)[] }, quanti = DEFAULT_SCELTA_AGENTI.quanti): Proposta[] {
  const paesi = t.paesi.filter(Boolean).map((p) => p!.toUpperCase());
  const adatti = agenti.filter((a) => a.attivo && (!a.modalita.length || a.modalita.includes(t.mode)) && (!a.paesi.length || !paesi.length || a.paesi.some((p) => paesi.includes(p))));

  // Si confrontano solo prezzi della stessa pratica e nella stessa valuta: pesi e tratte diverse non sono paragonabili
  const gare = new Map<string, PrezzoPassato[]>();
  for (const p of storico.filter((x) => x.costo > 0)) {
    const k = `${p.praticaId}|${p.valuta}`;
    gare.set(k, [...(gare.get(k) ?? []), p]);
  }
  const rapporti = new Map<string, number[]>();
  for (const g of gare.values()) {
    if (new Set(g.map((x) => x.agenteId)).size < 2) continue;
    const minimo = Math.min(...g.map((x) => x.costo));
    for (const p of g) rapporti.set(p.agenteId, [...(rapporti.get(p.agenteId) ?? []), p.costo / minimo]);
  }
  const righe = adatti.map((agente) => {
    const r = rapporti.get(agente.id) ?? [];
    return { agente, gare: r.length, indice: r.length ? r.reduce((a, b) => a + b, 0) / r.length : null, selezionato: false };
  });
  righe.sort((a, b) => (a.indice ?? Infinity) - (b.indice ?? Infinity) || b.gare - a.gare || a.agente.nome.localeCompare(b.agente.nome));
  const n = righe.some((r) => r.indice !== null) ? Math.min(quanti, MAX_AGENTI) : MAX_AGENTI;
  return righe.map((r, i) => ({ ...r, selezionato: i < n }));
}

/* ------------------------------------ mail ----------------------------------- */

export interface PraticaDaChiedere {
  id: string;
  incoterm: string | null;
  origine: { city: string | null; country: string | null; postalCode?: string | null } | null;
  destinazione: { city: string | null; country: string | null; postalCode?: string | null } | null;
  merce: Partial<RfqExtraction['cargo']> | null;
  pesoKg: number | null;
  cbm: number | null;
  adr: boolean;
  rfq?: { readyDate?: string | null } | null;
}

/** Cosa serve per scrivere agli agenti. Vuoto = si può procedere. */
export function mancaPerAgenti(p: PraticaDaChiedere): string[] {
  const m: string[] = [];
  if (!p.origine?.city) m.push('origine');
  if (!p.destinazione?.city) m.push('destinazione');
  if (!p.pesoKg) m.push('peso lordo');
  return m;
}

const TESTI = {
  it: {
    modi: MODE_LABELS as Record<TransportMode, string>, oggetto: 'Richiesta quotazione', saluto: 'Buongiorno', intro: 'vi chiediamo la vostra migliore quotazione per la seguente spedizione:',
    modo: 'Modalità', da: 'Da', a: 'A', resa: 'Resa', merce: 'Merce', colli: 'Colli', collo: 'colli', peso: 'Peso lordo', volume: 'Volume', pronta: 'Merce pronta', adr: 'MERCE PERICOLOSA', no: 'Merce non pericolosa', imp: 'Non sovrapponibile', definire: 'da definire',
    chiedi: 'Indicate per favore, voce per voce e con la valuta: nolo, spese di origine, spese di destino, consegna, eventuali minimi, tempo di transito e validità.',
    entro: (d: string) => `Vi preghiamo di rispondere entro il ${d}, lasciando il codice {c} nell'oggetto.`, saluti: 'Cordiali saluti',
  },
  en: {
    modi: { air: 'Air freight', sea_lcl: 'Sea freight LCL', sea_fcl: 'Sea freight FCL', road: 'Road freight', rail: 'Rail freight', express: 'Express courier' } as Record<TransportMode, string>, oggetto: 'Rate request', saluto: 'Dear partner', intro: 'please send us your best quotation for the following shipment:',
    modo: 'Mode', da: 'From', a: 'To', resa: 'Incoterm', merce: 'Goods', colli: 'Packages', collo: 'packages', peso: 'Gross weight', volume: 'Volume', pronta: 'Cargo ready', adr: 'DANGEROUS GOODS', no: 'Non-dangerous goods', imp: 'Not stackable', definire: 'to be confirmed',
    chiedi: 'Please quote each item separately with its currency: freight, origin charges, destination charges, delivery, any minimums, transit time and validity.',
    entro: (d: string) => `Please reply by ${d} and keep the code {c} in the subject.`, saluti: 'Best regards',
  },
};

/** Testo pronto per un agente. Non contiene il cliente, i suoi riferimenti, l'indirizzo di ritiro né i nostri prezzi. */
export function emailAgente(p: PraticaDaChiedere, agente: Pick<Agente, 'id' | 'email' | 'lingua'>, mode: TransportMode, scadenza: string, firma: string): { codice: string; to: string; subject: string; body: string } {
  const l = TESTI[agente.lingua];
  const codice = codiceRichiesta(p.id, agente.id, mode);
  const luogo = (x: PraticaDaChiedere['origine']) => [[x?.postalCode, x?.city].filter(Boolean).join(' '), x?.country].filter(Boolean).join(', ') || l.definire;
  const data = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
  const m = p.merce ?? {};
  const colli = (m.packages ?? []).map((k) => `${k.count} ${k.type ?? l.collo}${k.lengthCm && k.widthCm && k.heightCm ? ` ${k.lengthCm}x${k.widthCm}x${k.heightCm} cm` : ''}`).join(', ');
  const pericolo = [m.adr?.unNumber && `UN ${m.adr.unNumber.replace(/^UN\s*/i, '')}`, m.adr?.class && `cl. ${m.adr.class}`, m.adr?.packingGroup && `PG ${m.adr.packingGroup}`].filter(Boolean).join(', ');
  const righe: [string, string | null | undefined | false][] = [
    [l.modo, l.modi[mode]],
    [l.da, luogo(p.origine)],
    [l.a, luogo(p.destinazione)],
    [l.resa, p.incoterm ?? l.definire],
    [l.merce, m.description],
    [l.colli, colli],
    [l.peso, p.pesoKg ? `${p.pesoKg} kg` : null],
    [l.volume, p.cbm ? `${p.cbm} m³` : null],
    [l.pronta, p.rfq?.readyDate && data(p.rfq.readyDate)],
  ];
  return {
    codice,
    to: agente.email,
    subject: `${l.oggetto} ${codice} - ${p.origine?.city ?? '?'} / ${p.destinazione?.city ?? '?'} - ${l.modi[mode]}`,
    body: [
      `${l.saluto},`, '', l.intro, '',
      ...righe.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
      p.adr ? `${l.adr}${pericolo ? `: ${pericolo}` : ''}` : l.no,
      ...(m.stackable === false ? [l.imp] : []),
      '', l.chiedi, l.entro(data(scadenza)).replace('{c}', codice), '', l.saluti, firma,
    ].join('\n'),
  };
}

/** Il codice deve restare nell'oggetto anche se l'operatore lo riscrive. */
export const conCodice = (oggetto: string, codice: string) => (oggetto.includes(codice) ? oggetto : `${oggetto} ${codice}`.trim());

/* ---------------------------------- confronto --------------------------------- */

export const quotazioneDa = (q: CarrierQuote, voci: { lines: CostLine[]; mode: TransportMode }): QuotazioneAgente => ({
  lines: voci.lines, mode: voci.mode, vettore: q.carrier, transito: q.transitTime ?? q.schedule, validita: q.validity,
});

export interface RigaConfronto {
  id: string;
  tipo: 'agente' | 'vettore';
  nome: string;
  /** Vettore usato dall'agente o servizio */
  dettaglio: string | null;
  mode: TransportMode;
  costo: number | null;
  transito: string | null;
  validita: string | null;
  /** Voci che nella quotazione non ci sono */
  mancano: string[];
  /** Perché non si può usare o confrontare */
  avviso: string | null;
  simulato: boolean;
  migliore: boolean;
}

function vociMancanti(lines: CostLine[], mode: TransportMode): string[] {
  if (mode === 'express') return [];
  const c = new Set(lines.map((l) => l.category));
  return [...(c.has('origin') ? [] : ['spese di origine']), ...(c.has('destination') ? [] : ['spese di destino']), ...(c.has('transport') ? [] : ['consegna'])];
}

/**
 * Tutte le quotazioni nella valuta del preventivo, dalla più conveniente. `migliore` è il costo più basso tra le
 * quotazioni più complete: un prezzo senza spese di destino non batte uno che le comprende. Mai una tariffa finta o scaduta.
 */
export function confrontaQuotazioni(
  agenti: { id: string; nome: string; mode: TransportMode; quotazione: QuotazioneAgente }[],
  vettori: OffertaNolo[],
  input: Omit<QuoteInput, 'lines' | 'marginPct'>,
  oggi: string,
): RigaConfronto[] {
  const costo = (lines: CostLine[], mode: TransportMode) => costoNolo({ lines } as OffertaNolo, { ...input, mode });
  const scaduta = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && v < oggi ? 'Quotazione scaduta' : null);
  const righe: RigaConfronto[] = [
    ...agenti.map(({ id, nome, mode, quotazione: q }) => {
      const nolo = q.lines.some((l) => l.category === 'freight');
      const c = nolo ? costo(q.lines, q.mode) : null;
      const avviso = !nolo ? 'Nolo non trovato: leggi la risposta' : q.mode !== mode ? `Quotata per ${MODE_LABELS[q.mode]}, chiesta per ${MODE_LABELS[mode]}` : c === null ? 'Manca il cambio' : scaduta(q.validita);
      return { id, tipo: 'agente' as const, nome, dettaglio: q.vettore, mode: q.mode, costo: c, transito: q.transito, validita: q.validita, mancano: nolo ? vociMancanti(q.lines, q.mode) : [], avviso, simulato: haNoliSimulati(q.lines), migliore: false };
    }),
    ...vettori.map((o) => {
      const c = costo(o.lines, input.mode);
      return { id: o.id, tipo: 'vettore' as const, nome: o.vettore, dettaglio: o.servizio, mode: input.mode, costo: c, transito: `${o.transitGiorni.join('-')} giorni`, validita: o.validaFino, mancano: vociMancanti(o.lines, input.mode), avviso: c === null ? 'Manca il cambio' : scaduta(o.validaFino), simulato: o.simulato, migliore: false };
    }),
  ].sort((a, b) => (a.costo ?? Infinity) - (b.costo ?? Infinity));
  const valide = righe.filter((r) => r.costo !== null && r.costo > 0 && !r.avviso && !r.simulato && r.mode === input.mode);
  const completezza = Math.min(...valide.map((r) => r.mancano.length));
  const prima = valide.find((r) => r.mancano.length === completezza);
  if (prima) prima.migliore = true;
  return righe;
}
