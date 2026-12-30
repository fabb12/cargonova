/** Cerca sul sito di un agente servizi, tratte, sedi e contatti. Quello che trova si propone, non sostituisce la scheda. */
import { daCompletare, leggiSito, pagineUtili, sitoAgente, testoPagina } from '@cargonova/core';
import { eq, isNull } from 'drizzle-orm';
import type { DB } from './db/client';
import { agenti, agentiInfo } from './db/schema';
import type { Env } from './env';
import { resolveTask, runTask } from './llm';

const MAX_PAGINE = 6;
const MAX_BYTE = 200_000;

/** Legge al massimo i primi MAX_BYTE di una pagina HTML. */
async function pagina(url: string): Promise<{ url: string; html: string } | null> {
  try {
    const r = await fetch(url, { headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0 (compatible; Cargonova)' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok || !r.body || !/html/i.test(r.headers.get('content-type') ?? '')) return (await r.body?.cancel(), null);
    const lettore = r.body.getReader();
    const pezzi: Uint8Array[] = [];
    let n = 0;
    while (n < MAX_BYTE) {
      const { done, value } = await lettore.read();
      if (done) break;
      pezzi.push(value);
      n += value.length;
    }
    await lettore.cancel();
    const byte = new Uint8Array(await new Blob(pezzi).arrayBuffer());
    const codifica = (r.headers.get('content-type') + new TextDecoder().decode(byte.slice(0, 2000))).match(/charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8';
    let html: string;
    try {
      html = new TextDecoder(codifica).decode(byte);
    } catch {
      html = new TextDecoder().decode(byte);
    }
    return { url: r.url || url, html };
  } catch {
    return null;
  }
}

/** Molti siti rispondono solo con o senza «www», alcuni solo in http. */
async function paginaIniziale(sito: string) {
  const u = new URL(sito);
  const altro = u.hostname.startsWith('www.') ? u.hostname.slice(4) : `www.${u.hostname}`;
  for (const x of [sito, `https://${altro}${u.pathname}`, sito.replace('https:', 'http:'), `http://${altro}${u.pathname}`]) {
    const p = await pagina(x);
    if (p) return p;
  }
  return null;
}

async function cerca(env: Env, d: DB, a: { nome: string; email: string }, sito: string | null): Promise<Pick<typeof agentiInfo.$inferInsert, 'dati' | 'fonti' | 'errore'>> {
  const no = (errore: string, fonti: string[] = []) => ({ dati: null, fonti, errore });
  if (!sito) return no('L’indirizzo email non indica un sito aziendale: scrivi tu il sito');
  const r = await resolveTask(env, d, 'agent_profile');
  if (r.clientSide || r.cfg.provider === 'demo') return no('Per leggere il sito serve un modello AI con chiave');
  const prima = await paginaIniziale(sito);
  if (!prima) return no('Il sito non risponde');
  const altre = (await Promise.all(pagineUtili(prima.html, prima.url, MAX_PAGINE).map(pagina))).filter((x) => x !== null);
  const lette = [prima, ...altre];
  const fonti = [...new Set(lette.map((p) => p.url))];
  const testo = lette.map((p) => `### ${p.url}\n${testoPagina(p.html).slice(0, 6000)}`).join('\n\n');
  if (testo.length < 200 + lette.length * 60) return no('Il sito non contiene testo leggibile', fonti);
  try {
    const x = await runTask(env, d, 'agent_profile', (cfg) => leggiSito(cfg, a, testo));
    if (x.clientSide) return no('Per leggere il sito serve un modello AI con chiave');
    return x.data.pertinente ? { dati: x.data, fonti, errore: null } : no('Il sito non sembra quello di questo agente', fonti);
  } catch (e) {
    console.error('Sito agente', (e as Error).message);
    return no('La lettura del sito non è riuscita: riprova', fonti);
  }
}

export async function aggiornaInfo(env: Env, d: DB, id: string, scritto?: string | null) {
  const a = await d.select().from(agenti).where(eq(agenti.id, id)).get();
  if (!a) return null;
  const sito = sitoAgente(a.email, scritto);
  const trovato = await cerca(env, d, a, sito);
  const prec = await d.select({ sito: agentiInfo.sito, dati: agentiInfo.dati }).from(agentiInfo).where(eq(agentiInfo.agenteId, id)).get();
  // Ciò che l'operatore ha ignorato resta ignorato anche dopo una nuova lettura
  const ignorati = prec?.dati?.ignorati;
  const riga = { sito, ...trovato, dati: trovato.dati && ignorati ? { ...trovato.dati, ignorati } : trovato.dati, aggiornatoAt: new Date().toISOString() };
  const completa = riga.dati ? daCompletare(a, riga.dati) : {};
  if (Object.keys(completa).length) await d.update(agenti).set(completa).where(eq(agenti.id, id));
  // Una ricerca fallita non cancella quello che si era già trovato sullo stesso sito
  const { dati, fonti, ...resto } = riga;
  const set = !dati && prec?.dati && prec.sito === sito ? resto : riga;
  return (await d.insert(agentiInfo).values({ agenteId: id, ...riga }).onConflictDoUpdate({ target: agentiInfo.agenteId, set }).returning())[0];
}

/** Non propone più queste modalità o questi Paesi per l'agente. */
export async function ignoraProposte(d: DB, id: string, voci: string[]) {
  const i = await d.select({ dati: agentiInfo.dati }).from(agentiInfo).where(eq(agentiInfo.agenteId, id)).get();
  if (!i?.dati) return false;
  await d.update(agentiInfo).set({ dati: { ...i.dati, ignorati: [...new Set([...(i.dati.ignorati ?? []), ...voci])] } }).where(eq(agentiInfo.agenteId, id));
  return true;
}

/** Giro automatico: un agente per volta tra quelli mai cercati. */
export async function giroSiti(env: Env, d: DB) {
  const a = await d.select({ id: agenti.id }).from(agenti).leftJoin(agentiInfo, eq(agentiInfo.agenteId, agenti.id)).where(isNull(agentiInfo.agenteId)).orderBy(agenti.createdAt).limit(1).get();
  if (a) await aggiornaInfo(env, d, a.id);
}
