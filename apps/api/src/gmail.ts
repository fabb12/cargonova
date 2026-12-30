/**
 * Gmail via API REST con OAuth 2.0, senza SDK.
 * L'account si collega da Impostazioni: l'app riceve solo un token, cifrato nel database e revocabile
 * da Google. In alternativa valgono i refresh token salvati come secret (caselle import ed export).
 * La posta non viene mai modificata: si legge e, su richiesta dell'operatore, si creano bozze.
 */
import { cifra as cifraCon, decifra as decifraCon } from './cifra';
import { creaMime, type Direzione, type Part } from '@cargonova/core';
import { eq, sql } from 'drizzle-orm';
import type { DB } from './db/client';
import { impostazioni } from './db/schema';
import type { Env } from './env';
import { putSetting } from './impostazioni';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const LEGGI = 'https://www.googleapis.com/auth/gmail.readonly';
const BOZZE = 'https://www.googleapis.com/auth/gmail.compose';
const CHIAVE = 'gmail_account';
/** Etichetta con cui si può far leggere una mail non riconosciuta */
export const ETICHETTA = 'cargonova';

export interface InboundEmail {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  body: string;
  /** Newsletter e risposte automatiche */
  massiva: boolean;
  direzione: Direzione | null;
  allegati: Allegato[];
}

interface Allegato {
  nome: string;
  mime: string;
  bytes: number;
  id?: string;
  data?: string;
}

export interface AccountGmail {
  email: string;
  token: string;
  collegatoAt: string;
  /** Indirizzo dell'app: serve per il link «Accetta offerta» quando nessuno ha la pagina aperta */
  origine: string;
  ultimoControllo?: string;
  errore?: string | null;
  /** 1 = ci sono mail importate da elaborare */
  coda?: number;
}

export interface Casella {
  id: 'generale' | Direzione;
  refreshToken: string;
  /** Si leggono solo le mail arrivate dopo il collegamento */
  dal?: string;
  origine?: string;
  coda?: boolean;
}

export const oauthPronto = (env: Env) => Boolean(env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET);

/* ------------------------------- token cifrato ------------------------------- */

/** La chiave deriva da un secret del Worker: chi legge solo il database non può usare il token. */
const cifra = (env: Env, testo: string) => cifraCon(env.GMAIL_CLIENT_SECRET!, 'gmail', testo);
const decifra = (env: Env, s: string) => decifraCon(env.GMAIL_CLIENT_SECRET!, 'gmail', s);

/* ---------------------------------- account ---------------------------------- */

export async function getAccount(d: DB): Promise<AccountGmail | undefined> {
  return (await d.select().from(impostazioni).where(eq(impostazioni.chiave, CHIAVE)).get())?.valore as AccountGmail | undefined;
}

/** Aggiorna solo l'esito: se nel frattempo l'account è stato scollegato non lo fa ricomparire. */
export async function segnaControllo(d: DB, errore: string | null) {
  await d
    .update(impostazioni)
    .set({ valore: sql`json_set(${impostazioni.valore}, '$.ultimoControllo', ${new Date().toISOString()}, '$.errore', ${errore})` })
    .where(eq(impostazioni.chiave, CHIAVE));
}

/** Ricorda al giro successivo che ci sono mail da elaborare: vale anche se risponde un'altra istanza. */
export async function segnaCoda(d: DB, coda: boolean) {
  await d.update(impostazioni).set({ valore: sql`json_set(${impostazioni.valore}, '$.coda', ${coda ? 1 : 0})` }).where(eq(impostazioni.chiave, CHIAVE));
}

/** Caselle collegate: l'account scelto in Impostazioni e quelle eventuali nei secret. */
export async function caselle(env: Env, d: DB): Promise<Casella[]> {
  if (!oauthPronto(env)) return [];
  const out: Casella[] = [];
  if (env.GMAIL_REFRESH_TOKEN_IMPORT) out.push({ id: 'import', refreshToken: env.GMAIL_REFRESH_TOKEN_IMPORT });
  if (env.GMAIL_REFRESH_TOKEN_EXPORT) out.push({ id: 'export', refreshToken: env.GMAIL_REFRESH_TOKEN_EXPORT });
  const a = await getAccount(d);
  if (a) {
    try {
      out.push({ id: 'generale', refreshToken: await decifra(env, a.token), dal: a.collegatoAt, origine: a.origine, coda: Boolean(a.coda) });
    } catch {
      await segnaControllo(d, 'Le credenziali Google dell’app sono cambiate: ricollega l’account');
    }
  } else if (env.GMAIL_REFRESH_TOKEN) out.push({ id: 'generale', refreshToken: env.GMAIL_REFRESH_TOKEN });
  return out;
}

export const indirizzoRitorno = (origine: string) => `${origine}/api/gmail/ritorno`;

