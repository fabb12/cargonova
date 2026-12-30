/**
 * Offerta formale al cliente (step 3): voci di vendita senza costi né margini, documenti e contatti
 * necessari, testo della mail e messaggio MIME con il PDF già allegato.
 */
import type { Direzione } from './macro';
import { haNoliSimulati } from './noli';
import { MODE_LABELS, chargeableWeight, round, type CostCategory, type GruppoAereo, type QuoteInput, type QuoteResult, type TransportMode } from './pricing';

export interface Azienda {
  nome: string;
  indirizzo: string;
  localita: string;
  /** ISO 3166-1 alpha-2: serve anche a distinguere import ed export */
  paese: string;
  piva: string;
  telefono: string;
  email: string;
  web: string;
  condizioni: string;
  piede: string;
  validitaGiorni: number;
  transitAereo: string;
  /** Logo (data URL PNG/JPG) dell'intestazione composta dall'app: null = predefinito, '' = nessuno (vedi logo.ts) */
  logo: string | null;
  /** Carta intestata completa (data URL PDF/PNG/JPG, formato A4): se presente fa da sfondo a ogni pagina */
  sfondo: string | null;
  margineAltoMm: number;
  margineBassoMm: number;
}

export const DEFAULT_AZIENDA: Azienda = {
  nome: '',
  indirizzo: '',
  localita: '',
  paese: 'CH',
  piva: '',
  telefono: '',
  email: '',
  web: '',
  condizioni: 'Prezzi IVA esclusa, se applicabile. Offerta soggetta a disponibilità di spazio e a variazioni dei supplementi di compagnia. Dazi e imposte esclusi salvo diversa indicazione.',
  piede: '',
  validitaGiorni: 14,
  transitAereo: '7/10 giorni door to door',
  logo: null,
  sfondo: null,
  margineAltoMm: 45,
  margineBassoMm: 28,
};

export interface VoceOfferta {
  codice: string;
  label: string;
  descrizione: string;
  importo: number;
}

/** Contenuto congelato dell'offerta: quello che il cliente ha ricevuto. Non contiene costi né margini. */
export interface OffertaDati {
  numero: string;
  revisione: number;
  data: string;
  validaFino: string;
  cliente: { azienda: string | null; nome: string | null; email: string | null };
  modalita: string;
  direzione: Direzione | null;
  origine: string;
  destinazione: string;
  incoterm: string | null;
  merce: string | null;
  colli: string | null;
  pesoKg: number | null;
  cbm: number | null;
  tassabileKg: number | null;
  adr: boolean;
  transitTime: string | null;
  voci: VoceOfferta[];
  totale: number;
  valuta: string;
  /** Documenti e contatti necessari per procedere */
  note: string;
  condizioni: string;
  /** Dati di testo dell'intestazione al momento dell'emissione */
  azienda: Pick<Azienda, 'nome' | 'indirizzo' | 'localita' | 'piva' | 'telefono' | 'email' | 'web' | 'piede'>;
  /** Link del comando «Accetta offerta» */
  linkAccettazione: string | null;
  /** Contiene noli simulati: il documento esce marcato «di prova» */
  simulata?: boolean;
}

export const AVVISO_SIMULATA = 'OFFERTA DI PROVA CON NOLI SIMULATI, NON VALIDA';

/* ------------------------------- voci di vendita ------------------------------- */

export const GRUPPI_AEREO: { id: GruppoAereo; codice: string; label: string; descrizione: string }[] = [
  { id: 'nolo', codice: 'A', label: 'Nolo', descrizione: 'Trasporto aereo' },
  { id: 'sbarco', codice: 'B', label: 'Sbarco', descrizione: 'Handling e spese aeroportuali a destino' },
  { id: 'consegna', codice: 'C', label: 'Consegna', descrizione: 'Consegna al luogo di destinazione' },
  { id: 'altro', codice: 'D', label: 'Altri servizi', descrizione: 'Assicurazione e servizi accessori' },
];

const GRUPPO_DA_CATEGORIA: Record<CostCategory, GruppoAereo> = {
  freight: 'nolo', origin: 'nolo', destination: 'sbarco', customs: 'sbarco', transport: 'consegna', insurance: 'altro', other: 'altro',
};
export const gruppoDi = (l: { gruppo?: GruppoAereo; category: CostCategory }): GruppoAereo => l.gruppo ?? GRUPPO_DA_CATEGORIA[l.category];

