/** Posta in arrivo: quali mail interessano, a quale pratica si riferiscono e se bastano i dati per quotare. */
import { costoNolo, type OffertaNolo } from './noli';
import { MODE_LABELS, buildAirExwZrhLines, chargeableWeight, round, type CostLine, type QuoteInput, type TransportMode, type ZrhDefaults } from './pricing';
import type { CarrierQuote } from './schemas';

/** proposta: legge e classifica · pratica: apre la bozza · offerta: prepara anche preventivo e offerta */
export const AUTOMAZIONI = ['proposta', 'pratica', 'offerta'] as const;
export type Automazione = (typeof AUTOMAZIONI)[number];
export type ClasseMail = 'quotazione_agente' | 'rfq_cliente' | 'altro';

/** Termini tecnici: bastano con una qualsiasi parola di richiesta. */
const TECNICI = [
  /\d\s*(KGS?|CBM|M3|M³|MC|PALLETS?|BANCAL[EI]|COLL[IO]|CASS[AE]|CARTON[IS]?)\b/,
  /\b(EXW|FCA|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/,
  /\b(FCL|LCL|FTL|LTL|AWB|B\/L|CONTAINER|GROUPAGE|AIR ?FREIGHT|SEA ?FREIGHT|OCEAN FREIGHT|RAIL ?FREIGHT|(VIA|BY) RAIL|VIA (AEREA|MARE|TRENO)|FERROVIARI[OA])\b/,
];
/** Termini comuni anche nella pubblicità («offerta, spedizione gratuita»): da soli serve una richiesta esplicita. */
const GENERICI = /\b(SPEDIZION[EI](?! (GRATUIT|GRATIS|VELOCE|INCLUS))|SHIPMENT|TRASPORTO|NOLO|NOLI|SDOGANAMENTO|CUSTOMS CLEARANCE|PICK ?UP|RITIRO|IMPORT|EXPORT|IMPORTAZIONE|ESPORTAZIONE)\b/;
const RICHIESTA = /(QUOTAZION|\bQUOTA(RE|RMI|RCI|TEMI|TECI)\b|PREVENTIV|\bRFQ\b|\bQUOT(E|ATION)\b|RATE REQUEST|TARIFF)/;
/** Con un PDF allegato i dati possono essere tutti lì: basta che testo o nome del file chiedano una quotazione. «Preventivo» da solo no: è comune anche nella posta personale. */
const RICHIESTA_CON_PDF = /(QUOTAZION|\bQUOTA(RE|RMI|RCI|TEMI|TECI)\b|\bRFQ\b|\bQUOTATION\b|RATE REQUEST|REQUEST FOR QUOTE|RICHIESTA (DI )?(PREVENTIVO|OFFERTA)|PACKING ?LIST)/;
const RICHIESTA_VAGA = /(OFFERTA|COSTO|PREZZ|SPEDIRE|TRASPORTARE)/;

export function classificaMail(m: { oggetto?: string | null; corpo: string; massiva?: boolean; allegati?: string[] }): ClasseMail {
  if (m.massiva) return 'altro';
  const t = `${m.oggetto ?? ''}\n${m.corpo}`.toUpperCase();
  if (/\b(USD|EUR|CHF|GBP)\s*\d|\d\s*(USD|EUR|CHF|GBP)\b/.test(t) && /(LOCAL CHARGES|TERMINAL|\/ ?(KG|CBM|W\/M|AWB|CNTR)\b|TRANSIT TIME)/.test(t)) return 'quotazione_agente';
  const pdf = (m.allegati ?? []).filter((n) => /\.pdf$/i.test(n));
  if (pdf.length && RICHIESTA_CON_PDF.test(`${t}\n${pdf.join('\n').toUpperCase().replace(/[_-]+/g, ' ')}`)) return 'rfq_cliente';
  const tecnici = TECNICI.filter((r) => r.test(t)).length;
  const generico = GENERICI.test(t);
  const chiede = RICHIESTA.test(t);
  return tecnici >= 2 || (tecnici === 1 && (generico || chiede || RICHIESTA_VAGA.test(t))) || (generico && chiede) ? 'rfq_cliente' : 'altro';
}

/** Numeri di offerta e di pratica citati nella mail: servono a riconoscere le risposte. */
export function riferimentiMail(testo: string): { offerte: string[]; pratiche: string[]; richieste: string[] } {
  const trova = (r: RegExp) => [...new Set([...testo.toUpperCase().matchAll(r)].map((m) => m[0]))].slice(0, 5);
  return { offerte: trova(/\bOFF-\d{4}-\d{4,}\b/g), pratiche: trova(/\bCN-\d{4}-\d{4,}\b/g), richieste: trova(/\bRN-[0-9A-F]{8}\b/g) };
}

/** Una mail diventa pratica solo se contiene almeno due informazioni utili su tratta e merce. */
export const eRichiesta = (r: { origin: { city: string | null }; destination: { city: string | null }; cargo: { totalGrossKg: number | null; totalCbm: number | null } }) =>
  [r.origin.city, r.destination.city, r.cargo.totalGrossKg || r.cargo.totalCbm].filter(Boolean).length >= 2;

export interface PraticaDaQuotare {
  modalita: string | null;
  origine: { city: string | null } | null;
  destinazione: { city: string | null } | null;
  pesoKg: number | null;
  cbm: number | null;
  adr: boolean;
  merce: { goodsValue?: number | null; goodsCurrency?: string | null; packages?: { count: number; lengthCm: number | null; widthCm: number | null; heightCm: number | null }[] } | null;
}

function volume(p: PraticaDaQuotare) {
  if (p.cbm) return p.cbm;
  const colli = p.merce?.packages ?? [];
  if (!colli.length || colli.some((c) => !c.lengthCm || !c.widthCm || !c.heightCm)) return 0;
  return round(colli.reduce((a, c) => a + (c.count * c.lengthCm! * c.widthCm! * c.heightCm!) / 1e6, 0), 3);
}

/** Cosa impedisce di calcolare il prezzo senza l'operatore. Vuoto = si può procedere. */
export function mancaPerQuotare(p: PraticaDaQuotare): string[] {
  const m: string[] = [];
  if (!p.modalita || !(p.modalita in MODE_LABELS)) m.push('modalità di trasporto');
  if (!p.origine?.city) m.push('origine');
  if (!p.destinazione?.city) m.push('destinazione');
  if (!p.pesoKg) m.push('peso lordo');
  if (p.modalita !== 'sea_fcl' && !volume(p)) m.push('dimensioni o volume');
  return m;
}

export interface ParametriPrezzo {
  quoteCurrency: string;
  marginPct: number;
  marginFixed?: number;
  fxMarkupPct?: number;
}

export function inputAutomatico(p: PraticaDaQuotare, prezzi: ParametriPrezzo, fx: Record<string, number>, lines: CostLine[], vettore?: string): QuoteInput {
  return {
    mode: p.modalita as TransportMode,
    grossKg: p.pesoKg ?? 0,
    cbm: volume(p),
    goodsValue: p.merce?.goodsValue ?? undefined,
    goodsCurrency: p.merce?.goodsCurrency ?? undefined,
    quoteCurrency: prezzi.quoteCurrency,
    fx,
    marginPct: prezzi.marginPct,
    marginFixed: prezzi.marginFixed ?? 0,
    fxMarkupPct: prezzi.fxMarkupPct ?? 2,
    lines,
    vettore,
  };
}

/** Il nolo più economico tra quelli calcolabili: l'operatore può poi cambiarlo con «Riquota». */
export function noloMigliore(offerte: OffertaNolo[], input: Omit<QuoteInput, 'lines' | 'marginPct'>): OffertaNolo | undefined {
  return offerte
    .map((o) => ({ o, costo: costoNolo(o, input) }))
    .filter((x): x is { o: OffertaNolo; costo: number } => x.costo !== null && x.costo > 0)
    .sort((a, b) => a.costo - b.costo)[0]?.o;
}

/** Voci di preventivo dalla quotazione di un agente. Preset v1 per aereo verso Zurigo, altrimenti voci 1:1. */
export function vociDaQuotazione(q: CarrierQuote, zrh: ZrhDefaults, grossKg?: number, cbm?: number): { mode: TransportMode; chargeableKg: number; lines: CostLine[] } {
  const mode = q.mode === 'unknown' ? 'air' : q.mode;
  const chargeableKg = q.chargeableKg ?? chargeableWeight(mode, grossKg ?? q.grossKg ?? 0, cbm ?? q.cbm ?? 0);
  const freight = q.charges.find((x) => x.category === 'freight' && x.basis === 'per_kg');
  if (mode === 'air' && /ZRH|ZUR/i.test(q.destination ?? q.routing ?? '') && freight) {
    const pick = (re: RegExp) => q.charges.find((x) => re.test(x.label));
    return {
      mode,
      chargeableKg,
      lines: buildAirExwZrhLines({ ratePerKg: freight.rate, currency: freight.currency, terminalPerKg: pick(/terminal/i)?.rate, docHandlingFlat: pick(/doc|handl/i)?.rate, truckingFlat: pick(/truck|trasporto/i)?.rate }, chargeableKg, zrh),
    };
  }
  return { mode, chargeableKg, lines: q.charges.map((x, i) => ({ code: `L${i + 1}`, label: x.label, category: x.category, basis: x.basis, rate: x.rate, currency: x.currency, minimum: x.minimum ?? undefined, source: 'llm' as const })) };
}
