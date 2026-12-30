/**
 * Provider "demo": estrazione a regole, senza chiamate esterne.
 * Riprende le euristiche della v1 (is_quotation_email, regex EXW) e serve a:
 *  - provare l'intero flusso senza chiavi API;
 *  - avere un fallback se tutti i provider sono irraggiungibili.
 */
import type { CarrierQuote, Draft, RfqExtraction } from '../schemas';
import type { LlmRequest } from './types';

const CITIES: Record<string, { country: string; unlocode: string; name: string }> = {
  milano: { country: 'IT', unlocode: 'ITMIL', name: 'Milano' },
  milan: { country: 'IT', unlocode: 'ITMIL', name: 'Milano' },
  malpensa: { country: 'IT', unlocode: 'ITMXP', name: 'Milano Malpensa' },
  genova: { country: 'IT', unlocode: 'ITGOA', name: 'Genova' },
  'la spezia': { country: 'IT', unlocode: 'ITSPE', name: 'La Spezia' },
  bologna: { country: 'IT', unlocode: 'ITBLQ', name: 'Bologna' },
  torino: { country: 'IT', unlocode: 'ITTRN', name: 'Torino' },
  verona: { country: 'IT', unlocode: 'ITVRN', name: 'Verona' },
  shanghai: { country: 'CN', unlocode: 'CNSHA', name: 'Shanghai' },
  pvg: { country: 'CN', unlocode: 'CNSHA', name: 'Shanghai Pudong' },
  ningbo: { country: 'CN', unlocode: 'CNNGB', name: 'Ningbo' },
  shenzhen: { country: 'CN', unlocode: 'CNSZX', name: 'Shenzhen' },
  dongguan: { country: 'CN', unlocode: 'CNDGG', name: 'Dongguan' },
  'hong kong': { country: 'HK', unlocode: 'HKHKG', name: 'Hong Kong' },
  zurigo: { country: 'CH', unlocode: 'CHZRH', name: 'Zurigo' },
  zurich: { country: 'CH', unlocode: 'CHZRH', name: 'Zurigo' },
  zrh: { country: 'CH', unlocode: 'CHZRH', name: 'Zurigo' },
  lugano: { country: 'CH', unlocode: 'CHLUG', name: 'Lugano' },
  basilea: { country: 'CH', unlocode: 'CHBSL', name: 'Basilea' },
  rotterdam: { country: 'NL', unlocode: 'NLRTM', name: 'Rotterdam' },
  amburgo: { country: 'DE', unlocode: 'DEHAM', name: 'Amburgo' },
  hamburg: { country: 'DE', unlocode: 'DEHAM', name: 'Amburgo' },
  monaco: { country: 'DE', unlocode: 'DEMUC', name: 'Monaco di Baviera' },
  parigi: { country: 'FR', unlocode: 'FRPAR', name: 'Parigi' },
  lione: { country: 'FR', unlocode: 'FRLYS', name: 'Lione' },
  'new york': { country: 'US', unlocode: 'USNYC', name: 'New York' },
  dubai: { country: 'AE', unlocode: 'AEDXB', name: 'Dubai' },
  singapore: { country: 'SG', unlocode: 'SGSIN', name: 'Singapore' },
  mumbai: { country: 'IN', unlocode: 'INBOM', name: 'Mumbai' },
};

const num = (s: string | undefined | null) => (s ? Number(s.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) : null);

function place(raw: string | null) {
  if (!raw) return { city: null, country: null, unlocode: null, postalCode: null, address: null };
  const clean = raw.trim().replace(/[.,;:]+$/, '');
  const key = clean.toLowerCase();
  const hit = Object.entries(CITIES).find(([k]) => key === k || key.startsWith(k + ' ') || key.endsWith(' ' + k) || key.includes(k));
  const cap = clean.match(/\b\d{4,5}\b/)?.[0] ?? null;
  return {
    city: hit ? hit[1].name : clean,
    country: hit?.[1].country ?? null,
    unlocode: hit?.[1].unlocode ?? null,
    postalCode: cap,
    address: null,
  };
}

