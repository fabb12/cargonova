/**
 * Cambi aggiornati. Con XE_ACCOUNT_ID e XE_API_KEY si usa XE Currency Data; altrimenti i cambi di
 * riferimento BCE (Frankfurter, gratuito e senza chiave). Se la rete non risponde restano gli ultimi
 * cambi letti e, in mancanza, quelli scritti a mano in Impostazioni.
 */
import { rebaseFx, round } from '@cargonova/core';
import { eq } from 'drizzle-orm';
import type { DB } from './db/client';
import { impostazioni } from './db/schema';
import type { Env } from './env';

const VALUTE = ['EUR', 'USD', 'CHF', 'GBP', 'CNY'];
const VALIDITA_MS = 3600e3;

export interface Cambi {
  base: string;
  /** Valore in `base` di 1 unità della valuta chiave */
  rates: Record<string, number>;
  fonte: 'XE' | 'BCE' | 'manuale';
  /** Data dei cambi secondo la fonte */
  data: string | null;
  lettiAt: string | null;
}

/** Le fonti danno "quante unità estere per 1 base": qui serve l'inverso. */
const inverti = (r: [string, number][]) => Object.fromEntries(r.filter(([, x]) => x > 0).map(([c, x]) => [c, round(1 / x, 6)]));

async function leggi(env: Env, base: string, f: typeof fetch): Promise<Pick<Cambi, 'rates' | 'fonte' | 'data'>> {
  const altre = VALUTE.filter((v) => v !== base).join(',');
  const signal = AbortSignal.timeout(5000);
  if (env.XE_ACCOUNT_ID && env.XE_API_KEY) {
    const res = await f(`https://xecdapi.xe.com/v1/convert_from.json/?from=${base}&to=${altre}&amount=1`, { headers: { authorization: `Basic ${btoa(`${env.XE_ACCOUNT_ID}:${env.XE_API_KEY}`)}` }, signal });
    if (!res.ok) throw new Error(`XE: ${res.status}`);
    const j = (await res.json()) as { timestamp: string; to: { quotecurrency: string; mid: number }[] };
    return { fonte: 'XE', data: j.timestamp, rates: inverti(j.to.map((t) => [t.quotecurrency, t.mid])) };
  }
  const res = await f(`https://api.frankfurter.dev/v1/latest?base=${base}&symbols=${altre}`, { signal });
  if (!res.ok) throw new Error(`Cambi BCE: ${res.status}`);
  const j = (await res.json()) as { date: string; rates: Record<string, number> };
  return { fonte: 'BCE', data: j.date, rates: inverti(Object.entries(j.rates)) };
}

export async function cambi(env: Env, d: DB, base: string, manuali: { quoteCurrency: string; fx: Record<string, number> }, forza = false): Promise<Cambi> {
  const amano = rebaseFx(manuali.fx, manuali.quoteCurrency, base);
  const chiave = `fx_cache:${base}`;
  const cache = (await d.select().from(impostazioni).where(eq(impostazioni.chiave, chiave)).get())?.valore as Cambi | undefined;
  if (cache && !forza && Date.now() - Date.parse(cache.lettiAt!) < VALIDITA_MS) return { ...cache, rates: { ...amano, ...cache.rates } };
  try {
    const nuovi: Cambi = { base, ...(await leggi(env, base, fetch)), lettiAt: new Date().toISOString() };
    if (!Object.keys(nuovi.rates).length) throw new Error('Nessun cambio ricevuto');
    await d.insert(impostazioni).values({ chiave, valore: nuovi }).onConflictDoUpdate({ target: impostazioni.chiave, set: { valore: nuovi } });
    return { ...nuovi, rates: { ...amano, ...nuovi.rates } };
  } catch (e) {
    console.error('Cambi non aggiornati', (e as Error).message);
    if (cache) return { ...cache, rates: { ...amano, ...cache.rates } };
    return { base, rates: amano, fonte: 'manuale', data: null, lettiAt: null };
  }
}
