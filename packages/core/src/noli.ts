/**
 * Noli dei vettori (step 2). `RichiestaNolo` e `OffertaNolo` sono il contratto comune a tutte le API:
 * ogni vettore collegato traduce la propria risposta in voci di costo del preventivo.
 * Finché non ci sono API collegate, `simulaNoli` produce tariffe finte ma verosimili.
 */
import { macroOf } from './macro';
import { priceQuote, round, type CostCategory, type CostLine, type Basis, type QuoteInput, type TransportMode } from './pricing';

export interface RichiestaNolo {
  mode: TransportMode;
  grossKg: number;
  cbm: number;
  origine?: string | null;
  destinazione?: string | null;
  /** YYYY-MM-DD: base per la validità */
  oggi: string;
}

export interface OffertaNolo {
  id: string;
  vettore: string;
  servizio: string;
  transitGiorni: [number, number];
  validaFino: string;
  lines: CostLine[];
  simulato: boolean;
}

/** Hash FNV-1a: stesse condizioni, stesso prezzo. Così riaprire il preventivo non cambia i numeri. */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export function piuGiorni(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

type Tariffa = [code: string, label: string, category: CostCategory, basis: Basis, rate: number, currency: string, minimum?: number];

const TARIFFE: Record<TransportMode, { transit: [number, number]; voci: Tariffa[] }> = {
  air: { transit: [4, 6], voci: [['AF', 'Nolo aereo', 'freight', 'per_kg', 3.1, 'USD', 120], ['FSC', 'Fuel e security', 'freight', 'per_kg', 0.75, 'USD'], ['SB', 'Sbarco e handling', 'destination', 'flat', 145, 'EUR'], ['CO', 'Consegna', 'transport', 'per_kg', 0.32, 'EUR', 85]] },
  express: { transit: [2, 3], voci: [['EX', 'Express door to door', 'freight', 'per_kg', 6.4, 'EUR', 60], ['FSC', 'Fuel', 'freight', 'percent_of_freight', 18, 'EUR']] },
  sea_lcl: { transit: [28, 34], voci: [['OF', 'Nolo mare LCL', 'freight', 'per_cbm', 72, 'USD', 150], ['THC', 'THC e banchina origine', 'origin', 'per_cbm', 16, 'EUR', 45], ['BL', 'Emissione B/L', 'origin', 'flat', 55, 'EUR'], ['DTHC', 'Sbarco e THC destino', 'destination', 'per_cbm', 24, 'EUR', 65], ['CO', 'Consegna', 'transport', 'per_kg', 0.14, 'EUR', 110]] },
  sea_fcl: { transit: [26, 32], voci: [['OF', "Nolo mare container 20'", 'freight', 'per_unit', 1850, 'USD'], ['THC', 'THC origine', 'origin', 'per_unit', 210, 'EUR'], ['BL', 'Emissione B/L', 'origin', 'flat', 60, 'EUR'], ['DTHC', 'THC destino', 'destination', 'per_unit', 235, 'EUR'], ['CO', 'Consegna container', 'transport', 'per_unit', 480, 'EUR']] },
  rail: { transit: [16, 22], voci: [['RF', 'Nolo ferroviario', 'freight', 'per_cbm', 165, 'USD', 280], ['THC', 'Terminal origine', 'origin', 'per_cbm', 18, 'EUR', 50], ['CIM', 'Lettera di vettura CIM/SMGS', 'origin', 'flat', 60, 'EUR'], ['DTHC', 'Terminal destino', 'destination', 'per_cbm', 26, 'EUR', 70], ['CO', 'Consegna', 'transport', 'per_kg', 0.14, 'EUR', 110]] },
  road: { transit: [2, 4], voci: [['RD', 'Groupage stradale', 'freight', 'per_kg', 0.21, 'EUR', 160], ['TOLL', 'Pedaggi e gasolio', 'freight', 'percent_of_freight', 11, 'EUR']] },
};

/** Nomi volutamente inventati: un prezzo finto non va attribuito a un vettore reale. */
const PROFILI = [
  { nome: 'Alfa', servizio: 'Economico', prezzo: 0.9, tempo: 1.4 },
  { nome: 'Beta', servizio: 'Standard', prezzo: 1, tempo: 1 },
  { nome: 'Gamma', servizio: 'Veloce', prezzo: 1.22, tempo: 0.7 },
];

export function simulaNoli(r: RichiestaNolo): OffertaNolo[] {
  const t = TARIFFE[r.mode];
  const tipo = { mare: 'Linea', aereo: 'Aerea', terra: 'Trasporti', treno: 'Ferrovia' }[macroOf(r.mode)!];
  return PROFILI.map((v) => {
    const seme = `${v.nome}|${r.mode}|${r.origine ?? ''}|${r.destinazione ?? ''}`.toLowerCase();
    const k = v.prezzo * (0.92 + (hash(seme) % 1700) / 10000);
    return {
      id: `SIM-${r.mode}-${v.nome.toLowerCase()}`,
      vettore: `${tipo} ${v.nome} (simulato)`,
      servizio: v.servizio,
      transitGiorni: t.transit.map((g) => Math.max(1, Math.round(g * v.tempo))) as [number, number],
      validaFino: piuGiorni(r.oggi, 14),
      lines: t.voci.map(([code, label, category, basis, rate, currency, minimum]) => ({
        code, label, category, basis, currency, minimum, source: 'simulato' as const,
        rate: basis === 'percent_of_freight' ? rate : round(rate * k, basis === 'flat' || basis === 'per_unit' ? 0 : 2),
      })),
      simulato: true,
    };
  });
}

/** Costo di un'offerta del vettore nella valuta del preventivo; null se manca un cambio. */
export function costoNolo(o: OffertaNolo, input: Omit<QuoteInput, 'lines' | 'marginPct'>): number | null {
  const r = priceQuote({ ...input, marginPct: 0, marginFixed: 0, minMargin: undefined, lines: o.lines });
  return r.lines.length === o.lines.length ? r.costTotal : null;
}

export const haNoliSimulati = (lines: { source?: string }[]) => lines.some((l) => l.source === 'simulato');

