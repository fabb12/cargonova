/**
 * Modello dati relazionale (slide 7): PRATICHE, CHECKLIST_STEP, DOCUMENTI, TARIFFARI, VOCI_ECONOMICHE
 * + tabelle di servizio (impostazioni, inbox email, log chiamate LLM).
 * SQLite su Cloudflare D1. Le colonne JSON corrispondono al JSONB di PostgreSQL:
 * lo schema si porta su Postgres (Neon/Supabase) cambiando solo il dialetto Drizzle.
 */
import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { OffertaDati, DatiSito, QuotazioneAgente, QuoteInput, TransportMode, RfqExtraction, TradeDocument } from '@cargonova/core';

const id = () => text('id').primaryKey().$defaultFn(() => crypto.randomUUID());
const createdAt = () => text('created_at').notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);
const adesso = () => new Date().toISOString();
const updatedAt = () => text('updated_at').notNull().default('').$defaultFn(adesso).$onUpdateFn(adesso);

export interface Place {
  city: string | null;
  country: string | null;
  unlocode: string | null;
  postalCode: string | null;
  address: string | null;
}

/** Anagrafica clienti: nasce da sola dalle richieste, si completa a mano. */
export const clienti = sqliteTable(
  'clienti',
  {
    id: id(),
    nome: text('nome').notNull(),
    /** Ragione sociale normalizzata (chiaveAzienda): riconosce «ACME Srl» e «Acme S.r.l.» */
    chiave: text('chiave'),
    telefono: text('telefono'),
    indirizzo: text('indirizzo'),
    piva: text('piva'),
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('clienti_chiave_idx').on(t.chiave)],
);

export const clientiContatti = sqliteTable(
  'clienti_contatti',
  {
    id: id(),
    clienteId: text('cliente_id').notNull().references(() => clienti.id, { onDelete: 'cascade' }),
    email: text('email').notNull().unique(),
    /** Vuoto per le caselle pubbliche (gmail.com…), che non identificano un'azienda */
    dominio: text('dominio'),
    nome: text('nome'),
    createdAt: createdAt(),
  },
  (t) => [index('contatti_cliente_idx').on(t.clienteId), index('contatti_dominio_idx').on(t.dominio)],
);

