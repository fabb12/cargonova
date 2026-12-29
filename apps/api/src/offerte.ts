/** Offerte: emissione con numero e revisione, accettazione dal link nel PDF o da parte dell'operatore. */
import { AVVISO_SIMULATA, DEFAULT_AZIENDA, creaOffertaDati, dataIt, importo, numeroOfferta, priceQuote, quoteInputDaVoci, type Azienda, type OffertaDati } from '@cargonova/core';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import type { DB } from './db/client';
import { documenti, impostazioni, offerte, pratiche } from './db/schema';
import { avanza, loadPratica } from './services';

export type Offerta = typeof offerte.$inferSelect;

export async function getAzienda(d: DB): Promise<Azienda> {
  const row = await d.select().from(impostazioni).where(eq(impostazioni.chiave, 'azienda')).get();
  return { ...DEFAULT_AZIENDA, ...((row?.valore as Partial<Azienda>) ?? {}) };
}

/** Data di calendario in Italia/Svizzera, formato YYYY-MM-DD */
export const oggi = (piuGiorni = 0) => new Date(Date.now() + piuGiorni * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
export const scaduta = (o: { validaFino: string }) => o.validaFino < oggi();

function nuovoToken() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');
}

/** Contatore annuale atomico: il numero non torna libero se la pratica viene eliminata. */
async function nuovoNumero(d: DB) {
  const anno = oggi().slice(0, 4);
  const [r] = await d
    .insert(impostazioni)
    .values({ chiave: `contatore_offerte_${anno}`, valore: 1 })
    .onConflictDoUpdate({ target: impostazioni.chiave, set: { valore: sql`cast(${impostazioni.valore} as integer) + 1` } })
    .returning({ n: impostazioni.valore });
  return `OFF-${anno}-${String(r!.n).padStart(4, '0')}`;
}

type Errore = { ok: false; status: 400 | 404 | 409 | 410; error: string };

export async function emettiOfferta(d: DB, praticaId: string, o: { validaFino?: string; transitTime?: string | null; note?: string }, origin: string, da: string): Promise<{ ok: true; offerta: Offerta } | Errore> {
  const full = await loadPratica(d, praticaId);
  if (!full) return { ok: false, status: 404, error: 'Pratica non trovata' };
  const p = full.pratica;
  const input = p.preventivo ?? quoteInputDaVoci(full.voci, p);
  if (!input) return { ok: false, status: 400, error: 'Calcola prima il preventivo' };
  const r = priceQuote(input);
  if (r.lines.length !== input.lines.length) return { ok: false, status: 400, error: r.warnings[0] ?? 'Preventivo incompleto' };
  if (r.sellTotal <= 0) return { ok: false, status: 400, error: 'Il totale dell’offerta è zero: controlla il preventivo' };
  const azienda = await getAzienda(d);

  const prec = await d.select({ numero: offerte.numero, revisione: offerte.revisione }).from(offerte).where(eq(offerte.praticaId, praticaId)).orderBy(desc(offerte.revisione)).get();
  const validaFino = o.validaFino ?? oggi(azienda.validitaGiorni);
  if (validaFino < oggi()) return { ok: false, status: 400, error: 'La data di validità è già passata' };
  const numero = prec?.numero ?? (await nuovoNumero(d));
  const revisione = (prec?.revisione ?? 0) + 1;
  const token = nuovoToken();
  const dati = creaOffertaDati(p, input, r, azienda, { numero, revisione, data: oggi(), validaFino, transitTime: o.transitTime, note: o.note, linkAccettazione: `${origin}/api/public/offerta/${token}` });
  const id = crypto.randomUUID();
  await d.batch([
    // Con una nuova revisione il link della precedente smette di valere
    d.update(offerte).set({ stato: 'superata' }).where(and(eq(offerte.praticaId, praticaId), eq(offerte.stato, 'generata'))),
    d.insert(offerte).values({ id, praticaId, numero, revisione, token, dati, preventivo: input, costo: r.costTotal, margine: r.margin, totale: r.sellTotal, valuta: r.currency, validaFino, creataDa: da }),
    d.insert(documenti).values({ praticaId, tipo: 'offerta', nomeFile: `Offerta ${numeroOfferta(dati)}.pdf`, mime: 'application/pdf', estratto: { offertaId: id, numero: numeroOfferta(dati), totale: importo(r.sellTotal, r.currency), validaFino } }),
  ]);
  return { ok: true, offerta: (await d.select().from(offerte).where(eq(offerte.id, id)).get())! };
}

