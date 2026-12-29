/**
 * Il merge su master pubblica subito il Worker: la migrazione 0004 la applica il Worker stesso al primo avvio,
 * così il codice nuovo non lavora mai sul database vecchio. Equivale a `npm run db:migrate:remote` e si registra
 * nella stessa tabella, quindi i due modi non si sovrappongono.
 */
import sql from '../migrations/0004_clienti.sql';

const NOME = '0004_clienti.sql';
let fatta: Promise<boolean> | undefined;

/** true se la migrazione è stata applicata adesso. Il controllo si fa una volta per istanza. */
export function migra(d1: D1Database): Promise<boolean> {
  fatta ??= applica(d1).catch((e) => {
    fatta = undefined;
    throw e;
  });
  return fatta;
}

async function tabelle(d1: D1Database) {
  const { results } = await d1.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('clienti', 'pratiche', 'd1_migrations')").all<{ name: string }>();
  return new Set(results.map((r) => r.name));
}

async function applica(d1: D1Database): Promise<boolean> {
  const t = await tabelle(d1);
  // Senza pratiche il database è ancora da creare: vale la procedura di docs/SETUP.md
  if (t.has('clienti') || !t.has('pratiche')) return false;
  const istruzioni = sql.split('--> statement-breakpoint').map((s) => d1.prepare(s.trim()));
  if (t.has('d1_migrations')) istruzioni.push(d1.prepare('INSERT INTO d1_migrations (name) VALUES (?)').bind(NOME));
  try {
    // batch è una transazione: o passa tutta o il database resta com'era
    await d1.batch(istruzioni);
  } catch (e) {
    // Un'altra istanza può averla applicata nello stesso momento
    if ((await tabelle(d1)).has('clienti')) return false;
    throw e;
  }
  console.log('Migrazione applicata', NOME);
  return true;
}
