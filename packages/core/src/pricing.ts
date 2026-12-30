/**
 * Motore preventivi (step 2-3).
 * Evoluzione della logica di Cargonova v1 (app/routes.py: process_ai_result, calcola_totale,
 * calcola_costo_trasporto), resa generica: più modalità, più valute, voci tracciate per fonte.
 */

export type TransportMode = 'air' | 'sea_lcl' | 'sea_fcl' | 'road' | 'rail' | 'express';
export type Currency = string; // ISO 4217: 'CHF', 'EUR', 'USD', ...

export const MODE_LABELS: Record<TransportMode, string> = {
  air: 'Aereo',
  sea_lcl: 'Mare LCL',
  sea_fcl: 'Mare FCL',
  road: 'Strada',
  rail: 'Treno',
  express: 'Express',
};

/** Fattori di conversione volume → peso (kg per m³) usati dal settore. */
export const VOLUMETRIC_FACTOR: Record<TransportMode, number> = {
  air: 167, // IATA 1:6000 (v1 usava 167)
  express: 200, // corrieri 1:5000
  road: 333, // groupage stradale 1 m³ = 333 kg
  rail: 500, // groupage ferroviario Cina-Europa 1 m³ = 500 kg
  sea_lcl: 1000, // W/M: 1 m³ = 1 t
  sea_fcl: 0, // a container: peso tassabile non applicabile
};

export function chargeableWeight(mode: TransportMode, grossKg: number, cbm: number): number {
  const vol = cbm * VOLUMETRIC_FACTOR[mode];
  return round(Math.max(grossKg || 0, vol || 0), 2);
}

export type Basis = 'per_kg' | 'per_cbm' | 'per_unit' | 'flat' | 'percent_of_value' | 'percent_of_freight';
export type CostCategory = 'freight' | 'origin' | 'destination' | 'customs' | 'insurance' | 'transport' | 'other';
export const CATEGORY_LABELS: Record<CostCategory, string> = { freight: 'Nolo', origin: 'Origine', destination: 'Destino', customs: 'Dogana', insurance: 'Assicurazione', transport: 'Trasporto', other: 'Altro' };
/** Voci con cui l'offerta aerea viene presentata al cliente: A nolo, B sbarco, C consegna (+ eventuali servizi). */
export type GruppoAereo = 'nolo' | 'sbarco' | 'consegna' | 'altro';
export type CostSource = 'api' | 'listino' | 'manuale' | 'llm' | 'griglia' | 'simulato';

export interface CostLine {
  code: string;
  label: string;
  category: CostCategory;
  basis: Basis;
  /** Importo unitario nella valuta indicata (per percentuali: es. 0.3 = 0,3%). */
  rate: number;
  currency: Currency;
  quantity?: number; // per_unit (es. container, AWB)
  minimum?: number;
  source: CostSource;
  /** Se false la voce è un costo passante non soggetto a margine (es. dazi). */
  marginable?: boolean;
  /** Solo aereo: voce dell'offerta in cui confluisce il costo. Se assente si deduce dalla categoria. */
  gruppo?: GruppoAereo;
}

export interface QuoteInput {
  mode: TransportMode;
  grossKg: number;
  cbm: number;
  goodsValue?: number;
  goodsCurrency?: Currency;
  quoteCurrency: Currency;
  /** Tassi: quante unità di quoteCurrency vale 1 unità della valuta chiave. Es. { USD: 0.86 } con quoteCurrency CHF */
  fx: Record<Currency, number>;
  marginPct: number;
  minMargin?: number;
  /** Importo addizionale fisso, in quoteCurrency, sommato al margine percentuale. */
  marginFixed?: number;
  /** Maggiorazione prudenziale sul cambio, in % (es. 2 → tasso × 1,02). Vale solo per i costi in valuta estera. */
  fxMarkupPct?: number;
  lines: CostLine[];
  /** Vettore scelto tra i noli proposti: ritorna nel booking */
  vettore?: string;
}

export interface PricedLine extends CostLine {
  amount: number; // nella valuta della riga
  amountQuote: number; // convertito
  explain: string;
}

export interface QuoteResult {
  chargeableKg: number;
  lines: PricedLine[];
  byCategory: Record<CostCategory, number>;
  costTotal: number;
  marginableTotal: number;
  margin: number;
  /** Margine totale in % sui costi e sul prezzo di vendita */
  marginOnCostPct: number;
  marginOnSellPct: number;
  sellTotal: number;
  currency: Currency;
  warnings: string[];
}

export function round(n: number, d = 2): number {
  const f = 10 ** d;
  return Math.round((n + Number.EPSILON) * f) / f;
}