export interface Conferma {
  da: string;
  via: 'link' | 'operatore';
  ritiro?: string;
  consegna?: string;
  referente?: string;
  note?: string;
}

export async function accettaOfferta(d: DB, o: Offerta, c: Conferma): Promise<{ ok: true } | Errore> {
  if (o.stato === 'accettata') return { ok: false, status: 409, error: 'Offerta già accettata' };
  if (o.stato === 'superata') return { ok: false, status: 410, error: 'Questa offerta è stata sostituita da una revisione più recente' };
  if (c.via === 'link' && scaduta(o)) return { ok: false, status: 410, error: `L'offerta è scaduta il ${dataIt(o.validaFino)}` };
  const quando = new Date().toISOString();
  // L'aggiornamento condizionato evita doppie conferme (doppio clic, due persone insieme)
  const [presa] = await d
    .update(offerte)
    .set({ stato: 'accettata', accettataAt: quando, accettataDa: c.da, accettataVia: c.via, notificaVista: c.via === 'operatore' })
    .where(and(eq(offerte.id, o.id), eq(offerte.stato, 'generata')))
    .returning({ id: offerte.id });
  if (!presa) return { ok: false, status: 409, error: 'Offerta già accettata o sostituita' };

  const ricevuti = [c.ritiro && `Ritiro: ${c.ritiro}`, c.consegna && `Consegna: ${c.consegna}`, c.referente && `Referente documenti: ${c.referente}`, c.note && `Messaggio del cliente: ${c.note}`].filter(Boolean).join('\n');
  const nota = [`Offerta ${numeroOfferta(o)} accettata il ${dataIt(oggi())} da ${c.da}${c.via === 'link' ? ' (dal PDF)' : ' (registrata dall’operatore)'}.`, ricevuti, o.dati.note].filter(Boolean).join('\n\n');
  await d.batch([
    d.insert(documenti).values({ praticaId: o.praticaId, tipo: 'accettazione', nomeFile: `Accettazione ${numeroOfferta(o)}`, mime: 'text/plain', estratto: { offertaId: o.id, offerta: numeroOfferta(o), accettataDa: c.da, accettataAt: quando, via: c.via, ritiro: c.ritiro, consegna: c.consegna, referente: c.referente, note: c.note } }),
    d.update(pratiche).set({ note: sql`coalesce(${pratiche.note} || char(10) || char(10), '') || ${nota}` }).where(eq(pratiche.id, o.praticaId)),
    d.update(pratiche).set({ stato: 'attiva' }).where(and(eq(pratiche.id, o.praticaId), ne(pratiche.stato, 'chiusa'))),
  ]);
  // La quotazione è conclusa. La conferma d'ordine (step 4) arriva poi da CargoWise
  await avanza(d, o.praticaId);
  return { ok: true };
}

/* --------------------------- pagina pubblica di conferma --------------------------- */

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export const PAGINA_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