export function urlConsenso(env: Env, origine: string, state: string) {
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: env.GMAIL_CLIENT_ID!,
    redirect_uri: indirizzoRitorno(origine),
    response_type: 'code',
    scope: `${LEGGI} ${BOZZE}`,
    access_type: 'offline',
    // Senza «consent» Google non ridà il refresh token a chi ha già autorizzato l'app
    prompt: 'consent select_account',
    state,
  })}`;
}

const chiediToken = (env: Env, dati: Record<string, string>) =>
  fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: env.GMAIL_CLIENT_ID!, client_secret: env.GMAIL_CLIENT_SECRET!, ...dati }) });

/** Conclude il collegamento. Restituisce un codice di esito, tradotto in testo dalla pagina Impostazioni. */
export async function collega(env: Env, d: DB, code: string, origine: string): Promise<'ok' | 'permessi' | 'errore'> {
  const res = await chiediToken(env, { grant_type: 'authorization_code', code, redirect_uri: indirizzoRitorno(origine) });
  if (!res.ok) {
    console.error('Collegamento Gmail', res.status, (await res.text()).slice(0, 300));
    return 'errore';
  }
  const t = (await res.json()) as { access_token: string; refresh_token?: string; scope?: string };
  const concessi = (t.scope ?? '').split(' ');
  if (!t.refresh_token || !concessi.includes(LEGGI)) return 'permessi'; // Google lascia togliere la spunta ai singoli permessi
  const profilo = await fetch(`${API}/profile`, { headers: { authorization: `Bearer ${t.access_token}` } });
  if (!profilo.ok) {
    console.error('Profilo Gmail', profilo.status, (await profilo.text()).slice(0, 300));
    return 'errore';
  }
  const { emailAddress } = (await profilo.json()) as { emailAddress: string };
  await putSetting(d, CHIAVE, { email: emailAddress, token: await cifra(env, t.refresh_token), collegatoAt: new Date().toISOString(), origine, errore: null } satisfies AccountGmail);
  return 'ok';
}

export async function scollega(env: Env, d: DB) {
  const a = await getAccount(d);
  if (!a) return;
  await d.delete(impostazioni).where(eq(impostazioni.chiave, CHIAVE));
  try {
    await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: await decifra(env, a.token) }) });
  } catch (e) {
    console.error('Revoca Gmail', (e as Error).message); // il token è comunque già stato eliminato qui
  }
}

/* ---------------------------------- lettura ---------------------------------- */

/** Con una casella sola la direzione si legge dall'alias a cui è arrivata la mail (import@…, export@…). */
export function direzioneDaIndirizzi(s: string): Direzione | null {
  const imp = /(^|[\s<,;"+])import[\w.-]*@/i.test(s) || /\+import@/i.test(s);
  const exp = /(^|[\s<,;"+])export[\w.-]*@/i.test(s) || /\+export@/i.test(s);
  return imp === exp ? null : imp ? 'import' : 'export';
}

export async function accesso(env: Env, casella: Casella): Promise<string> {
  const res = await chiediToken(env, { grant_type: 'refresh_token', refresh_token: casella.refreshToken });
  if (res.ok) return ((await res.json()) as { access_token: string }).access_token;
  const testo = await res.text();
  if (testo.includes('invalid_grant')) throw new Error('Google non accetta più il collegamento (scaduto, revocato o password cambiata): ricollega l’account');
  throw new Error(`Accesso a Gmail non riuscito (${res.status})`);
}

function b64url(s: string) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

type GPart = { mimeType: string; filename?: string; body?: { data?: string; attachmentId?: string; size: number }; parts?: GPart[] };

function walk(part: GPart, out: { text: string[]; html: string[]; allegati: Allegato[] }) {
  if (part.filename) out.allegati.push({ nome: part.filename, mime: part.mimeType, bytes: part.body?.size ?? 0, id: part.body?.attachmentId, data: part.body?.data });
  else if (part.mimeType === 'text/plain' && part.body?.data) out.text.push(b64url(part.body.data));
  else if (part.mimeType === 'text/html' && part.body?.data) out.html.push(b64url(part.body.data));
  part.parts?.forEach((p) => walk(p, out));
}

const ENTITA: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", egrave: 'è', agrave: 'à', ograve: 'ò', ugrave: 'ù', igrave: 'ì', eacute: 'é' };
const stripHtml = (h: string) =>
  h
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d{1,6});/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&(\w+);/g, (tutto, n) => ENTITA[n.toLowerCase()] ?? tutto)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();

export async function elencoMail(token: string, q: string, max: number): Promise<{ id: string; threadId: string }[]> {
  const res = await fetch(`${API}/messages?maxResults=${max}&q=${encodeURIComponent(q)}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(res.status === 403 ? 'Gmail rifiuta la lettura: controlla che la Gmail API sia attiva nel progetto Google' : `Gmail non risponde (${res.status})`);
  return ((await res.json()) as { messages?: { id: string; threadId: string }[] }).messages ?? [];
}

