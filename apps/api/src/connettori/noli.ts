/**
 * API dei vettori per il calcolo dei noli.
 * Per collegare un vettore: scrivere un `FornitoreNoli` che traduce la sua risposta in `OffertaNolo`,
 * leggere le credenziali dai secret del Worker (env.ts) e aggiungerlo a VETTORI. Il resto dell'app non cambia.
 */
import type { OffertaNolo, RichiestaNolo, TransportMode } from '@cargonova/core';
import { simulaNoli } from '@cargonova/core';
import type { Env } from '../env';

export interface FornitoreNoli {
  id: string;
  nome: string;
  modalita: TransportMode[];
  /** Le credenziali ci sono */
  configurato(env: Env): boolean;
  quota(env: Env, r: RichiestaNolo): Promise<OffertaNolo[]>;
}

/** Nessuna API ancora collegata. */
const VETTORI: FornitoreNoli[] = [];

export const vettoriCollegati = (env: Env) => VETTORI.filter((v) => v.configurato(env)).map((v) => ({ id: v.id, nome: v.nome, modalita: v.modalita }));

export async function cercaNoli(env: Env, r: RichiestaNolo, simulatore: boolean): Promise<{ offerte: OffertaNolo[]; simulati: boolean; errori: string[] }> {
  const attivi = VETTORI.filter((v) => v.configurato(env) && v.modalita.includes(r.mode));
  // Tariffe vere e finte non si mescolano mai: il simulatore lavora solo se non c'è nessun vettore collegato
  if (!vettoriCollegati(env).length) return { offerte: simulatore ? simulaNoli(r) : [], simulati: simulatore, errori: [] };
  const esiti = await Promise.allSettled(attivi.map((v) => v.quota(env, r)));
  return {
    offerte: esiti.flatMap((e) => (e.status === 'fulfilled' ? e.value : [])),
    simulati: false,
    errori: esiti.flatMap((e, i) => (e.status === 'rejected' ? [`${attivi[i].nome}: ${(e.reason as Error).message}`] : [])),
  };
}