export const pratiche = sqliteTable(
  'pratiche',
  {
    id: id(),
    numeroFile: text('numero_file').unique(),
    stato: text('stato', { enum: ['bozza', 'attiva', 'chiusa', 'persa'] }).notNull().default('bozza'),
    livello: integer('livello').notNull().default(1),
    clienteId: text('cliente_id').references(() => clienti.id, { onDelete: 'set null' }),
    clienteNome: text('cliente_nome'),
    clienteAzienda: text('cliente_azienda'),
    clienteEmail: text('cliente_email'),
    modalita: text('modalita'),
    direzione: text('direzione', { enum: ['import', 'export'] }),
    incoterm: text('incoterm'),
    origine: text('origine', { mode: 'json' }).$type<Place>(),
    destinazione: text('destinazione', { mode: 'json' }).$type<Place>(),
    merce: text('merce', { mode: 'json' }).$type<RfqExtraction['cargo']>(),
    pesoKg: real('peso_kg'),
    cbm: real('cbm'),
    adr: integer('adr', { mode: 'boolean' }).notNull().default(false),
    vettore: text('vettore'),
    bookingRef: text('booking_ref'),
    volo: text('volo'),
    awb: text('awb'),
    nave: text('nave'),
    /** Identificativo AIS della nave, 9 cifre: serve per seguirla sulla mappa */
    mmsi: text('mmsi'),
    etd: text('etd'),
    atd: text('atd'),
    eta: text('eta'),
    ata: text('ata'),
    valuta: text('valuta').notNull().default('CHF'),
    totaleOfferta: real('totale_offerta'),
    /** Ultimo preventivo calcolato: base per l'offerta e per riquotare */
    preventivo: text('preventivo', { mode: 'json' }).$type<QuoteInput>(),
    fattureVerificateAt: text('fatture_verificate_at'),
    fattureVerificateDa: text('fatture_verificate_da'),
    rfq: text('rfq', { mode: 'json' }).$type<RfqExtraction>(),
    origineRichiesta: text('origine_richiesta', { enum: ['email', 'manuale', 'api'] }).notNull().default('manuale'),
    note: text('note'),
    /** Numero della spedizione in CargoWise (SIM-… se simulata) */
    cargowiseId: text('cargowise_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('pratiche_livello_idx').on(t.stato, t.livello), index('pratiche_cliente_idx').on(t.clienteId)],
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
    /** null = caricato o generato qui */
    fonte: text('fonte', { enum: ['cargowise'] }),
    /** Riferimento del documento in CargoWise: null = non ancora allineato */
    cargowiseRef: text('cargowise_ref'),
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
    /** Numero della fattura passiva o attiva */
    numeroDocumento: text('numero_documento'),
    fonte: text('fonte').notNull().default('manuale'),
    extra: integer('extra', { mode: 'boolean' }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index('voci_pratica_idx').on(t.praticaId)],
);

/** Registro degli scambi con CargoWise: eventi ricevuti e documenti inviati. */
export const cargowiseEventi = sqliteTable(
  'cargowise_eventi',
  {
    id: id(),
    praticaId: text('pratica_id').notNull().references(() => pratiche.id, { onDelete: 'cascade' }),
    direzione: text('direzione', { enum: ['in', 'out'] }).notNull(),
    evento: text('evento').notNull(),
    /** Identificativo del messaggio: impedisce di applicarlo due volte */
    rif: text('rif').notNull(),
    messaggio: text('messaggio').notNull(),
    /** Campi della pratica compilati dall'evento */
    campi: text('campi', { mode: 'json' }).$type<Record<string, string>>(),
    simulato: integer('simulato', { mode: 'boolean' }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('cargowise_eventi_rif').on(t.praticaId, t.rif)],
);

/** Posizioni reali del mezzo (ADS-B o AIS): formano il percorso sulla mappa. */
export const posizioni = sqliteTable(
  'posizioni',
  {
    id: id(),
    praticaId: text('pratica_id').notNull().references(() => pratiche.id, { onDelete: 'cascade' }),
    /** Nominativo del volo o MMSI: se cambia il mezzo, il percorso ricomincia */
    mezzo: text('mezzo').notNull(),
    lat: real('lat').notNull(),
    lon: real('lon').notNull(),
    rotta: real('rotta'),
    velocitaKn: real('velocita_kn'),
    quotaFt: real('quota_ft'),
    rilevataAt: text('rilevata_at').notNull(),
    fonte: text('fonte').notNull(),
  },
  (t) => [uniqueIndex('posizioni_pratica_ora').on(t.praticaId, t.mezzo, t.rilevataAt)],
);

/** Agenti a cui si chiedono i noli. */
export const agenti = sqliteTable('agenti', {
  id: id(),
  nome: text('nome').notNull(),
  email: text('email').notNull(),
  lingua: text('lingua', { enum: ['it', 'en'] }).notNull().default('en'),
  /** Vuoto = tutte */
  modalita: text('modalita', { mode: 'json' }).$type<TransportMode[]>().notNull(),
  /** Codici ISO; vuoto = tutti */
  paesi: text('paesi', { mode: 'json' }).$type<string[]>().notNull(),
  attivo: integer('attivo', { mode: 'boolean' }).notNull().default(true),
  note: text('note'),
  createdAt: createdAt(),
});

/** Altri indirizzi da cui un agente può rispondere. */
export const agentiEmail = sqliteTable(
  'agenti_email',
  {
    email: text('email').primaryKey(),
    agenteId: text('agente_id').notNull().references(() => agenti.id, { onDelete: 'cascade' }),
  },
  (t) => [index('agenti_email_agente_idx').on(t.agenteId)],
);

/** Informazioni pubbliche trovate sul sito dell'agente. La riga esiste anche se la ricerca non è riuscita, per non ripeterla. */
export const agentiInfo = sqliteTable('agenti_info', {
  agenteId: text('agente_id').primaryKey().references(() => agenti.id, { onDelete: 'cascade' }),
  sito: text('sito'),
  dati: text('dati', { mode: 'json' }).$type<DatiSito>(),
  fonti: text('fonti', { mode: 'json' }).$type<string[]>().notNull(),
  errore: text('errore'),
  aggiornatoAt: text('aggiornato_at').notNull(),
});

/** Una richiesta di nolo per agente e modalità, con la quotazione ricevuta. È anche lo storico dei prezzi. */
export const richiesteAgenti = sqliteTable(
  'richieste_agenti',
  {
    id: id(),
    praticaId: text('pratica_id').notNull().references(() => pratiche.id, { onDelete: 'cascade' }),
    agenteId: text('agente_id').references(() => agenti.id, { onDelete: 'set null' }),
    agenteNome: text('agente_nome').notNull(),
    email: text('email').notNull(),
    /** Sta nell'oggetto della mail e collega la risposta */
    codice: text('codice').notNull().unique(),
    modalita: text('modalita').$type<TransportMode>().notNull(),
    oggetto: text('oggetto').notNull(),
    corpo: text('corpo').notNull(),
    stato: text('stato', { enum: ['in_invio', 'errore', 'inviata', 'risposta', 'scaduta'] }).notNull(),
    inviataAt: text('inviata_at'),
    /** YYYY-MM-DD */
    scadenza: text('scadenza').notNull(),
    rispostaAt: text('risposta_at'),
    quotazione: text('quotazione', { mode: 'json' }).$type<QuotazioneAgente>(),
    /** Costo totale al momento della risposta: serve allo storico */
    costo: real('costo'),
    valuta: text('valuta'),
    /** Avviso per l'operatore, per esempio gli allegati non letti */
    nota: text('nota'),
    createdAt: createdAt(),
  },
  (t) => [index('richieste_pratica_idx').on(t.praticaId), index('richieste_scadenza_idx').on(t.stato, t.scadenza)],
);

/** Offerte emesse: contenuto congelato per il cliente + dati interni (preventivo, costo, margine). */
export const offerte = sqliteTable(
  'offerte',
  {
    id: id(),
    praticaId: text('pratica_id').notNull().references(() => pratiche.id, { onDelete: 'cascade' }),
    numero: text('numero').notNull(),
    revisione: integer('revisione').notNull().default(1),
    stato: text('stato', { enum: ['generata', 'accettata', 'superata'] }).notNull().default('generata'),
    /** Segreto del link pubblico «Accetta offerta» */
    token: text('token').notNull().unique(),
    dati: text('dati', { mode: 'json' }).$type<OffertaDati>().notNull(),
    preventivo: text('preventivo', { mode: 'json' }).$type<QuoteInput>().notNull(),
    costo: real('costo').notNull(),
    margine: real('margine').notNull(),
    totale: real('totale').notNull(),
    valuta: text('valuta').notNull(),
    validaFino: text('valida_fino').notNull(),
    accettataAt: text('accettata_at'),
    accettataDa: text('accettata_da'),
    accettataVia: text('accettata_via', { enum: ['link', 'operatore'] }),
    /** Il pop-up «Offerta accettata» è stato preso in carico */
    notificaVista: integer('notifica_vista', { mode: 'boolean' }).notNull().default(false),
    creataDa: text('creata_da'),
    createdAt: createdAt(),
  },
  (t) => [index('offerte_pratica_idx').on(t.praticaId), uniqueIndex('offerte_numero_rev').on(t.numero, t.revisione)],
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
  stato: text('stato', { enum: ['nuova', 'in_corso', 'elaborata', 'ignorata', 'errore'] }).notNull().default('nuova'),
  classificazione: text('classificazione'),
  direzione: text('direzione', { enum: ['import', 'export'] }),
  praticaId: text('pratica_id'),
  clienteId: text('cliente_id').references(() => clienti.id, { onDelete: 'set null' }),
  /** Cosa è stato fatto con la mail, o perché serve l'operatore (la colonna ha il nome della prima versione) */
  esito: text('errore'),
  createdAt: createdAt(),
}, (t) => [index('email_cliente_idx').on(t.clienteId)]);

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
