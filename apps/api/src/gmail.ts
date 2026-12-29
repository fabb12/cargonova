/**
 * Lettura Gmail via API REST con OAuth 2.0 (refresh token), senza SDK:
 * sostituisce IMAP + password app della v1.
 * Scope richiesto: https://www.googleapis.com/auth/gmail.modify (leggere e marcare come elaborato).
 */
import { creaMime, type Direzione } from '@cargonova/core';
import type { Env } from './env';

export interface InboundEmail {
  messageId: string;
  from: string;
  subject: string;
  date: string;
  body: string;
  direzione: Direzione | null;
  attachments: { filename: string; mimeType: string; attachmentId: string; size: number }[];
}

export interface Casella {
  id: 'generale' | Direzione;
  refreshToken: string;
}

/** Caselle collegate: una generale e/o due dedicate a import ed export. */
export function caselle(env: Env): Casella[] {
  if (!env.GMAIL_CLIENT_ID || !env.GMAIL_CLIENT_SECRET) return [];
  const all: [Casella['id'], string | undefined][] = [['import', env.GMAIL_REFRESH_TOKEN_IMPORT], ['export', env.GMAIL_REFRESH_TOKEN_EXPORT], ['generale', env.GMAIL_REFRESH_TOKEN]];
  return all.filter(([, t]) => t).map(([id, refreshToken]) => ({ id, refreshToken: refreshToken! }));
}

export function gmailConfigured(env: Env) {
  return caselle(env).length > 0;
}

/** Con una casella sola la direzione si legge dall'alias a cui è arrivata la mail (import@…, export@…). */
export function direzioneDaIndirizzi(s: string): Direzione | null {
  const imp = /(^|[\s<,;"+])import[\w.-]*@/i.test(s) || /\+import@/i.test(s);
  const exp = /(^|[\s<,;"+])export[\w.-]*@/i.test(s) || /\+export@/i.test(s);
  return imp === exp ? null : imp ? 'import' : 'export';
}

async function accessToken(env: Env, casella: Casella): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GMAIL_CLIENT_ID!,
      client_secret: env.GMAIL_CLIENT_SECRET!,
      refresh_token: casella.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) throw new Error(`OAuth Gmail: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

function b64url(s: string) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

type GPart = { mimeType: string; filename?: string; body?: { data?: string; attachmentId?: string; size: number }; parts?: GPart[] };

function walk(part: GPart, out: { text: string[]; html: string[]; att: InboundEmail['attachments'] }) {
  if (part.filename && part.body?.attachmentId) {
    out.att.push({ filename: part.filename, mimeType: part.mimeType, attachmentId: part.body.attachmentId, size: part.body.size });
  } else if (part.mimeType === 'text/plain' && part.body?.data) out.text.push(b64url(part.body.data));
  else if (part.mimeType === 'text/html' && part.body?.data) out.html.push(b64url(part.body.data));
  part.parts?.forEach((p) => walk(p, out));
}

const stripHtml = (h: string) => h.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

export async function fetchUnread(env: Env, casella: Casella, max = 10): Promise<{ token: string; emails: InboundEmail[] }> {
  const token = await accessToken(env, casella);
  const q = env.GMAIL_QUERY ?? 'in:inbox is:unread -label:cargonova';
  const list = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${max}&q=${encodeURIComponent(q)}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!list.ok) throw new Error(`Gmail list: ${list.status}`);
  const ids = (((await list.json()) as { messages?: { id: string }[] }).messages ?? []).map((m) => m.id);
  const emails: InboundEmail[] = [];
  for (const id of ids) {
    const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) continue;
    const m = (await r.json()) as { id: string; payload: GPart & { headers: { name: string; value: string }[] } };
    const h = (n: string) => m.payload.headers.find((x) => x.name.toLowerCase() === n)?.value ?? '';
    const out = { text: [] as string[], html: [] as string[], att: [] as InboundEmail['attachments'] };
    walk(m.payload, out);
    const direzione = casella.id === 'generale' ? direzioneDaIndirizzi([h('delivered-to'), h('to'), h('cc')].join(', ')) : casella.id;
    emails.push({ messageId: m.id, direzione, from: h('from'), subject: h('subject'), date: h('date'), body: out.text.join('\n') || stripHtml(out.html.join('\n')), attachments: out.att });
  }
  return { token, emails };
}

/** Marca l'email come letta (la query di default esclude anche quelle già elaborate). */
export async function markProcessed(token: string, messageId: string) {
  await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ removeLabelIds: ['UNREAD'] }),
  });
}

/** Crea nella casella giusta una bozza con il PDF già allegato: l'operatore la rilegge e preme Invia. */
export async function creaBozzaGmail(env: Env, direzione: Direzione | null, m: Parameters<typeof creaMime>[0]) {
  const tutte = caselle(env);
  const casella = tutte.find((c) => c.id === direzione) ?? tutte.find((c) => c.id === 'generale') ?? tutte[0];
  const token = await accessToken(env, casella);
  // Il messaggio MIME è solo ASCII: btoa basta
  const raw = btoa(creaMime(m)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ message: { raw } }),
  });
  if (!res.ok) throw new Error(`Bozza Gmail non creata: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return casella.id;
}

/** Classificazione veloce senza LLM (v1: is_quotation_email / is_shipping_request_email). */
export function classify(text: string): 'quotazione_agente' | 'rfq_cliente' | 'altro' {
  const t = text.toUpperCase();
  if (/\b(USD|EUR|CHF|GBP)\b/.test(t) && ['EXW', 'LOCAL CHARGES', 'TERMINAL', '/KG', 'TRANSIT TIME'].some((k) => t.includes(k))) return 'quotazione_agente';
  if (/(QUOTAZION|PREVENTIV|OFFERTA|RFQ|QUOTE|RATE REQUEST|SPEDIZION|SHIPMENT)/.test(t)) return 'rfq_cliente';
  if (/\d+\s*(KG|CBM|PALLET|BANCAL)/.test(t)) return 'rfq_cliente';
  return 'altro';
}
