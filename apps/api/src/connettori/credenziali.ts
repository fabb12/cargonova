/**
 * Credenziali di CargoWise e dei vettori, inserite da Impostazioni. Password, chiavi e segreti si scrivono ma non si
 * rileggono dall'app. Salvarle non attiva lo scambio dei dati: serve il connettore (docs/SETUP.md, punto 7).
 */
import { z } from 'zod';
import { cifra, decifra } from '../cifra';
import type { DB } from '../db/client';
import type { Env } from '../env';
import { getSetting, putSetting } from '../impostazioni';

const CONTESTO = 'credenziali';
const testo = (max: number) => z.string().trim().max(max);
const Indirizzo = testo(300).refine((s) => {
  try {
    const u = new URL(s);
    // Le credenziali vanno nei campi dedicati, non nell'indirizzo
    return u.protocol === 'https:' && !u.username && !u.password;
  } catch {
    return false;
  }
}, 'L’indirizzo deve cominciare con https:// e non contenere password');

/** Segreto: assente = resta quello salvato. */
const Segreto = testo(2000).optional();
export const CargoWiseInput = z.object({ url: Indirizzo, utente: testo(120).min(1, 'Manca l’utente'), password: Segreto, enterprise: testo(20), server: testo(20), company: testo(20) });
export const VettoreInput = z.object({ nome: testo(80).min(2, 'Manca il nome del vettore'), url: Indirizzo.or(z.literal('')), chiave: Segreto, segreto: Segreto });

type CargoWise = Omit<z.infer<typeof CargoWiseInput>, 'password'> & { password: string };
type Vettore = { id: string; nome: string; url: string; chiave: string; segreto: string };
interface Credenziali {
  cargowise: CargoWise | null;
  vettori: Vettore[];
}

export class ErroreCredenziali extends Error {
  status = 400;
}

const leggi = (d: DB) => getSetting<Credenziali>(d, 'credenziali', { cargowise: null, vettori: [] });
const segretiWorker = (env: Env) => [env.CREDENZIALI_SECRET, env.GMAIL_CLIENT_SECRET].filter((x): x is string => !!x);

async function proteggi(env: Env, valore: string) {
  const [segreto] = segretiWorker(env);
  return segreto ? `aes:${await cifra(segreto, CONTESTO, valore)}` : `txt:${valore}`;
}

async function svela(env: Env, salvato: string): Promise<string> {
  if (salvato.startsWith('txt:')) return salvato.slice(4);
  for (const s of segretiWorker(env)) {
    try {
      return await decifra(s, CONTESTO, salvato.slice(4));
    } catch {
      /* cifrato con l'altro secret */
    }
  }
  throw new ErroreCredenziali('Il secret del Worker è cambiato: inserisci di nuovo la password');
}

/** Per l'app: dei segreti si dice solo se ci sono. */
export async function statoCredenziali(env: Env, d: DB) {
  const { cargowise: cw, vettori } = await leggi(d);
  const inChiaro = [cw?.password, ...vettori.flatMap((v) => [v.chiave, v.segreto])].some((x) => x?.startsWith('txt:'));
  return {
    cifrate: segretiWorker(env).length > 0 && !inChiaro,
    cargowise: cw && { ...cw, password: !!cw.password },
    vettori: vettori.map((v) => ({ ...v, chiave: !!v.chiave, segreto: !!v.segreto })),
  };
}

export async function salvaCargoWise(env: Env, d: DB, b: z.infer<typeof CargoWiseInput>) {
  const tutte = await leggi(d);
  const prima = tutte.cargowise;
  if (!b.password && !prima?.password) throw new ErroreCredenziali('Manca la password');
  // La password salvata non deve poter finire a un altro server
  if (!b.password && prima && new URL(prima.url).origin !== new URL(b.url).origin) throw new ErroreCredenziali('L’indirizzo è cambiato: inserisci di nuovo la password');
  await putSetting(d, 'credenziali', { ...tutte, cargowise: { ...b, password: b.password ? await proteggi(env, b.password) : prima!.password } });
}

export async function togliCargoWise(d: DB) {
  await putSetting(d, 'credenziali', { ...(await leggi(d)), cargowise: null });
}

export async function salvaVettore(env: Env, d: DB, b: z.infer<typeof VettoreInput>, id?: string) {
  const tutte = await leggi(d);
  const prima = tutte.vettori.find((v) => v.id === id);
  if (id && !prima) throw new ErroreCredenziali('Vettore non trovato');
  if (tutte.vettori.some((v) => v.id !== id && v.nome.toLowerCase() === b.nome.toLowerCase())) throw new ErroreCredenziali(`${b.nome} è già in elenco`);
  if (!b.chiave && !prima?.chiave) throw new ErroreCredenziali('Manca la chiave API');
  if (!b.chiave && prima?.url && b.url && new URL(prima.url).origin !== new URL(b.url).origin) throw new ErroreCredenziali('L’indirizzo è cambiato: inserisci di nuovo la chiave');
  const nuovo: Vettore = {
    id: prima?.id ?? crypto.randomUUID(), nome: b.nome, url: b.url,
    chiave: b.chiave ? await proteggi(env, b.chiave) : prima!.chiave,
    segreto: b.segreto ? await proteggi(env, b.segreto) : (prima?.segreto ?? ''),
  };
  await putSetting(d, 'credenziali', { ...tutte, vettori: prima ? tutte.vettori.map((v) => (v.id === id ? nuovo : v)) : [...tutte.vettori, nuovo] });
}

export async function togliVettore(d: DB, id: string) {
  const tutte = await leggi(d);
  await putSetting(d, 'credenziali', { ...tutte, vettori: tutte.vettori.filter((v) => v.id !== id) });
}

/** Bussa a eAdaptor con le credenziali salvate, senza inviare messaggi né modificare nulla in CargoWise. */
export async function provaCargoWise(env: Env, d: DB): Promise<{ ok: boolean; messaggio: string }> {
  const { cargowise: cw } = await leggi(d);
  if (!cw) throw new ErroreCredenziali('Salva prima le credenziali');
  const accesso = btoa(String.fromCharCode(...new TextEncoder().encode(`${cw.utente}:${await svela(env, cw.password)}`)));
  let r: Response;
  try {
    // Nessun reindirizzamento: la password va solo all'indirizzo scritto dall'amministratore
    r = await fetch(cw.url, { headers: { authorization: `Basic ${accesso}` }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
  } catch (e) {
    console.error('Prova CargoWise', e);
    return { ok: false, messaggio: 'Il server non risponde: controlla l’indirizzo e che CargoWise accetti collegamenti da internet.' };
  }
  await r.body?.cancel();
  if (r.status === 401 || r.status === 403) return { ok: false, messaggio: 'Il server risponde ma rifiuta l’accesso: controlla utente e password.' };
  if (r.status === 404) return { ok: false, messaggio: 'Il server risponde ma a questo indirizzo non c’è nulla: controlla la parte finale, di solito /eAdaptor.' };
  if (r.ok) return { ok: true, messaggio: 'Il server risponde e non rifiuta le credenziali.' };
  return { ok: false, messaggio: `Il server risponde con il codice ${r.status}: l’indirizzo è raggiungibile, ma le credenziali non si possono confermare così.` };
}