function detectMode(t: string): RfqExtraction['mode'] {
  const l = t.toLowerCase();
  if (/\b(treno|ferrovi\w*|via rail|by rail|rail ?freight|railway)\b/.test(l)) return 'rail';
  if (/\b(fcl|20'|40'|20 ?ft|40 ?ft|40hc|container completo)\b/.test(l)) return 'sea_fcl';
  if (/\b(mare|marittim|nave|sea|ocean|lcl|groupage mare|porto)\b/.test(l)) return 'sea_lcl';
  if (/\b(aereo|aerea|air ?freight|awb|aeroporto|airport|\baf\b|volo)\b/.test(l)) return 'air';
  if (/\b(express|corriere|dhl|ups|fedex|tnt)\b/.test(l)) return 'express';
  if (/\b(camion|strada|stradale|road|truck|ftl|ltl|bilico|groupage)\b/.test(l)) return 'road';
  return 'unknown';
}

export function demoExtractRfq(text: string): RfqExtraction {
  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? null;
  const sign = text.match(/(?:cordiali saluti|distinti saluti|saluti|regards|best regards)[,\s]*\n+\s*([^\n]+)(?:\n+\s*([^\n]+))?/i);
  const incoterm = text.match(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/)?.[1] ?? null;

  let o: string | null = null;
  let d: string | null = null;
  const route =
    text.match(/\b(?:EXW|FOB|FCA|DAP)\s+([A-Za-zÀ-ú ]+?)\s+TO\s+([A-Za-zÀ-ú ]+?)\s*$/im) ??
    text.match(/\b(?:da|from|ritiro a|ritiro presso)\s+([A-ZÀ-Ú][\wÀ-ú' ]{2,30}?)\s+(?:a|ad|to|per|verso|con destinazione)\s+([A-ZÀ-Ú][\wÀ-ú' ]{2,30}?)(?=[\n,.;(]|\s+(?:entro|il|via|con)\b|$)/m);
  if (route) {
    o = route[1];
    d = route[2];
  }

  const kgMatches = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:kg|kgs|chili|chilogrammi)\b/gi)].map((m) => num(m[1]) ?? 0);
  const totalKgHint = text.match(/(?:peso (?:lordo )?(?:totale|complessivo)|totale|gross weight|g\.?w\.?)[^\d]{0,15}(\d+(?:[.,]\d+)?)\s*kg/i);
  const cbm = num(text.match(/(\d+(?:[.,]\d+)?)\s*(?:cbm|m3|m³|mc|metri cubi)\b/i)?.[1]);
  const pk = text.match(/(\d+)\s*(pallet|bancal[ei]|plt|colli|cartoni|casse|crates|cartons|pcs|pezzi)/i);
  const dims = text.match(/(\d{2,3}(?:[.,]\d)?)\s*[x×*]\s*(\d{2,3}(?:[.,]\d)?)\s*[x×*]\s*(\d{2,3}(?:[.,]\d)?)/);
  const count = pk ? Number(pk[1]) : 1;
  const totalGrossKg = totalKgHint ? num(totalKgHint[1]) : kgMatches.length ? Math.max(...kgMatches) : null;

  const adrHit = /\b(ADR|IMO|IMDG|UN ?\d{4}|merce pericolosa|dangerous goods|classe \d)/i.test(text);
  const un = text.match(/\bUN ?(\d{4})\b/i)?.[1] ?? null;
  const adrClass = text.match(/classe\s*(\d(?:\.\d)?)/i)?.[1] ?? null;
  const value = text.match(/(?:valore|value)[^\d\n]{0,25}(\d[\d.,]*)\s*(EUR|USD|CHF|€|\$)?/i);
  const date = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})\b/);
  const hs = text.match(/\b(?:HS|voce doganale|taric)[^\d]{0,10}(\d{4,10})/i)?.[1] ?? null;

  const mode = detectMode(text);
  const services: string[] = [];
  if (/assicura|insurance/i.test(text)) services.push('assicurazione');
  if (/sdoganament|dogana|customs/i.test(text)) services.push('sdoganamento');
  if (/ritiro|pick ?up/i.test(text)) services.push('ritiro');
  if (/consegna|delivery/i.test(text)) services.push('consegna');

  const result: RfqExtraction = {
    customer: { name: sign?.[1]?.trim() ?? null, company: sign?.[2]?.trim() ?? null, email, phone: text.match(/\+?\d[\d ]{8,14}\d/)?.[0] ?? null },
    mode,
    incoterm,
    origin: place(o),
    destination: place(d),
    cargo: {
      description: text.match(/(?:merce|goods|commodity|articolo)[:\s]+([^\n.,;]{3,80})/i)?.[1]?.trim() ?? null,
      packages: [
        {
          count,
          type: pk?.[2]?.toLowerCase() ?? null,
          lengthCm: dims ? num(dims[1]) : null,
          widthCm: dims ? num(dims[2]) : null,
          heightCm: dims ? num(dims[3]) : null,
          weightKg: totalGrossKg && count ? Math.round((totalGrossKg / count) * 100) / 100 : null,
        },
      ],
      totalGrossKg,
      totalCbm: cbm ?? (dims ? Math.round(((num(dims[1])! * num(dims[2])! * num(dims[3])!) / 1e6) * count * 1000) / 1000 : null),
      hsCode: hs,
      goodsValue: value ? num(value[1]) : null,
      goodsCurrency: value?.[2] ? value[2].replace('€', 'EUR').replace('$', 'USD') : null,
      adr: { dangerous: adrHit, unNumber: un, class: adrClass, packingGroup: null },
      stackable: /non sovrapponibil|not stackable/i.test(text) ? false : /sovrapponibil|stackable/i.test(text) ? true : null,
    },
    readyDate: date ? `${date[3]}-${date[2].padStart(2, '0')}-${date[1].padStart(2, '0')}` : null,
    servicesRequested: services,
    missingFields: [],
    language: /\b(the|please|regards|shipment)\b/i.test(text) ? 'en' : 'it',
    summary: '',
  };
  result.missingFields = rfqMissingFields(result);
  result.summary = `Richiesta ${({ air: 'aerea', sea_lcl: 'mare LCL', sea_fcl: 'mare FCL', road: 'stradale', rail: 'ferroviaria', express: 'express', unknown: 'di trasporto' } as const)[mode]} da ${result.origin.city ?? '?'} a ${result.destination.city ?? '?'}, ${totalGrossKg ?? '?'} kg.`;
  return result;
}

