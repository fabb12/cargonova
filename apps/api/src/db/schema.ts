/**
 * Modello dati relazionale (slide 7): PRATICHE, CHECKLIST_STEP, DOCUMENTI, TARIFFARI, VOCI_ECONOMICHE
 * + tabelle di servizio (impostazioni, inbox email, log chiamate LLM).
 * SQLite su Cloudflare D1. Le colonne JSON corrispondono al JSONB di PostgreSQL:
 * lo schema si porta su Postgres (Neon/Supabase) cambiando solo il dialetto Drizzle.
 */
import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { RfqExtraction, TradeDocument } from '@cargonova/core';

const id = () => text('id').primaryKey().$defaultFn(() => crypto.randomUUID());
const createdAt = () => text('created_at').notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);

export interface Place {
  city: string | null;
  country: string | null;
  unlocode: string | null;
  postalCode: string | null;
  address: string | null;
}

export const pratiche = sqliteTable(
  'pratiche',
  {
    id: id(),
    numeroFile: text('numero_file').unique(),
    stato: text('stato', { enum: ['bozza', 'attiva', 'chiusa', 'persa'] }).notNull().default('bozza'),
    livello: integer('livello').notNull().default(1),
    clienteNome: text('cliente_nome'),
    clienteAzienda: text('cliente_azienda'),
    clienteEmail: text('cliente_email'),
    modalita: text('modalita'),
    incoterm: text('incoterm'),
    origine: text('origine', { mode: 'json' }).$type<Place>(),
    destinazione: text('destinazione', { mode: 'json' }).$type<Place>(),
    merce: text('merce', { mode: 'json' }).$type<RfqExtraction['cargo']>(),
    pesoKg: real('peso_kg'),
    cbm: real('cbm'),
    adr: integer('adr', { mode: 'boolean' }).notNull().default(false),
    vettore: text('vettore'),
    bookingRef: text('booking_ref'),
    etd: text('etd'),
    atd: text('atd'),
    eta: text('eta'),
    ata: text('ata'),
    valuta: text('valuta').notNull().default('CHF'),
    totaleOfferta: real('totale_offerta'),
    rfq: text('rfq', { mode: 'json' }).$type<RfqExtraction>(),
    origineRichiesta: text('origine_richiesta', { enum: ['email', 'manuale', 'api'] }).notNull().default('manuale'),
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: createdAt().$onUpdateFn(() => new Date().toISOString()),
  },
  (t) => [index('pratiche_livello_idx').on(t.stato, t.livello)],
);

export const checklistStep = sqliteTable(
  'checklist_step',
  {
    id: id(),
    praticaId: text('pratica_id').notNull().references(() => pratiche.id, { onDelete: 'cascade' }),
    step: integer('step').notNull(),
    stato: text('stato', { enum: ['da_fare', 'completato'] }).notNull().default('da_fare'),
    completatoAt: text('completato_at'),
    completatoDa: text('completato_da'),
    /** Anomalie segnalate dall'AI (es. discrepanze cross-check) */
    alertAi: text('alert_ai', { mode: 'json' }).$type<{ severity: string; message: string }[]>(),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('checklist_pratica_step').on(t.praticaId, t.step)],
);

export const documenti = sqliteTable(
  'documenti',
  {
    id: id(),
    praticaId: text('pratica_id').notNull().references(() => pratiche.id, { onDelete: 'cascade' }),
    tipo: text('tipo').notNull(),
    nomeFile: text('nome_file').notNull(),
    mime: text('mime'),
    dimensione: integer('dimensione'),
    storageKey: text('storage_key'),
    /** Campi estratti dall'LLM (JSONB in Postgres) */
    estratto: text('estratto', { mode: 'json' }).$type<TradeDocument | Record<string, unknown>>(),
    estrattoDa: text('estratto_da'),
    createdAt: createdAt(),
  },
  (t) => [index('documenti_pratica_idx').on(t.praticaId)],
);

