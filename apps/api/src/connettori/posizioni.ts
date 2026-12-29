/**
 * Posizione reale di aerei e navi. Aerei: ADS-B di adsb.lol, gratuito. Senza chiave il
 * limite è per indirizzo IP, che sui Worker è condiviso con altri: con la chiave gratuita il limite è solo nostro.
 * Navi: AIS di Open Waters, con chiave (l'uso in azienda richiede un piano). Entrambi ascoltano da terra: in mezzo
 * all'oceano il segnale può mancare, per questo le posizioni si salvano e la mappa mostra l'ultima nota.
 */
import { dataIt, inizioViaggio, leggiAdsb, leggiNavi, mezzoDi, statoTracking, type DatiTracking, type Mezzo, type Posizione } from '@cargonova/core';
import { and, desc, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { DB } from '../db/client';
import { posizioni, pratiche } from '../db/schema';
import { getSetting, putSetting } from '../impostazioni';
import type { Pratica } from '../services';

type Chiavi = { adsb?: string; ais?: string };
export const getChiavi = (d: DB) => getSetting<Chiavi>(d, 'tracking', {});

/** Le chiavi si scrivono e si tolgono (stringa vuota), ma non si rileggono dall'app. */
export async function salvaChiavi(d: DB, nuove: Chiavi) {
  const tutte = { ...(await getChiavi(d)), ...nuove };
  await putSetting(d, 'tracking', Object.fromEntries(Object.entries(tutte).filter(([, v]) => v)));
}

/** Non più di una richiesta al minuto per lo stesso mezzo, anche se lo guardano in molti. */
const PAUSA = 55_000;
const tentativi = new Map<string, { quando: number; avviso: string | null }>();

const MASSIMO_PUNTI = 300;
/** I servizi chiedono un nome riconoscibile e un indirizzo: il progetto, nessun dato dell'azienda o della spedizione. */
const AGENTE = 'cargonova/2.0';

/** Messaggi già scritti per l'operatore; gli altri errori finiscono solo nel registro. */
class ErroreServizio extends Error {}

async function cercaAereo(chiavi: Chiavi, nominativo: string): Promise<Posizione | null> {
  const r = await fetch(`https://api.adsb.lol/v2/callsign/${encodeURIComponent(nominativo)}`, {
    headers: { accept: 'application/json', 'user-agent': AGENTE, ...(chiavi.adsb ? { 'x-api-key': chiavi.adsb } : {}) },
    signal: AbortSignal.timeout(10_000),
  });
  if (r.status === 429) throw new ErroreServizio(chiavi.adsb ? 'Raggiunto il limite giornaliero di adsb.lol: la ricerca riparte domani.' : 'Il limite gratuito condiviso di adsb.lol è esaurito: aggiungi la chiave gratuita in Impostazioni → Collegamenti esterni.');
  if (r.status === 401 || r.status === 403) throw new ErroreServizio('adsb.lol ha rifiutato la richiesta: controlla la chiave in Impostazioni');
  if (!r.ok) throw new ErroreServizio(`adsb.lol non risponde (errore ${r.status})`);
  return leggiAdsb(await r.json(), nominativo, 'adsb.lol');
}

async function cercaNavi(chiave: string, mmsi: string[]): Promise<Map<string, Posizione>> {
  const r = await fetch(`https://ais.openwaters.io/v1/vessels?mmsi=${mmsi.join(',')}`, { headers: { accept: 'application/json', 'user-agent': AGENTE, authorization: `Bearer ${chiave}` }, signal: AbortSignal.timeout(10_000) });
  if (r.status === 401 || r.status === 403) throw new ErroreServizio('Open Waters ha rifiutato la chiave: controllala in Impostazioni');
  if (r.status === 429) throw new ErroreServizio('Raggiunto il limite di richieste di Open Waters: riprova tra poco');
  if (!r.ok) throw new ErroreServizio(`Open Waters non risponde (errore ${r.status})`);
  return new Map(leggiNavi(await r.json()).map((x) => [x.mmsi, x.posizione]));
}

/** Un segnale precedente alla partenza appartiene a un altro viaggio. Senza date vale l'ultima settimana. */
const delViaggio = (p: Pratica, x: Posizione) => Date.parse(x.rilevataAt) >= (inizioViaggio(p) ?? Date.now() - 7 * 864e5);

const salva = (d: DB, praticaId: string, mezzo: Mezzo, p: Posizione) => d.insert(posizioni).values({ praticaId, mezzo: mezzo.id, ...p }).onConflictDoNothing();

/** Quello che si sa già, senza chiamare servizi esterni. */
export async function leggiTracking(d: DB, p: Pratica, avviso: string | null = null): Promise<DatiTracking> {
  const mezzo = mezzoDi(p);
  const righe = mezzo
    ? await d
        .select({ lat: posizioni.lat, lon: posizioni.lon, rotta: posizioni.rotta, velocitaKn: posizioni.velocitaKn, quotaFt: posizioni.quotaFt, rilevataAt: posizioni.rilevataAt, fonte: posizioni.fonte })
        .from(posizioni)
        .where(and(eq(posizioni.praticaId, p.id), eq(posizioni.mezzo, mezzo.id)))
        .orderBy(desc(posizioni.rilevataAt))
        .limit(3000)
        .all()
    : [];
  // Per disegnare un viaggio di un mese bastano meno punti; il più recente resta sempre
  const passo = Math.ceil(righe.length / MASSIMO_PUNTI);
  return { mezzo, stato: statoTracking(p), posizioni: righe.filter((_, i) => i % passo === 0).reverse(), avviso, simulato: false };
}

/** Cerca la posizione di adesso, la salva e restituisce il percorso aggiornato. */
export async function aggiornaTracking(d: DB, p: Pratica): Promise<DatiTracking> {
  const mezzo = mezzoDi(p);
  if (!mezzo || statoTracking(p) !== 'in_viaggio') return leggiTracking(d, p);
  const chiave = `${p.id}:${mezzo.id}`;
  const recente = tentativi.get(chiave);
  if (recente && Date.now() - recente.quando < PAUSA) return leggiTracking(d, p, recente.avviso);
  if (tentativi.size > 500) tentativi.clear();
  const tentativo = { quando: Date.now(), avviso: null as string | null };
  tentativi.set(chiave, tentativo);
  tentativo.avviso = await cerca(d, p, mezzo);
  return leggiTracking(d, p, tentativo.avviso);
}

/** Salva la posizione di adesso oppure spiega perché non c'è. */
async function cerca(d: DB, p: Pratica, mezzo: Mezzo): Promise<string | null> {

  const chiavi = await getChiavi(d);
  if (mezzo.tipo === 'nave' && !chiavi.ais) return 'Per seguire le navi serve la chiave di Open Waters, da inserire in Impostazioni → Collegamenti esterni.';
  try {
    const trovata = mezzo.tipo === 'aereo' ? await cercaAereo(chiavi, mezzo.id) : ((await cercaNavi(chiavi.ais!, [mezzo.id])).get(mezzo.id) ?? null);
    if (trovata && !delViaggio(p, trovata)) return `L’ultimo segnale ricevuto è del ${dataIt(trovata.rilevataAt.slice(0, 10))}, prima di questo viaggio.`;
    if (trovata) {
      await salva(d, p.id, mezzo, trovata);
      return null;
    }
    return mezzo.tipo === 'aereo' ? `Il volo ${mezzo.nome} adesso non risulta in aria o è fuori copertura.` : `Nessun segnale trovato per l’MMSI ${mezzo.id}: controlla che sia quello giusto.`;
  } catch (e) {
    console.error('Tracking', mezzo.id, e);
    return e instanceof ErroreServizio ? e.message : 'Il servizio di tracking non risponde: la ricerca riparte da sola tra poco.';
  }
}

/** Giro periodico: registra il percorso anche quando nessuno guarda la mappa. */
export async function giroTracking(d: DB) {
  const righe = await d
    .select()
    .from(pratiche)
    .where(and(eq(pratiche.stato, 'attiva'), isNull(pratiche.ata), or(isNotNull(pratiche.volo), isNotNull(pratiche.mmsi))))
    // A caso: con tante spedizioni aperte ogni giro ne segue alcune e nessuna resta sempre fuori
    .orderBy(sql`random()`)
    .limit(100)
    .all();
  const attive = righe.flatMap((p) => {
    const mezzo = mezzoDi(p);
    return mezzo && statoTracking(p) === 'in_viaggio' ? [{ p, mezzo }] : [];
  });
  if (!attive.length) return;
  const chiavi = await getChiavi(d);
  const trovate = new Map<string, Posizione>();
  const voli = [...new Set(attive.filter((x) => x.mezzo.tipo === 'aereo').map((x) => x.mezzo.id))].slice(0, 5);
  const navi = [...new Set(attive.filter((x) => x.mezzo.tipo === 'nave').map((x) => x.mezzo.id))].slice(0, 20);
  await Promise.all([
    ...voli.map((v) => cercaAereo(chiavi, v).then((p) => p && trovate.set(v, p)).catch((e) => console.error('Tracking volo', e))),
    ...(chiavi.ais && navi.length ? [cercaNavi(chiavi.ais, navi).then((m) => m.forEach((x, k) => trovate.set(k, x))).catch((e) => console.error('Tracking navi', e))] : []),
  ]);
  const nuove = attive.flatMap(({ p, mezzo }) => {
    const x = trovate.get(mezzo.id);
    return x && delViaggio(p, x) ? [salva(d, p.id, mezzo, x)] : [];
  });
  if (nuove.length) await d.batch(nuove as [(typeof nuove)[0], ...typeof nuove]);
}