/** Campi indispensabili per quotare (usati anche per validare l'output degli LLM). */
export function rfqMissingFields(r: RfqExtraction): string[] {
  const m: string[] = [];
  if (r.mode === 'unknown') m.push('Modalità di trasporto');
  if (!r.origin.city) m.push('Luogo di ritiro / origine');
  if (!r.destination.city) m.push('Destinazione');
  if (!r.cargo.totalGrossKg) m.push('Peso lordo totale');
  if (!r.cargo.totalCbm && !r.cargo.packages.some((p) => p.lengthCm && p.widthCm && p.heightCm)) m.push('Dimensioni o volume');
  if (!r.incoterm) m.push('Incoterm');
  if (r.cargo.adr.dangerous && !r.cargo.adr.unNumber) m.push('Numero UN e scheda di sicurezza (merce ADR)');
  if (!r.readyDate) m.push('Data merce pronta');
  return m;
}

export function demoExtractCarrierQuote(text: string): CarrierQuote {
  const cur = text.match(/\b(USD|EUR|CHF|GBP)\b/)?.[1] ?? 'USD';
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const rateLine = lines.find((l) => /^\d+\.\d{2}$/.test(l));
  const charges: CarrierQuote['charges'] = [];
  if (rateLine) charges.push({ label: 'Nolo aereo (FC & SC incl.)', category: 'freight', basis: 'per_kg', rate: Number(rateLine), currency: cur, minimum: null, note: null });
  const term = text.match(/TERMINAL\s*\n?\s*(USD|EUR|CHF)\s*([\d.]+)\s*\/\s*KG/i);
  if (term) charges.push({ label: 'Terminal origine', category: 'origin', basis: 'per_kg', rate: Number(term[2]), currency: term[1], minimum: null, note: null });
  const doc = text.match(/DOC[^\n]*\n?\s*(USD|EUR|CHF)\s*([\d.]+)\s*\/\s*AWB/i);
  if (doc) charges.push({ label: 'Doc, dogana e handling', category: 'origin', basis: 'flat', rate: Number(doc[2]), currency: doc[1], minimum: null, note: 'per AWB' });
  const trk = text.match(/TRUCKING[^\n]*\n?\s*(USD|EUR|CHF)\s*([\d.]+)/i);
  if (trk) charges.push({ label: 'Trasporto ad aeroporto', category: 'origin', basis: 'flat', rate: Number(trk[2]), currency: trk[1], minimum: null, note: null });
  // Righe generiche "Voce VALUTA importo/unità" (es. "THC EUR 12/CBM", "O/F USD 45/CBM")
  if (!charges.length) {
    for (const l of lines) {
      const m = l.match(/^(.{2,40}?)[\s:]+(USD|EUR|CHF|GBP)\s*([\d]+(?:[.,]\d+)?)\s*(?:\/\s*([A-Z]+))?/i);
      if (!m) continue;
      const label = m[1].trim();
      const unit = (m[4] ?? '').toUpperCase();
      const basis = unit === 'KG' ? 'per_kg' : unit === 'CBM' || unit === 'WM' || unit === 'M3' ? 'per_cbm' : unit ? 'per_unit' : 'flat';
      const category = /^(o\/?f|a\/?f|freight|nolo|ocean|air ?freight|baf|caf|fsc|fuel)/i.test(label) ? 'freight' : /(dest|delivery|import|arrival)/i.test(label) ? 'destination' : /(customs|dogana)/i.test(label) ? 'customs' : 'origin';
      charges.push({ label, category, basis, rate: Number(m[3].replace(',', '.')), currency: m[2].toUpperCase(), minimum: null, note: unit ? `per ${unit}` : null });
    }
  }
  const route = text.match(/\b(?:EXW|FOB|FCA)\s+(\w+)\s+TO\s+(\w+)/i);
  return {
    agent: null,
    mode: detectMode(text) === 'unknown' ? 'air' : detectMode(text),
    origin: route?.[1] ?? null,
    destination: route?.[2] ?? null,
    routing: text.match(/\b([A-Z]{3}(?:\s*[–-]\s*[A-Z]{3})+)\b/)?.[1]?.replace(/\s*[–-]\s*/g, '-') ?? null,
    carrier: lines.find((l) => /^[A-Z0-9]{2}$/.test(l)) ?? null,
    schedule: text.match(/\b(DAILY|WEEKLY|\d+\/WEEK)\b/i)?.[1] ?? null,
    transitTime: text.match(/(\d+\s*-\s*\d+\s*DAYS)/i)?.[1] ?? null,
    grossKg: num(text.match(/(\d+(?:\.\d+)?)\s*KG\b/i)?.[1]),
    cbm: num(text.match(/(\d+(?:\.\d+)?)\s*CBM/i)?.[1]),
    chargeableKg: num(text.match(/CW:?\s*(\d+(?:\.\d+)?)/i)?.[1]),
    validity: null,
    charges,
    notes: text.match(/other charge[^\n]*/i)?.[0] ?? null,
  };
}

function demoDraft(text: string): Draft {
  return {
    subject: 'Bozza generata in modalità demo',
    body: `Modalità demo: configura un provider LLM per ottenere una bozza scritta.\n\nContesto ricevuto:\n${text.slice(0, 1200)}`,
  };
}

export function demoComplete(req: LlmRequest) {
  const text = req.user.filter((p) => p.type === 'text').map((p) => (p as { text: string }).text).join('\n');
  let json: unknown;
  switch (req.schemaName) {
    case 'rfq':
      json = demoExtractRfq(text);
      break;
    case 'carrier_quote':
      json = demoExtractCarrierQuote(text);
      break;
    case 'cross_check':
      json = { consistent: true, discrepancies: [], summary: 'Controllo non eseguito in modalità demo.' };
      break;
    case 'draft':
      json = demoDraft(text);
      break;
    default:
      json = undefined;
  }
  return { text: json ? JSON.stringify(json) : 'Risposta demo', json, usage: {} };
}
