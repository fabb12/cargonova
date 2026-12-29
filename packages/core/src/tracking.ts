/** Tracking aereo: numero di volo (Flightradar24, FlightAware) e lettera di vettura AWB. */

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