const VOCI_CATEGORIA: { id: CostCategory; label: string }[] = [
  { id: 'freight', label: 'Trasporto' },
  { id: 'origin', label: 'Spese all’origine' },
  { id: 'destination', label: 'Spese a destino' },
  { id: 'customs', label: 'Operazioni doganali' },
  { id: 'transport', label: 'Ritiro e consegna' },
  { id: 'insurance', label: 'Assicurazione' },
  { id: 'other', label: 'Altri servizi' },
];

/** Raggruppa i costi nelle voci dell'offerta e vi distribuisce il margine. La somma coincide con il prezzo totale. */
export function vociOfferta(r: QuoteResult, mode: TransportMode): VoceOfferta[] {
  const aereo = mode === 'air';
  const gruppi = new Map<string, { costo: number; base: number; origine: boolean; dogana: boolean }>();
  for (const l of r.lines) {
    const k = aereo ? gruppoDi(l) : l.category;
    const g = gruppi.get(k) ?? { costo: 0, base: 0, origine: false, dogana: false };
    g.costo += l.amountQuote;
    if (l.marginable !== false) g.base += l.amountQuote;
    g.origine ||= l.category === 'origin';
    g.dogana ||= l.category === 'customs';
    gruppi.set(k, g);
  }
  const totBase = [...gruppi.values()].reduce((a, g) => a + g.base, 0);
  const totCosto = [...gruppi.values()].reduce((a, g) => a + g.costo, 0);
  const quota = (g: { costo: number; base: number }) => (totBase ? g.base / totBase : totCosto ? g.costo / totCosto : 1 / gruppi.size);
  const defs = aereo
    ? GRUPPI_AEREO
    : VOCI_CATEGORIA.map((c, i) => ({ id: c.id, codice: String(i + 1), label: c.label, descrizione: c.id === 'freight' ? MODE_LABELS[mode] : '' }));
  const out = defs
    .filter((d) => gruppi.has(d.id))
    .map((d) => {
      const g = gruppi.get(d.id)!;
      let descrizione = d.descrizione;
      if (aereo && d.id === 'nolo' && g.origine) descrizione += ', ritiro e spese all’origine';
      if (aereo && d.id === 'sbarco' && g.dogana) descrizione += ', operazioni doganali';
      return { codice: d.codice, label: d.label, descrizione, importo: round(g.costo + r.margin * quota(g)) };
    })
    .filter((v) => v.importo !== 0);
  // Arrotondamenti: la differenza di centesimi va sulla voce più alta
  if (out.length) {
    const diff = round(r.sellTotal - out.reduce((a, v) => a + v.importo, 0));
    const max = out.reduce((a, v) => (v.importo > a.importo ? v : a));
    max.importo = round(max.importo + diff);
  }
  return aereo ? out : out.map((v, i) => ({ ...v, codice: String(i + 1) }));
}

/** Input di preventivo ricavato dalle voci salvate: serve a riquotare le pratiche nate prima che si salvasse l'input. */
export function quoteInputDaVoci(
  voci: { tipo: string; fase: string; codice: string | null; descrizione: string; categoria: string; importo: number; valuta: string; importoPratica: number }[],
  p: { modalita: string | null; pesoKg: number | null; cbm: number | null; valuta: string },
): QuoteInput | null {
  const costi = voci.filter((v) => v.fase === 'preventivo' && v.tipo === 'costo');
  if (!costi.length) return null;
  const fx: Record<string, number> = {};
  for (const v of costi) if (v.valuta !== p.valuta && v.importo) fx[v.valuta] ??= round(v.importoPratica / v.importo, 6);
  const tot = (t: string) => voci.filter((v) => v.fase === 'preventivo' && v.tipo === t).reduce((a, v) => a + v.importoPratica, 0);
  return {
    mode: (p.modalita ?? 'air') as TransportMode,
    grossKg: p.pesoKg ?? 0,
    cbm: p.cbm ?? 0,
    quoteCurrency: p.valuta,
    fx,
    marginPct: 0,
    marginFixed: round(tot('ricavo') - tot('costo')),
    fxMarkupPct: 0,
    lines: costi.map((v, i) => ({ code: v.codice ?? `L${i + 1}`, label: v.descrizione, category: v.categoria as CostCategory, basis: 'flat', rate: v.importo, currency: v.valuta, source: 'manuale' })),
  };
}

