/**
 * Tracking del trasporto: riconosce volo, AWB e nave (MMSI), dice quando ha senso cercare la posizione
 * e traduce le risposte ADS-B (aerei) e AIS (navi) in `Posizione`. Chi interroga i servizi sta in apps/api.
 */
import { LUOGHI } from './luoghi';
import { macroOf } from './macro';

const COMPAGNIE: Record<string, string> = {
  '001': 'American Airlines', '006': 'Delta', '014': 'Air Canada', '016': 'United', '020': 'Lufthansa Cargo', '023': 'FedEx', '047': 'TAP', '055': 'ITA Airways',
  '057': 'Air France', '065': 'Saudia', '071': 'Ethiopian', '074': 'KLM', '075': 'Iberia', '080': 'LOT', '081': 'Qantas', '098': 'Air India', '105': 'Finnair',
  '112': 'China Cargo Airlines', '125': 'British Airways', '131': 'Japan Airlines', '157': 'Qatar Airways', '160': 'Cathay Pacific', '172': 'Cargolux', '176': 'Emirates',
  '180': 'Korean Air', '205': 'ANA', '217': 'Thai Airways', '235': 'Turkish Airlines', '297': 'China Airlines', '406': 'UPS', '607': 'Etihad', '618': 'Singapore Airlines',
  '695': 'EVA Air', '724': 'Swiss', '781': 'China Eastern', '784': 'China Southern', '988': 'Asiana', '999': 'Air China',
};

export interface Awb {
  /** Formato 123-12345678 */
  numero: string;
  compagnia: string | null;
  /** L'ultima cifra deve essere il resto della divisione per 7 delle sette precedenti */
  valido: boolean;
}

export function parseAwb(raw?: string | null): Awb | null {
  const c = (raw ?? '').replace(/[\s.-]/g, '');
  if (!/^\d{11}$/.test(c)) return null;
  return { numero: `${c.slice(0, 3)}-${c.slice(3)}`, compagnia: COMPAGNIE[c.slice(0, 3)] ?? null, valido: Number(c.slice(3, 10)) % 7 === Number(c[10]) };
}

