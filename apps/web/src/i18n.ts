/**
 * Lingua dell'interfaccia. Il testo italiano scritto nel codice è la chiave; l'inglese sta in lingue/en.ts e il
 * controllo dei tipi segnala le traduzioni mancanti.
 * `t`: testi scritti qui nell'app. `ts`: testi che arrivano da server, database o @cargonova/core, sempre in italiano.
 */
import { en } from './lingue/en';
import { enServer } from './lingue/en-server';

export type Lingua = 'it' | 'en';
export type SceltaLingua = Lingua | 'auto';

const MEMORIA = 'cn.lingua';

export function sceltaLingua(): SceltaLingua {
  const s = localStorage.getItem(MEMORIA);
  return s === 'it' || s === 'en' ? s : 'auto';
}

/** La prima lingua del dispositivo tra italiano e inglese; per tutte le altre l'inglese. */
export function linguaDispositivo(preferite: readonly string[] = navigator.languages): Lingua {
  return preferite.map((l) => l.slice(0, 2).toLowerCase()).find((l): l is Lingua => l === 'it' || l === 'en') ?? 'en';
}

const scelta = sceltaLingua();
export const lingua: Lingua = scelta === 'auto' ? linguaDispositivo() : scelta;
/** Per date e numeri */
export const LOCALE = lingua === 'it' ? 'it-IT' : 'en-GB';
document.documentElement.lang = lingua;

/** I testi si leggono all'avvio, quindi si riparte dalla stessa pagina. */
export function cambiaLingua(s: SceltaLingua) {
  if (s === 'auto') localStorage.removeItem(MEMORIA);
  else localStorage.setItem(MEMORIA, s);
  window.location.reload();
}

export type Chiave = keyof typeof en;
type Valore = string | number | null | undefined | false;
const riempi = (s: string, valori: Valore[]) => s.replace(/\{(\d)\}/g, (_, i) => String(valori[Number(i)] || (valori[Number(i)] === 0 ? 0 : '')));

export function t(testo: Chiave, ...valori: Valore[]): string {
  return riempi(lingua === 'en' ? en[testo] : testo, valori);
}

const esatti = new Map<string, string>([...Object.entries(en), ...Object.entries(enServer)]);
/** «Offerta {0} pronta» diventa un'espressione regolare; prima i modelli con più testo fisso. */
const modelli = Object.entries(enServer)
  .filter(([k]) => k.includes('{0}'))
  .sort((a, b) => b[0].replace(/\{\d\}/g, '').length - a[0].replace(/\{\d\}/g, '').length)
  .map(([k, v]) => ({ re: new RegExp(`^${k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '([^]*?)')}$`), ordine: [...k.matchAll(/\{(\d)\}/g)].map((m) => Number(m[1])), v }));

function traduci(s: string): string {
  const esatto = esatti.get(s);
  if (esatto !== undefined) return esatto;
  for (const { re, ordine, v } of modelli) {
    const m = re.exec(s);
    if (!m) continue;
    const valori: string[] = [];
    ordine.forEach((n, i) => (valori[n] = traduci(m[i + 1])));
    return riempi(v, valori);
  }
  // Più frasi o più voci unite: si traduce ogni parte
  for (const sep of ['. ', ' · ', ', ', ' o ', ': ']) {
    const parti = s.split(sep);
    if (parti.length < 2) continue;
    const tradotte = parti.map(traduci);
    if (tradotte.some((x, i) => x !== parti[i])) return tradotte.join(sep === ' o ' ? ' or ' : sep);
  }
  return s;
}

export function ts(testo: string): string;
export function ts(testo?: string | null): string | null | undefined;
export function ts(testo?: string | null) {
  return testo && lingua === 'en' ? traduci(testo) : testo;
}