function pagina(titolo: string, corpo: string) {
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titolo)}</title><style>
*{box-sizing:border-box}body{margin:0;background:#f3f7fb;color:#0b2545;font:16px/1.5 system-ui,sans-serif;padding:24px 16px}main{max-width:640px;margin:auto;background:#fff;border:1px solid #dbe5ee;border-radius:14px;padding:28px}
h1{font-size:24px;line-height:1.25;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px}p{margin:0 0 12px}.m{color:#566a80;font-size:14px}table{width:100%;border-collapse:collapse;margin:16px 0}td{padding:8px 0;border-bottom:1px solid #dbe5ee;vertical-align:top}td:last-child{text-align:right;font-variant-numeric:tabular-nums}
.t td{font-weight:700;font-size:18px;border:0}label{display:block;font-weight:600;font-size:14px;margin:14px 0 4px}input,textarea{width:100%;font:inherit;padding:10px 12px;border:1px solid #b9c8d6;border-radius:8px}textarea{min-height:64px}button{margin-top:20px;width:100%;border:0;border-radius:10px;background:#0b6aa6;color:#fff;font:700 17px system-ui,sans-serif;padding:14px;cursor:pointer}
.n{white-space:pre-wrap;background:#f3f7fb;border-radius:10px;padding:14px;font-size:14px}.e{background:#fff4ec;color:#9a3412;border-radius:10px;padding:12px 14px}</style></head><body><main>${corpo}</main></body></html>`;
}

export function paginaMessaggio(titolo: string, testo: string) {
  return pagina(titolo, `<h1>${esc(titolo)}</h1><p>${esc(testo)}</p>`);
}

export function paginaOfferta(o: Offerta, errore?: string) {
  const d: OffertaDati = o.dati;
  const chi = d.azienda.nome || 'l’ufficio spedizioni';
  const testa = `${d.simulata ? `<p class="e">${AVVISO_SIMULATA}</p>` : ''}<p class="m">${esc(d.azienda.nome)}</p><h1>Offerta ${esc(numeroOfferta(d))}</h1><p class="m">${esc(d.origine)} - ${esc(d.destinazione)}${d.transitTime ? ` · transit time ${esc(d.transitTime)}` : ''} · valida fino al ${esc(dataIt(d.validaFino))}</p>`;
  if (o.stato === 'accettata') return pagina('Offerta accettata', `${testa}<h2>Offerta accettata</h2><p>Grazie, la conferma è stata registrata. Per qualsiasi necessità contattate ${esc(chi)}.</p><h2>Documenti e contatti necessari</h2><div class="n">${esc(d.note)}</div>`);
  if (o.stato === 'superata') return pagina('Offerta sostituita', `${testa}<p class="e">Questa offerta è stata sostituita da una revisione più recente. Contattate ${esc(chi)}.</p>`);
  if (scaduta(o)) return pagina('Offerta scaduta', `${testa}<p class="e">L'offerta è scaduta. Contattate ${esc(chi)} per un aggiornamento.</p>`);
  return pagina(
    `Offerta ${numeroOfferta(d)}`,
    `${testa}${errore ? `<p class="e">${esc(errore)}</p>` : ''}
<table>${d.voci.map((v) => `<tr><td>${esc(v.label)}</td><td>${esc(importo(v.importo, d.valuta))}</td></tr>`).join('')}<tr class="t"><td>Totale</td><td>${esc(importo(d.totale, d.valuta))}</td></tr></table>
<h2>Documenti e contatti necessari</h2><div class="n">${esc(d.note)}</div>
<form method="post"><h2>Conferma</h2><p class="m">I contatti si possono indicare qui o inviare in seguito.</p>
<label for="da">Nome e cognome di chi conferma</label><input id="da" name="da" required minlength="2" maxlength="120" autocomplete="name">
<label for="ritiro">Contatto e indirizzo per il ritiro</label><textarea id="ritiro" name="ritiro" maxlength="1000"></textarea>
<label for="consegna">Contatto e indirizzo per la consegna</label><textarea id="consegna" name="consegna" maxlength="1000"></textarea>
<label for="referente">Referente per dogana e documenti</label><input id="referente" name="referente" maxlength="300">
<label for="note">Messaggio (facoltativo)</label><textarea id="note" name="note" maxlength="1000"></textarea>
<button>Accetta offerta</button></form>`,
  );
}