/** Numero di volo IATA normalizzato, es. "tg 970" → "TG970". */
export function parseVolo(raw?: string | null): string | null {
  const c = (raw ?? '').toUpperCase().replace(/[\s-]/g, '');
  return /^([A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/.test(c) ? c : null;
}

export function trackingAereo(volo?: string | null, awb?: string | null): { label: string; url: string }[] {
  const v = parseVolo(volo);
  const a = parseAwb(awb);
  return [
    ...(v
      ? [
          { label: 'Flightradar24', url: `https://www.flightradar24.com/data/flights/${v.toLowerCase()}` },
          { label: 'FlightAware', url: `https://www.flightaware.com/live/flight/${v}` },
        ]
      : []),
    ...(a ? [{ label: 'Track-Trace (AWB)', url: `https://www.track-trace.com/aircargo#${a.numero}` }] : []),
  ];
}

/* --------------------------------- mezzo da seguire --------------------------------- */

/** Compagnie: codice IATA (numero di volo) → ICAO (nominativo radio trasmesso dall'aereo). */
const ICAO: Record<string, string> = {
  AA: 'AAL', DL: 'DAL', AC: 'ACA', UA: 'UAL', WS: 'WJA', AS: 'ASA', HA: 'HAL', LH: 'DLH', LX: 'SWR', OS: 'AUA', SN: 'BEL', EW: 'EWG', DE: 'CFG', WK: 'EDW', AF: 'AFR', KL: 'KLM',
  MP: 'MPH', BA: 'BAW', VS: 'VIR', EI: 'EIN', IB: 'IBE', UX: 'AEA', TP: 'TAP', AZ: 'ITY', SK: 'SAS', AY: 'FIN', LO: 'LOT', A3: 'AEE', TK: 'THY', SV: 'SVA', EK: 'UAE', EY: 'ETD', QR: 'QTR',
  GF: 'GFA', WY: 'OMA', KU: 'KAC', RJ: 'RJA', ME: 'MEA', LY: 'ELY', '5C': 'ICL', MS: 'MSR', AT: 'RAM', TU: 'TAR', AH: 'DAH', ET: 'ETH', KQ: 'KQA', SA: 'SAA', AI: 'AIC', UL: 'ALK',
  TG: 'THA', VN: 'HVN', MH: 'MAS', SQ: 'SIA', GA: 'GIA', PR: 'PAL', CX: 'CPA', LD: 'AHK', HX: 'CRK', RH: 'HKC', CI: 'CAL', BR: 'EVA', CA: 'CCA', CZ: 'CSN', MU: 'CES', CK: 'CKK', HU: 'CHH',
  MF: 'CXA', '3U': 'CSC', ZH: 'CSZ', O3: 'CSS', YG: 'HYT', Y8: 'YZR', CF: 'CYZ', JL: 'JAL', NH: 'ANA', KE: 'KAL', OZ: 'AAR', QF: 'QFA', NZ: 'ANZ', HY: 'UZB', KC: 'KZR', J2: 'AHY', '7L': 'AZG',
  CV: 'CLX', C8: 'ICV', RU: 'ABW', '5Y': 'GTI', PO: 'PAC', K4: 'CKS', FX: 'FDX', '5X': 'UPS', QY: 'BCS', '3S': 'BOX', D0: 'DHK', '3V': 'TAY', LA: 'LAN', AV: 'AVA', CM: 'CMP', AM: 'AMX',
};

/** Nominativo ADS-B di un volo, es. "TG970" → "THA970". Null se il volo o la compagnia non si riconoscono. */
export function nominativoVolo(volo?: string | null): string | null {
  const v = parseVolo(volo);
  const icao = v && ICAO[v.slice(0, 2)];
  return icao ? `${icao}${v.slice(2).replace(/^0+(?=\d)/, '')}` : null;
}

/** MMSI: 9 cifre, la prima da 2 a 7 per le navi. */
export function parseMmsi(raw?: string | null): string | null {
  const c = (raw ?? '').replace(/\s/g, '');
  return /^[2-7]\d{8}$/.test(c) ? c : null;
}

export interface Mezzo {
  tipo: 'aereo' | 'nave';
  /** Nominativo ICAO o MMSI: le posizioni salvate appartengono a questo mezzo */
  id: string;
  nome: string;
}

export interface PraticaTracking {
  modalita: string | null;
  volo: string | null;
  nave: string | null;
  mmsi: string | null;
  origine: { unlocode: string | null } | null;
  etd: string | null;
  eta: string | null;
  atd: string | null;
  ata: string | null;
}

export function mezzoDi(p: Pick<PraticaTracking, 'modalita' | 'volo' | 'nave' | 'mmsi'>): Mezzo | null {
  const macro = macroOf(p.modalita);
  if (macro === 'aereo') {
    const id = nominativoVolo(p.volo);
    return id ? { tipo: 'aereo', id, nome: parseVolo(p.volo)! } : null;
  }
  if (macro === 'mare') {
    const id = parseMmsi(p.mmsi);
    return id ? { tipo: 'nave', id, nome: p.nave || `MMSI ${id}` } : null;
  }
  return null;
}

export type StatoTracking = 'senza_mezzo' | 'non_partita' | 'in_viaggio' | 'arrivata' | 'scaduta';

const GIORNO = 864e5;
/** Giorni in cui si continua a cercare dopo l'ETA (i ritardi) e, se l'ETA manca, dopo la partenza. */
const ATTESA = { aereo: { eta: 2, partenza: 3 }, nave: { eta: 20, partenza: 75 } };

/** Inizio del viaggio in millisecondi: la data è quella locale dell'origine (a Shanghai il giorno comincia otto ore prima che a Greenwich). */
export function inizioViaggio(p: Pick<PraticaTracking, 'atd' | 'etd' | 'origine'>): number | null {
  const partenza = Date.parse((p.atd ?? p.etd ?? '').slice(0, 10));
  if (Number.isNaN(partenza)) return null;
  const luogo = coordinate(p.origine?.unlocode);
  return partenza - (luogo ? luogo[1] / 15 : 12) * 36e5;
}

/** La posizione si cerca solo durante il viaggio: lo stesso volo parte ogni giorno e la nave prosegue con altri carichi. */
export function statoTracking(p: PraticaTracking, adesso = Date.now()): StatoTracking {
  const mezzo = mezzoDi(p);
  if (!mezzo) return 'senza_mezzo';
  if (p.ata) return 'arrivata';
  const inizio = inizioViaggio(p);
  // Senza date si cerca comunque: meglio il volo di oggi, dichiarato come tale, che niente
  if (inizio === null) return 'in_viaggio';
  if (adesso < inizio) return 'non_partita';
  const eta = Date.parse((p.eta ?? '').slice(0, 10));
  const fine = Math.max(inizio + ATTESA[mezzo.tipo].partenza * GIORNO, Number.isNaN(eta) ? 0 : eta + ATTESA[mezzo.tipo].eta * GIORNO);
  return adesso > fine ? 'scaduta' : 'in_viaggio';
}

/** Volo, AWB e nave letti dall'AI nei documenti già caricati, da proporre all'operatore. */
export function mezzoDaDocumenti(docs: { tipo: string; estratto: Record<string, unknown> | null }[]): { volo?: string; awb?: string; nave?: string } {
  const out: { volo?: string; awb?: string; nave?: string } = {};
  for (const { tipo, estratto } of docs) {
    const testo = typeof estratto?.vesselOrFlight === 'string' ? estratto.vesselOrFlight.trim() : '';
    if (testo) {
      const volo = parseVolo(testo.toUpperCase().match(/\b(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])[\s-]?\d{2,4}\b/)?.[0]);
      if (volo) out.volo ??= volo;
      out.nave ??= testo;
    }
    const awb = tipo === 'awb_draft' && typeof estratto?.number === 'string' ? parseAwb(estratto.number) : null;
    if (awb?.valido) out.awb ??= awb.numero;
  }
  return out;
}

export function trackingNave(nave?: string | null, mmsi?: string | null): { label: string; url: string }[] {
  const m = parseMmsi(mmsi);
  if (m) return [{ label: 'VesselFinder', url: `https://www.vesselfinder.com/?mmsi=${m}` }, { label: 'MarineTraffic', url: `https://www.marinetraffic.com/en/ais/details/ships/mmsi:${m}` }];
  return nave?.trim() ? [{ label: 'Cerca su VesselFinder', url: `https://www.vesselfinder.com/vessels?name=${encodeURIComponent(nave.trim())}` }] : [];
}

/* -------------------------------- posizioni -------------------------------- */

export interface Posizione {
  lat: number;
  lon: number;
  /** Gradi da nord */
  rotta: number | null;
  velocitaKn: number | null;
  /** Solo aerei; 0 = a terra */
  quotaFt: number | null;
  rilevataAt: string;
  fonte: string;
}

const numero = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const valide = (lat: number | null, lon: number | null): boolean => lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

type Aereo = { flight?: string; lat?: number; lon?: number; seen_pos?: number; alt_baro?: number | string; gs?: number; track?: number; lastPosition?: { lat?: number; lon?: number; seen_pos?: number } };

/** Risposta ADS-B in formato readsb/ADSBExchange v2: l'aereo con quel nominativo sentito più di recente. */
export function leggiAdsb(risposta: unknown, nominativo: string, fonte: string, adesso = Date.now()): Posizione | null {
  const r = risposta as { now?: number; ac?: Aereo[] | null } | null;
  // `now` è in millisecondi, ma alcune versioni lo danno in secondi
  const ora = numero(r?.now) ? (r!.now! < 1e12 ? r!.now! * 1000 : r!.now!) : adesso;
  const trovati = (Array.isArray(r?.ac) ? r.ac : []).flatMap((a) => {
    if (a.flight?.trim().toUpperCase() !== nominativo) return [];
    const punto = numero(a.lat) !== null ? a : a.lastPosition;
    const lat = numero(punto?.lat);
    const lon = numero(punto?.lon);
    if (!valide(lat, lon)) return [];
    const p: Posizione = {
      lat: lat!, lon: lon!, rotta: numero(a.track), velocitaKn: numero(a.gs), quotaFt: a.alt_baro === 'ground' ? 0 : numero(a.alt_baro),
      rilevataAt: new Date(ora - (numero(punto?.seen_pos) ?? 0) * 1000).toISOString(), fonte,
    };
    return [p];
  });
  return trovati.sort((a, b) => b.rilevataAt.localeCompare(a.rilevataAt))[0] ?? null;
}

type NaveAis = { geometry?: { coordinates?: unknown[] }; properties?: { mmsi?: number; sog?: number; cog?: number; heading?: number; position_at?: string; source?: string } };

/** Risposta di Open Waters AIS (GeoJSON): ultima posizione nota di ogni nave, con la citazione richiesta dalla fonte. */
export function leggiNavi(risposta: unknown): { mmsi: string; posizione: Posizione }[] {
  const r = risposta as { features?: NaveAis[]; attribution?: Record<string, string> } | null;
  return (Array.isArray(r?.features) ? r.features : []).flatMap(({ geometry, properties: x }) => {
    // GeoJSON scrive prima la longitudine
    const lon = numero(geometry?.coordinates?.[0]);
    const lat = numero(geometry?.coordinates?.[1]);
    const quando = Date.parse(x?.position_at ?? '');
    if (!x?.mmsi || !valide(lat, lon) || Number.isNaN(quando)) return [];
    const fonte = r!.attribution?.[(x.source ?? '').split(':')[0]] ?? 'Open Waters AIS (https://openwaters.io/ais/)';
    return [{ mmsi: String(x.mmsi), posizione: { lat: lat!, lon: lon!, rotta: numero(x.heading) ?? numero(x.cog), velocitaKn: numero(x.sog), quotaFt: null, rilevataAt: new Date(quando).toISOString(), fonte } }];
  });
}

/* -------------------------------- geometria -------------------------------- */

export type Punto = [lat: number, lon: number];

export const coordinate = (unlocode?: string | null): Punto | null => LUOGHI[(unlocode ?? '').replace(/\s/g, '').toUpperCase()] ?? null;

const rad = (g: number) => (g * Math.PI) / 180;
const gradi = (r: number) => (r * 180) / Math.PI;

function angolo([la1, lo1]: Punto, [la2, lo2]: Punto) {
  const h = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const distanzaKm = (a: Punto, b: Punto) => Math.round(angolo(a, b) * 6371);

/** Punto a una frazione (0-1) della rotta più breve tra due luoghi. */
export function lungoRotta(a: Punto, b: Punto, f: number): Punto {
  const d = angolo(a, b);
  if (d < 1e-9) return a;
  const ka = Math.sin((1 - f) * d) / Math.sin(d);
  const kb = Math.sin(f * d) / Math.sin(d);
  const x = ka * Math.cos(rad(a[0])) * Math.cos(rad(a[1])) + kb * Math.cos(rad(b[0])) * Math.cos(rad(b[1]));
  const y = ka * Math.cos(rad(a[0])) * Math.sin(rad(a[1])) + kb * Math.cos(rad(b[0])) * Math.sin(rad(b[1]));
  const z = ka * Math.sin(rad(a[0])) + kb * Math.sin(rad(b[0]));
  return [gradi(Math.atan2(z, Math.hypot(x, y))), gradi(Math.atan2(y, x))];
}

export const arco = (a: Punto, b: Punto, n = 48): Punto[] => Array.from({ length: n + 1 }, (_, i) => lungoRotta(a, b, i / n));

/** Rende continue le longitudini: senza, una rotta sul Pacifico attraverserebbe la mappa da un bordo all'altro. */
export function srotola(punti: Punto[], da?: number): Punto[] {
  let prima = da ?? punti[0]?.[1] ?? 0;
  return punti.map(([lat, lon]) => {
    prima = lon + 360 * Math.round((prima - lon) / 360);
    return [lat, prima];
  });
}

/** Cosa mostra il pannello di tracking: posizioni in ordine di tempo, l'ultima è la più recente. */
export interface DatiTracking {
  mezzo: Mezzo | null;
  stato: StatoTracking;
  posizioni: Posizione[];
  /** Perché l'ultima ricerca non ha dato una posizione */
  avviso: string | null;
  simulato: boolean;
}