export function fxRate(from: Currency, to: Currency, fx: Record<Currency, number>): number {
  if (from === to) return 1;
  // Entrambe le valute sono quotate contro la stessa base: tasso incrociato
  // (un tasso a zero vale come mancante: altrimenti il costo sparirebbe dal totale)
  if (fx[from] && fx[to]) return fx[from] / fx[to];
  if (fx[from]) return fx[from];
  if (fx[to]) return 1 / fx[to];
  throw new Error(`Tasso di cambio mancante ${from}→${to}`);
}

/** Riesprime i tassi (valore di 1 unità in `base`) rispetto a una nuova valuta base. Vuoto se manca il tasso. */
export function rebaseFx(fx: Record<Currency, number>, base: Currency, nuova: Currency): Record<Currency, number> {
  if (base === nuova) return fx;
  const k = fx[nuova];
  if (!k) return {};
  const out: Record<Currency, number> = { [base]: round(1 / k, 6) };
  for (const [c, r] of Object.entries(fx)) if (c !== nuova) out[c] = round(r / k, 6);
  return out;
}

export function priceQuote(input: QuoteInput): QuoteResult {
  const warnings: string[] = [];
  const kg = chargeableWeight(input.mode, input.grossKg, input.cbm);
  const priced: PricedLine[] = [];
  let freightQuote = 0;
  const markup = 1 + (input.fxMarkupPct ?? 0) / 100;

  // Prima i noli (servono per le percentuali sul nolo)
  const ordered = [...input.lines].sort((a, b) => Number(a.basis === 'percent_of_freight') - Number(b.basis === 'percent_of_freight'));

  for (const l of ordered) {
    let rate: number;
    try {
      rate = l.currency === input.quoteCurrency ? 1 : fxRate(l.currency, input.quoteCurrency, input.fx) * markup;
    } catch (e) {
      warnings.push(`${l.label}: ${(e as Error).message}`);
      continue;
    }
    let amount = 0;
    let explain = '';
    switch (l.basis) {
      case 'per_kg':
        amount = l.rate * kg;
        explain = `${l.rate} ${l.currency}/kg × ${kg} kg`;
        break;
      case 'per_cbm':
        amount = l.rate * input.cbm;
        explain = `${l.rate} ${l.currency}/m³ × ${input.cbm} m³`;
        break;
      case 'per_unit':
        amount = l.rate * (l.quantity ?? 1);
        explain = `${l.rate} ${l.currency} × ${l.quantity ?? 1}`;
        break;
      case 'flat':
        amount = l.rate;
        explain = 'forfait';
        break;
      case 'percent_of_value': {
        if (!input.goodsValue) {
          warnings.push(`${l.label}: valore merce mancante`);
          break;
        }
        const valueInLineCcy = input.goodsValue * fxRate(input.goodsCurrency ?? input.quoteCurrency, l.currency, input.fx);
        amount = (valueInLineCcy * l.rate) / 100;
        explain = `${l.rate}% del valore merce`;
        break;
      }
      case 'percent_of_freight':
        amount = ((freightQuote / rate) * l.rate) / 100;
        explain = `${l.rate}% del nolo`;
        break;
    }
    if (l.minimum !== undefined && amount < l.minimum) {
      explain += ` (minimo ${l.minimum} ${l.currency})`;
      amount = l.minimum;
    }
    const amountQuote = amount * rate;
    if (l.category === 'freight') freightQuote += amountQuote;
    priced.push({ ...l, amount: round(amount), amountQuote: round(amountQuote), explain });
  }

  const byCategory = { freight: 0, origin: 0, destination: 0, customs: 0, insurance: 0, transport: 0, other: 0 } as Record<CostCategory, number>;
  let costTotal = 0;
  let marginableTotal = 0;
  for (const p of priced) {
    byCategory[p.category] = round(byCategory[p.category] + p.amountQuote);
    costTotal += p.amountQuote;
    if (p.marginable !== false) marginableTotal += p.amountQuote;
  }
  let margin = (marginableTotal * input.marginPct) / 100;
  if (input.minMargin !== undefined && margin < input.minMargin) margin = input.minMargin;
  margin += input.marginFixed ?? 0;
  const sell = costTotal + margin;

  return {
    chargeableKg: kg,
    lines: priced,
    byCategory,
    costTotal: round(costTotal),
    marginableTotal: round(marginableTotal),
    margin: round(margin),
    marginOnCostPct: costTotal ? round((margin / costTotal) * 100, 1) : 0,
    marginOnSellPct: sell ? round((margin / sell) * 100, 1) : 0,
    sellTotal: round(sell),
    currency: input.quoteCurrency,
    warnings,
  };
}

