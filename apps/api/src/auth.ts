/**
 * Account personali: password con PBKDF2-SHA256 (WebCrypto), sessioni in cookie HttpOnly.
 * Il cookie contiene un token casuale; a database si salva solo il suo hash SHA-256.
 */
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { z } from 'zod';
import type { DB } from './db/client';
import { sessioni, utenti } from './db/schema';

export type Utente = typeof utenti.$inferSelect;
export type UtentePubblico = Pick<Utente, 'id' | 'email' | 'nome' | 'ruolo' | 'attivo' | 'cambioPassword' | 'ultimoAccesso' | 'createdAt'>;

const ITERATIONS = 100_000;
const SESSION_DAYS = 14;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
export const COOKIE = 'cn_session';

const enc = new TextEncoder();
const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pbkdf2(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${ITERATIONS}$${b64(salt)}$${b64(await pbkdf2(password, salt, ITERATIONS))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [it, salt, hash] = stored.split('$');
  const computed = new Uint8Array(await pbkdf2(password, unb64(salt), Number(it)));
  const expected = unb64(hash);
  if (computed.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) diff |= computed[i] ^ expected[i];
  return diff === 0;
}

async function sha256(s: string) {
  return b64(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}

export const PasswordSchema = z.string().min(10, 'La password deve avere almeno 10 caratteri').max(200);
export const EmailSchema = z.string().trim().toLowerCase().email('Email non valida');

export function pubblico(u: Utente): UtentePubblico {
  return { id: u.id, email: u.email, nome: u.nome, ruolo: u.ruolo, attivo: u.attivo, cambioPassword: u.cambioPassword, ultimoAccesso: u.ultimoAccesso, createdAt: u.createdAt };
}

export async function countUtenti(db: DB) {
  const r = await db.select({ n: sql<number>`count(*)` }).from(utenti).get();
  return r?.n ?? 0;
}

function readCookie(c: Context, name: string) {
  const raw = c.req.header('cookie') ?? '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

function cookieHeader(c: Context, value: string, maxAge: number) {
  const secure = new URL(c.req.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export async function startSession(c: Context, db: DB, utente: Utente) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, (m) => ({ '+': '-', '/': '_', '=': '' })[m]!);
  const scadenza = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await db.insert(sessioni).values({ id: await sha256(token), utenteId: utente.id, scadenza, userAgent: c.req.header('user-agent')?.slice(0, 200) });
  await db.update(utenti).set({ ultimoAccesso: new Date().toISOString(), tentativiFalliti: 0, bloccatoFino: null }).where(eq(utenti.id, utente.id));
  c.header('set-cookie', cookieHeader(c, token, SESSION_DAYS * 86400));
}

export async function endSession(c: Context, db: DB) {
  const token = readCookie(c, COOKIE);
  if (token) await db.delete(sessioni).where(eq(sessioni.id, await sha256(token)));
  c.header('set-cookie', cookieHeader(c, '', 0));
}

/** Utente della sessione corrente, se valida e se l'account è attivo. */
export async function currentUser(c: Context, db: DB): Promise<Utente | null> {
  const token = readCookie(c, COOKIE);
  if (!token) return null;
  const now = new Date().toISOString();
  const row = await db
    .select({ u: utenti })
    .from(sessioni)
    .innerJoin(utenti, eq(utenti.id, sessioni.utenteId))
    .where(and(eq(sessioni.id, await sha256(token)), gt(sessioni.scadenza, now)))
    .get();
  if (!row || !row.u.attivo) return null;
  return row.u;
}

export async function revokeSessions(db: DB, utenteId: string) {
  await db.delete(sessioni).where(eq(sessioni.utenteId, utenteId));
}

export async function purgeExpired(db: DB) {
  await db.delete(sessioni).where(lt(sessioni.scadenza, new Date().toISOString()));
}

/** Verifica credenziali con blocco temporaneo dopo troppi tentativi falliti. */
export async function checkLogin(db: DB, email: string, password: string): Promise<{ ok: true; utente: Utente } | { ok: false; error: string }> {
  const u = await db.select().from(utenti).where(eq(utenti.email, email)).get();
  const generic = 'Email o password non corrette';
  if (!u) {
    await hashPassword(password); // tempo di risposta simile anche per email inesistenti
    return { ok: false, error: generic };
  }
  if (u.bloccatoFino && u.bloccatoFino > new Date().toISOString()) return { ok: false, error: `Troppi tentativi: riprova dopo le ${new Date(u.bloccatoFino).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' })}` };
  if (!(await verifyPassword(password, u.passwordHash))) {
    const fails = u.tentativiFalliti + 1;
    await db
      .update(utenti)
      .set({ tentativiFalliti: fails, bloccatoFino: fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60e3).toISOString() : null })
      .where(eq(utenti.id, u.id));
    return { ok: false, error: generic };
  }
  if (!u.attivo) return { ok: false, error: 'Account disattivato: contatta l’amministratore' };
  return { ok: true, utente: u };
}