/* -------------------------- documenti e contatti necessari -------------------------- */

export function requisitiConferma(p: { modalita?: string | null; direzione?: string | null; adr?: boolean }): { documenti: string[]; contatti: string[] } {
  const documenti = ['Fattura commerciale con valore, resa e voce doganale (HS code)', 'Packing list con numero colli, pesi e misure'];
  if (p.direzione === 'import') documenti.push('Mandato per lo sdoganamento import e codice EORI / UID / partita IVA');
  if (p.direzione === 'export') documenti.push('Mandato per la dogana export e codice EORI / UID / partita IVA');
  documenti.push('Certificato di origine o EUR.1, se previsto');
  if (p.modalita === 'sea_lcl' || p.modalita === 'sea_fcl') documenti.push('Istruzioni per la polizza di carico (shipper, consignee, notify)');
  if (p.adr) documenti.push('Scheda di sicurezza (SDS) e dichiarazione merci pericolose');
  return {
    documenti,
    contatti: ['Ritiro: indirizzo, referente, telefono, email e orari', 'Consegna: indirizzo, referente, telefono, email e orari', 'Referente per dogana e documenti'],
  };
}

export function noteConferma(p: Parameters<typeof requisitiConferma>[0]): string {
  const r = requisitiConferma(p);
  return `Documenti necessari:\n${r.documenti.map((x) => `- ${x}`).join('\n')}\n\nContatti necessari:\n${r.contatti.map((x) => `- ${x}`).join('\n')}`;
}

/* ------------------------------- costruzione ------------------------------- */

interface PraticaPerOfferta {
  clienteAzienda: string | null;
  clienteNome: string | null;
  clienteEmail: string | null;
  modalita: string | null;
  direzione?: string | null;
  incoterm: string | null;
  origine: { city: string | null; country: string | null; unlocode?: string | null } | null;
  destinazione: { city: string | null; country: string | null; unlocode?: string | null } | null;
  merce: { description?: string | null; packages?: { count: number; type: string | null; lengthCm: number | null; widthCm: number | null; heightCm: number | null }[] } | null;
  adr: boolean;
}