export async function leggiMail(token: string, casella: Casella, id: string): Promise<InboundEmail | null> {
  const r = await fetch(`${API}/messages/${id}?format=full`, { headers: { authorization: `Bearer ${token}` } });
  if (r.status === 404) return null; // eliminata nel frattempo
  if (!r.ok) throw new Error(`Gmail non risponde (${r.status})`);
  const m = (await r.json()) as { id: string; threadId: string; internalDate?: string; payload: GPart & { headers: { name: string; value: string }[] } };
  const h = (n: string) => m.payload.headers.find((x) => x.name.toLowerCase() === n)?.value ?? '';
  const out = { text: [] as string[], html: [] as string[], allegati: [] as Allegato[] };
  walk(m.payload, out);
  const testo = out.text.join('\n').trim();
  return {
    id: m.id,
    threadId: m.threadId,
    direzione: casella.id === 'generale' ? direzioneDaIndirizzi([h('delivered-to'), h('to'), h('cc')].join(', ')) : casella.id,
    from: h('from'),
    subject: h('subject'),
    date: m.internalDate ? new Date(Number(m.internalDate)).toISOString() : h('date'),
    body: testo || stripHtml(out.html.join('\n')),
    massiva: Boolean(h('list-unsubscribe')) || /bulk|list|junk/i.test(h('precedence')) || /^auto-/i.test(h('auto-submitted')),
    allegati: out.allegati,
  };
}

/** Limiti per mail: il Worker ha poca memoria e i modelli rifiutano richieste troppo grandi. */
const MAX_PDF = 3;
const MAX_BYTES = 5 * 1024 * 1024;

/** Scarica i PDF di una mail per farli leggere all'AI. Non vengono conservati. */
export async function scaricaPdf(token: string, casella: Casella, id: string): Promise<{ parti: Part[]; letti: string[]; saltati: string[] }> {
  const out = { parti: [] as Part[], letti: [] as string[], saltati: [] as string[] };
  let bytes = 0;
  for (const a of (await leggiMail(token, casella, id))?.allegati ?? []) {
    if (a.mime !== 'application/pdf' && !/\.pdf$/i.test(a.nome)) continue;
    if (out.parti.length >= MAX_PDF || bytes + a.bytes > MAX_BYTES) {
      out.saltati.push(a.nome);
      continue;
    }
    let data = a.data;
    if (!data && a.id) {
      const r = await fetch(`${API}/messages/${id}/attachments/${a.id}`, { headers: { authorization: `Bearer ${token}` } });
      if (r.ok) data = ((await r.json()) as { data?: string }).data;
    }
    if (!data) {
      out.saltati.push(a.nome);
      continue;
    }
    bytes += a.bytes;
    const b = data.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    out.parti.push({ type: 'file', mediaType: 'application/pdf', data: b.padEnd(Math.ceil(b.length / 4) * 4, '='), name: a.nome });
    out.letti.push(a.nome);
  }
  return out;
}

const casellaPer = (tutte: Casella[], direzione: Direzione | null) => tutte.find((c) => c.id === direzione) ?? tutte.find((c) => c.id === 'generale') ?? tutte[0];
// Il messaggio MIME è solo ASCII: btoa basta
const grezzo = (m: Parameters<typeof creaMime>[0]) => btoa(creaMime(m)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Invia una mail già riletta dall'operatore. Il permesso «bozze» di Gmail comprende l'invio. Restituisce la funzione per spedire con un solo accesso. */
export async function postino(env: Env, tutte: Casella[], direzione: Direzione | null) {
  const token = await accesso(env, casellaPer(tutte, direzione));
  return async (m: { to: string; subject: string; body: string }) => {
    const res = await fetch(`${API}/messages/send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ raw: grezzo(m) }),
    });
    if (!res.ok) throw new Error(res.status === 403 ? 'Manca il permesso di inviare: ricollega l’account Gmail e accetta entrambi i permessi' : `Mail non inviata (${res.status})`);
  };
}

/** Crea nella casella giusta una bozza con il PDF già allegato: l'operatore la rilegge e preme Invia. */
export async function creaBozzaGmail(env: Env, tutte: Casella[], direzione: Direzione | null, m: Parameters<typeof creaMime>[0]) {
  const casella = casellaPer(tutte, direzione);
  const token = await accesso(env, casella);
  const res = await fetch(`${API}/drafts`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ message: { raw: grezzo(m) } }),
  });
  if (!res.ok) throw new Error(res.status === 403 ? 'Manca il permesso di creare bozze: ricollega l’account Gmail e accetta entrambi i permessi' : `Bozza Gmail non creata: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return casella.id;
}
