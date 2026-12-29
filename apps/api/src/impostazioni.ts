import { DEFAULT_ZRH } from '@cargonova/core';
import { eq } from 'drizzle-orm';
import type { DB } from './db/client';
import { impostazioni } from './db/schema';

export const DEFAULT_PRICING = {
  quoteCurrency: 'CHF',
  fx: { USD: 0.86, EUR: 0.94 } as Record<string, number>,
  /** Maggiorazione prudenziale sui cambi, in % */
  fxMarkupPct: 2,
  marginPct: 10,
  marginFixed: 0,
  zrh: DEFAULT_ZRH,
};

export async function getSetting<T>(d: DB, key: string, fallback: T): Promise<T> {
  const row = await d.select().from(impostazioni).where(eq(impostazioni.chiave, key)).get();
  return row ? ({ ...fallback, ...(row.valore as object) } as T) : fallback;
}

export async function putSetting(d: DB, chiave: string, valore: unknown) {
  await d.insert(impostazioni).values({ chiave, valore }).onConflictDoUpdate({ target: impostazioni.chiave, set: { valore, updatedAt: new Date().toISOString() } });
}