/* -------------------------------------------------------------------------- */
/* Griglie tariffarie a scaglioni di peso (v1: calcola_costo_trasporto)        */
/* -------------------------------------------------------------------------- */

export interface WeightBand {
  upToKg: number;
  ratePerKg: number;
}

export interface TariffGrid {
  name: string;
  currency: Currency;
  bands: WeightBand[];
  minimum: number;
  /** Moltiplicatore finale (v1: supplemento 1.12, es. carburante) */
  surchargeFactor: number;
}

/** Griglia camion Zurigo → Ticino della v1 (CHF). */
export const GRID_ZRH_TICINO: TariffGrid = {
  name: 'Camion Zurigo → Ticino',
  currency: 'CHF',
  minimum: 32,
  surchargeFactor: 1.12,
  bands: [
    [30, 1.22], [50, 0.8], [75, 0.56], [100, 0.45], [125, 0.42], [150, 0.4], [200, 0.36], [250, 0.35],
    [300, 0.34], [400, 0.28], [500, 0.25], [600, 0.22], [700, 0.22], [800, 0.21], [900, 0.21], [1000, 0.21],
    [1250, 0.18], [1500, 0.16], [1750, 0.15], [2000, 0.14], [3000, 0.12],
  ].map(([upToKg, ratePerKg]) => ({ upToKg, ratePerKg })),
};

export function gridCost(grid: TariffGrid, kg: number): number {
  const band = grid.bands.find((b) => kg <= b.upToKg) ?? grid.bands[grid.bands.length - 1];
  const cost = kg * band.ratePerKg * grid.surchargeFactor;
  return round(Math.max(cost, grid.minimum));
}

/* -------------------------------------------------------------------------- */
/* Preset v1: aereo EXW → Zurigo                                               */
/* -------------------------------------------------------------------------- */

export interface CarrierAirQuote {
  ratePerKg: number;
  currency: Currency;
  terminalPerKg?: number;
  docHandlingFlat?: number;
  truckingFlat?: number;
}

export interface ZrhDefaults {
  transpedDoganaChf: number;
  speseImportZrhChf: number;
  taxZrhChf: number;
  lastMileGrid?: TariffGrid;
}

export const DEFAULT_ZRH: ZrhDefaults = {
  transpedDoganaChf: 50,
  speseImportZrhChf: 20,
  taxZrhChf: 7.4,
  lastMileGrid: GRID_ZRH_TICINO,
};

/**
 * Ricostruisce le voci del preventivo aereo come faceva la v1,
 * partendo dalla quotazione dell'agente estratta dall'email.
 */
export function buildAirExwZrhLines(q: CarrierAirQuote, chargeableKg: number, d: ZrhDefaults = DEFAULT_ZRH): CostLine[] {
  const lines: CostLine[] = [
    { code: 'AF', label: 'Nolo aereo (FC & SC incl.)', category: 'freight', basis: 'per_kg', rate: q.ratePerKg, currency: q.currency, source: 'llm' },
  ];
  if (q.terminalPerKg) lines.push({ code: 'EXW-TERM', label: 'Terminal origine', category: 'origin', basis: 'per_kg', rate: q.terminalPerKg, currency: q.currency, source: 'llm' });
  if (q.docHandlingFlat) lines.push({ code: 'EXW-DOC', label: 'Doc, dogana e handling origine', category: 'origin', basis: 'flat', rate: q.docHandlingFlat, currency: q.currency, source: 'llm' });
  if (q.truckingFlat) lines.push({ code: 'EXW-TRK', label: 'Trasporto ad aeroporto', category: 'origin', basis: 'flat', rate: q.truckingFlat, currency: q.currency, source: 'llm' });
  lines.push(
    { code: 'ZRH-DOG', label: 'Transped dogana', category: 'customs', basis: 'flat', rate: d.transpedDoganaChf, currency: 'CHF', source: 'listino' },
    { code: 'ZRH-IMP', label: 'Spese import ZRH', category: 'destination', basis: 'flat', rate: d.speseImportZrhChf, currency: 'CHF', source: 'listino' },
    { code: 'ZRH-TAX', label: 'Tasse ZRH', category: 'destination', basis: 'flat', rate: d.taxZrhChf, currency: 'CHF', source: 'listino' },
  );
  if (d.lastMileGrid) {
    lines.push({ code: 'LM', label: d.lastMileGrid.name, category: 'transport', basis: 'flat', rate: gridCost(d.lastMileGrid, chargeableKg), currency: d.lastMileGrid.currency, source: 'griglia' });
  }
  return lines;
}