/** Estrae l'indirizzo da "Nome Cognome <nome@azienda.it>". */
export function indirizzoEmail(s?: string | null): string {
  return s?.match(/[^\s<>",;]+@[^\s<>",;]+\.[^\s<>",;]+/)?.[0] ?? '';
}

const luogo = (p: PraticaPerOfferta['origine']) => (p?.city ? `${p.city}${p.country ? ` (${p.country})` : ''}` : 'da definire');

export function creaOffertaDati(
  p: PraticaPerOfferta,
  input: QuoteInput,
  r: QuoteResult,
  azienda: Azienda,
  o: { numero: string; revisione: number; data: string; validaFino: string; transitTime?: string | null; note?: string; linkAccettazione: string | null },
): OffertaDati {
  const tassabile = chargeableWeight(input.mode, input.grossKg, input.cbm);
  return {
    numero: o.numero,
    revisione: o.revisione,
    data: o.data,
    validaFino: o.validaFino,
    cliente: { azienda: p.clienteAzienda, nome: p.clienteNome, email: indirizzoEmail(p.clienteEmail) || null },
    modalita: input.mode,
    direzione: (p.direzione as Direzione) ?? null,
    origine: luogo(p.origine),
    destinazione: luogo(p.destinazione),
    incoterm: p.incoterm,
    merce: p.merce?.description ?? null,
    colli:
      p.merce?.packages
        ?.map((k) => `${k.count} ${k.type ?? 'colli'}${k.lengthCm && k.widthCm && k.heightCm ? ` ${k.lengthCm}×${k.widthCm}×${k.heightCm} cm` : ''}`)
        .join(', ') || null,
    pesoKg: input.grossKg || null,
    cbm: input.cbm || null,
    tassabileKg: input.mode === 'sea_fcl' ? null : tassabile || null,
    adr: p.adr,
    transitTime: o.transitTime?.trim() || null,
    voci: vociOfferta(r, input.mode),
    totale: r.sellTotal,
    valuta: r.currency,
    note: o.note ?? noteConferma({ modalita: input.mode, direzione: p.direzione, adr: p.adr }),
    condizioni: azienda.condizioni,
    azienda: { nome: azienda.nome, indirizzo: azienda.indirizzo, localita: azienda.localita, piva: azienda.piva, telefono: azienda.telefono, email: azienda.email, web: azienda.web, piede: azienda.piede },
    linkAccettazione: o.linkAccettazione,
    ...(haNoliSimulati(input.lines) ? { simulata: true } : {}),
  };
}

export const numeroOfferta = (o: { numero: string; revisione: number }) => (o.revisione > 1 ? `${o.numero} rev. ${o.revisione}` : o.numero);
export const nomeFileOfferta = (o: { numero: string; revisione: number }) => `Offerta-${o.numero}${o.revisione > 1 ? `-rev${o.revisione}` : ''}.pdf`;

export function importo(n: number, valuta: string) {
  return `${valuta} ${new Intl.NumberFormat('it-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`;
}

/** "2027-01-14" → "14/01/2027", senza passare dai fusi orari. */
export function dataIt(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** Mail di accompagnamento: testo pronto, l'operatore può modificarlo prima di inviare. */
export function emailOfferta(o: OffertaDati): { to: string; subject: string; body: string } {
  const righe = [
    `Gentile ${o.cliente.nome ?? 'cliente'},`,
    '',
    `in allegato trovate la nostra offerta ${numeroOfferta(o)} per la spedizione ${o.origine} - ${o.destinazione}.`,
    '',
    `Totale: ${importo(o.totale, o.valuta)}`,
    ...(o.transitTime ? [`Transit time: ${o.transitTime}`] : []),
    `Validità: ${dataIt(o.validaFino)}`,
    '',
    ...(o.linkAccettazione ? ['Per confermare usate il comando «Accetta offerta» nel PDF oppure questo link:', o.linkAccettazione, ''] : ['Per confermare basta rispondere a questa mail.', '']),
    'Per procedere ci serviranno i documenti e i contatti indicati nelle note dell’offerta.',
    '',
    'Cordiali saluti',
    o.azienda.nome || 'Ufficio Spedizioni',
  ];
  return { to: o.cliente.email ?? '', subject: `${o.simulata ? '[PROVA] ' : ''}Offerta ${numeroOfferta(o)} - ${o.origine} / ${o.destinazione}`, body: righe.join('\n') };
}

/* ---------------------------------- MIME ---------------------------------- */

function base64(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const b64Utf8 = (s: string) => base64(new TextEncoder().encode(s));
const aCapo = (s: string) => s.replace(/.{1,76}/g, '$&\r\n').trimEnd();
const riga = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

/** Intestazione RFC 2047: spezzata in parole codificate di al massimo 75 caratteri. */
function codificaIntestazione(s: string) {
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  const parti: string[] = [];
  let cur = '';
  for (const ch of s) {
    if (new TextEncoder().encode(cur + ch).length > 45) {
      parti.push(cur);
      cur = '';
    }
    cur += ch;
  }
  parti.push(cur);
  return parti.map((p) => `=?UTF-8?B?${b64Utf8(p)}?=`).join('\r\n ');
}

/** Messaggio completo con PDF allegato. `bozza` lo fa aprire come mail da inviare nei client desktop. */
export function creaMime(m: { to: string; subject: string; body: string; allegato?: { nome: string; base64: string }; bozza?: boolean }): string {
  const b = `cn_${crypto.randomUUID().replace(/-/g, '')}`;
  const testa = [
    ...(m.to ? [`To: ${riga(m.to)}`] : []),
    `Subject: ${codificaIntestazione(riga(m.subject))}`,
    ...(m.bozza ? ['X-Unsent: 1'] : []),
    'MIME-Version: 1.0',
  ];
  const testo = ['Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', aCapo(b64Utf8(m.body))];
  if (!m.allegato) return [...testa, ...testo, ''].join('\r\n');
  const nome = m.allegato.nome.replace(/[^\w.-]/g, '_');
  return [
    ...testa,
    `Content-Type: multipart/mixed; boundary="${b}"`,
    '',
    `--${b}`,
    ...testo,
    `--${b}`,
    `Content-Type: application/pdf; name="${nome}"`,
    `Content-Disposition: attachment; filename="${nome}"`,
    'Content-Transfer-Encoding: base64',
    '',
    aCapo(m.allegato.base64),
    `--${b}--`,
    '',
  ].join('\r\n');
}
