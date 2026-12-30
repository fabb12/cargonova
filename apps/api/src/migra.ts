/**
 * Il merge su master pubblica subito il Worker: le migrazioni dalla 0004 in poi le applica il Worker stesso al primo
 * avvio, così il codice nuovo non lavora mai sul database vecchio. Equivale a `npm run db:migrate:remote` e si registra
 * nella stessa tabella, quindi i due modi non si sovrappongono.
 */
import clienti from '../migrations/0004_clienti.sql';
import tracking from '../migrations/0005_tracking.sql';
import agenti from '../migrations/0006_agenti.sql';
import agentiInfo from '../migrations/0007_agenti_info.sql';

/** `tabella` è creata dalla migrazione: se esiste, la migrazione è già stata applicata. */
const MIGRAZIONI = [
  { nome: '0004_clienti.sql', tabella: 'clienti', sql: clienti },
  { nome: '0005_tracking.sql', tabella: 'posizioni', sql: tracking },
  { nome: '0006_agenti.sql', tabella: 'agenti', sql: agenti },
  { nome: '0007_agenti_info.sql', tabella: 'agenti_info', sql: agentiInfo },
];
let fatta: Promise<boolean> | undefined;

/** true se è stata applicata adesso almeno una migrazione. Il controllo si fa una volta per istanza. */
export function migra(d1: D1Database): Promise<boolean> {
  fatta ??= applica(d1).catch((e) => {
    fatta = undefined;
    throw e;
  });
  return fatta;
}

async function tabelle(d1: D1Database) {
  const nomi = ['pratiche', 'd1_migrations', ...MIGRAZIONI.map((m) => m.tabella)];
  const { results } = await d1.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${nomi.map(() => '?').join(', ')})`).bind(...nomi).all<{ name: string }>();
  return new Set(results.map((r) => r.name));
}

async function applica(d1: D1Database): Promise<boolean> {
  const t = await tabelle(d1);
  // Senza pratiche il database è ancora da creare: vale la procedura di docs/SETUP.md
  if (!t.has('pratiche')) return false;
  let applicate = false;
  for (const m of MIGRAZIONI.filter((x) => !t.has(x.tabella))) {
    const istruzioni = m.sql.split('--> statement-breakpoint').map((s) => d1.prepare(s.trim()));
    if (t.has('d1_migrations')) istruzioni.push(d1.prepare('INSERT INTO d1_migrations (name) VALUES (?)').bind(m.nome));
    try {
      // batch è una transazione: o passa tutto o il database resta com'era
      await d1.batch(istruzioni);
    } catch (e) {
      // Un'altra istanza può averla applicata nello stesso momento
      if ((await tabelle(d1)).has(m.tabella)) continue;
      throw e;
    }
    console.log('Migrazione applicata', m.nome);
    applicate = true;
  }
  return applicate;
}