export const tariffari = sqliteTable('tariffari', {
  id: id(),
  nome: text('nome').notNull(),
  tipo: text('tipo', { enum: ['griglia_peso', 'listino_voci', 'quotazione_agente'] }).notNull(),
  modalita: text('modalita'),
  origine: text('origine'),
  destinazione: text('destinazione'),
  valuta: text('valuta').notNull(),
  dati: text('dati', { mode: 'json' }).notNull(),
  fornitore: text('fornitore'),
  validoDal: text('valido_dal'),
  validoAl: text('valido_al'),
  fonte: text('fonte', { enum: ['manuale', 'llm', 'api'] }).notNull().default('manuale'),
  createdAt: createdAt(),
});

export const vociEconomiche = sqliteTable(
  'voci_economiche',
  {
    id: id(),
    praticaId: text('pratica_id').notNull().references(() => pratiche.id, { onDelete: 'cascade' }),
    tipo: text('tipo', { enum: ['costo', 'ricavo'] }).notNull(),
    fase: text('fase', { enum: ['preventivo', 'consuntivo'] }).notNull(),
    codice: text('codice'),
    descrizione: text('descrizione').notNull(),
    categoria: text('categoria').notNull().default('other'),
    importo: real('importo').notNull(),
    valuta: text('valuta').notNull(),
    /** Importo convertito nella valuta della pratica */
    importoPratica: real('importo_pratica').notNull(),
    fornitore: text('fornitore'),
    fonte: text('fonte').notNull().default('manuale'),
    extra: integer('extra', { mode: 'boolean' }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index('voci_pratica_idx').on(t.praticaId)],
);

export const impostazioni = sqliteTable('impostazioni', {
  chiave: text('chiave').primaryKey(),
  valore: text('valore', { mode: 'json' }).notNull(),
  updatedAt: createdAt(),
});

export const emailInbox = sqliteTable('email_inbox', {
  id: id(),
  messageId: text('message_id').notNull().unique(),
  mittente: text('mittente'),
  oggetto: text('oggetto'),
  corpo: text('corpo'),
  ricevutaAt: text('ricevuta_at'),
  stato: text('stato', { enum: ['nuova', 'elaborata', 'ignorata', 'errore'] }).notNull().default('nuova'),
  classificazione: text('classificazione'),
  praticaId: text('pratica_id'),
  errore: text('errore'),
  createdAt: createdAt(),
});

export const llmRuns = sqliteTable('llm_runs', {
  id: id(),
  task: text('task').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  latencyMs: integer('latency_ms'),
  ok: integer('ok', { mode: 'boolean' }).notNull(),
  errore: text('errore'),
  praticaId: text('pratica_id'),
  createdAt: createdAt(),
});

/* ------------------------------- Utenti e accessi ------------------------------ */

export const utenti = sqliteTable('utenti', {
  id: id(),
  email: text('email').notNull().unique(),
  nome: text('nome').notNull(),
  ruolo: text('ruolo', { enum: ['admin', 'operatore'] }).notNull().default('operatore'),
  /** PBKDF2-SHA256: "iterazioni$salt$hash" in base64 */
  passwordHash: text('password_hash').notNull(),
  attivo: integer('attivo', { mode: 'boolean' }).notNull().default(true),
  /** L'utente deve scegliere una nuova password al prossimo accesso (dopo creazione o reset dall'admin) */
  cambioPassword: integer('cambio_password', { mode: 'boolean' }).notNull().default(false),
  tentativiFalliti: integer('tentativi_falliti').notNull().default(0),
  bloccatoFino: text('bloccato_fino'),
  ultimoAccesso: text('ultimo_accesso'),
  createdAt: createdAt(),
});

export const sessioni = sqliteTable(
  'sessioni',
  {
    /** SHA-256 del token del cookie: il token in chiaro non viene mai salvato */
    id: text('id').primaryKey(),
    utenteId: text('utente_id').notNull().references(() => utenti.id, { onDelete: 'cascade' }),
    scadenza: text('scadenza').notNull(),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
  },
  (t) => [index('sessioni_utente_idx').on(t.utenteId)],
);
