/**
 * Workflow operativo: 5 fasi e 15 step.
 * Fonte: presentazione "Ufficio Spedizioni Digitale", slide 2-3 e 13-17.
 *
 * Ogni step dichiara chi lo esegue (actor), i documenti e i campi richiesti.
 * Il codice deterministico usa queste regole per i "Blocchi Operativi":
 * uno step non si chiude se mancano allegati o dati chiave.
 */

export type Actor = 'db' | 'llm' | 'vision' | 'api' | 'human';

export type DocType =
  | 'rfq_email'
  | 'offerta'
  | 'accettazione'
  | 'conferma_ordine'
  | 'booking_confirmation'
  | 'pickup_order'
  | 'commercial_invoice'
  | 'packing_list'
  | 'eur1'
  | 'bl_draft'
  | 'awb_draft'
  | 'cmr'
  | 'dae'
  | 'pre_alert'
  | 'pod'
  | 'fattura_passiva'
  | 'fattura_attiva'
  | 'altro';

export const DOC_LABELS: Record<DocType, string> = {
  rfq_email: 'Email RFQ',
  offerta: 'Offerta',
  accettazione: 'Accettazione del cliente',
  conferma_ordine: "Conferma d'ordine",
  booking_confirmation: 'Conferma booking',
  pickup_order: 'Ordine di ritiro',
  commercial_invoice: 'Fattura commerciale',
  packing_list: 'Packing list',
  eur1: 'Certificato EUR.1',
  bl_draft: 'Bozza B/L',
  awb_draft: 'Bozza AWB',
  cmr: 'CMR',
  dae: 'DAE',
  pre_alert: 'Pre-Alert',
  pod: 'POD firmata',
  fattura_passiva: 'Fattura passiva',
  fattura_attiva: 'Fattura attiva',
  altro: 'Altro',
};

export type PraticaField =
  | 'cliente'
  | 'modalita'
  | 'incoterm'
  | 'origine'
  | 'destinazione'
  | 'peso_kg'
  | 'numero_file'
  | 'booking_ref'
  | 'etd'
  | 'atd'
  | 'ata'
  | 'fatture_verificate';

export interface Level {
  n: 1 | 2 | 3 | 4 | 5;
  key: string;
  name: string;
  area: string;
  output: string;
  kpi: string[];
}

export interface Step {
  n: number;
  level: Level['n'];
  title: string;
  description: string;
  actors: Actor[];
  /** Documenti che devono essere allegati per chiudere lo step. Basta uno tra quelli di un gruppo. */
  requiredDocs?: DocType[][];
  requiredFields?: PraticaField[];
}

export const LEVELS: Level[] = [
  { n: 1, key: 'quotazione', name: 'Richiesta, noli e offerta al cliente', area: 'Quotazione', output: 'Offerta accettata', kpi: ['Tempo risposta RFQ', 'Win rate'] },
  { n: 2, key: 'booking', name: 'Apertura pratica, booking e ritiro', area: 'Booking', output: 'Booking e pick-up', kpi: ['Puntualità ritiro merce'] },
  { n: 3, key: 'documenti', name: 'Documenti di trasporto e dogana', area: 'Documenti e dogana', output: 'Merce sdoganata', kpi: ['Errori formali'] },
  { n: 4, key: 'trasporto', name: 'Pre-alert, tracking e consegna', area: 'In viaggio', output: 'POD firmata', kpi: ['On-time delivery'] },
  { n: 5, key: 'chiusura', name: 'Fatture, extra e margine', area: 'Fatturazione', output: 'Fattura e P&L', kpi: ['Scostamento costi', 'Giorni fatturazione'] },
];

export const STEPS: Step[] = [
  { n: 1, level: 1, title: 'Analisi RFQ', description: 'Validazione merce ADR, pesi, tratte e Incoterms estratti dalla richiesta.', actors: ['llm', 'db'], requiredDocs: [['rfq_email']], requiredFields: ['cliente', 'modalita', 'origine', 'destinazione', 'peso_kg'] },
  { n: 2, level: 1, title: 'Richiesta noli', description: 'Interrogazione API vettori e listini agenti.', actors: ['api', 'db'] },
  { n: 3, level: 1, title: 'Offerta formale', description: 'Calcolo dazi, assicurazione e margine; offerta in PDF su carta intestata da allegare alla mail.', actors: ['db', 'llm'], requiredDocs: [['offerta']], requiredFields: ['incoterm'] },

  { n: 4, level: 2, title: 'Apertura pratica', description: "La conferma d'ordine arriva da CargoWise, oppure la registri tu: genera il numero file.", actors: ['api', 'human'], requiredDocs: [['conferma_ordine']], requiredFields: ['numero_file'] },
  { n: 5, level: 2, title: 'Booking vettore', description: 'Prenotazione spazio nave/aereo e lettura PDF del booking.', actors: ['llm', 'human'], requiredDocs: [['booking_confirmation']], requiredFields: ['booking_ref', 'etd'] },
  { n: 6, level: 2, title: 'Ordine di ritiro', description: "L'LLM redige il pick-up per il trasportatore.", actors: ['llm'], requiredDocs: [['pickup_order']] },

  { n: 7, level: 3, title: 'Documenti merce', description: 'Parsing di fattura, packing list e certificati EUR.1.', actors: ['llm'], requiredDocs: [['commercial_invoice'], ['packing_list']] },
  { n: 8, level: 3, title: 'Cross-check titoli', description: 'Confronto automatico tra fattura e bozza B/L, AWB o CMR.', actors: ['llm', 'db'], requiredDocs: [['bl_draft', 'awb_draft', 'cmr']] },
  { n: 9, level: 3, title: 'Bolla doganale', description: 'Emissione DAE e gestione controlli canale giallo/rosso.', actors: ['db', 'human'], requiredDocs: [['dae']] },

  { n: 10, level: 4, title: 'Invio Pre-Alert', description: "L'LLM assembla titolo, fattura e certificati per l'agente estero.", actors: ['llm'], requiredDocs: [['pre_alert']] },
  { n: 11, level: 4, title: 'Tracking ATD', description: 'Registrazione partenza reale, trasbordi e ritardi.', actors: ['db', 'api'], requiredFields: ['atd'] },
  { n: 12, level: 4, title: 'Consegna e POD', description: 'Sdoganamento import e verifica firma POD con AI Vision.', actors: ['vision'], requiredDocs: [['pod']], requiredFields: ['ata'] },

  { n: 13, level: 5, title: 'Fatture passive', description: 'Estrazione voci da fatture vettori e dogana, confronto con il preventivo e controllo aggiuntivo prima della chiusura.', actors: ['llm', 'db', 'human'], requiredDocs: [['fattura_passiva']], requiredFields: ['fatture_verificate'] },
  { n: 14, level: 5, title: 'Fattura attiva', description: 'Addebito extra (soste, demurrage/detention) e giustificativi per il cliente.', actors: ['db', 'llm'], requiredDocs: [['fattura_attiva']] },
  { n: 15, level: 5, title: 'Profit & Loss', description: 'Calcolo margine netto, indicizzazione fascicolo e chiusura pratica.', actors: ['db'] },
];

export const ACTOR_LABELS: Record<Actor, string> = {
  db: 'Database',
  llm: 'LLM',
  vision: 'Vision',
  api: 'API esterne',
  human: 'Operatore',
};

export function stepsOfLevel(level: number): Step[] {
  return STEPS.filter((s) => s.level === level);
}

export function getStep(n: number): Step {
  const s = STEPS.find((x) => x.n === n);
  if (!s) throw new Error(`Step ${n} inesistente`);
  return s;
}

export interface GateContext {
  completedSteps: number[];
  documents: { tipo: DocType }[];
  fields: Partial<Record<PraticaField, unknown>>;
}

export interface Blocker {
  kind: 'previous_step' | 'document' | 'field';
  message: string;
  ref?: string;
}

const FIELD_LABELS: Record<PraticaField, string> = {
  cliente: 'Cliente',
  modalita: 'Modalità di trasporto',
  incoterm: 'Incoterm',
  origine: 'Origine',
  destinazione: 'Destinazione',
  peso_kg: 'Peso lordo',
  numero_file: 'Numero file',
  booking_ref: 'Riferimento booking',
  etd: 'ETD',
  atd: 'ATD',
  ata: 'ATA',
  fatture_verificate: 'Controllo fatture passive',
};

function isFilled(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (typeof v === 'number') return Number.isFinite(v) && v > 0;
  return true;
}

/** Restituisce i motivi per cui lo step non può essere chiuso (vuoto = si può chiudere). */
export function stepBlockers(stepN: number, ctx: GateContext): Blocker[] {
  const step = getStep(stepN);
  const blockers: Blocker[] = [];
  if (stepN > 1 && !ctx.completedSteps.includes(stepN - 1)) {
    blockers.push({ kind: 'previous_step', message: `Completa prima lo step ${stepN - 1} (${getStep(stepN - 1).title})`, ref: String(stepN - 1) });
  }
  const docTypes = new Set(ctx.documents.map((d) => d.tipo));
  for (const group of step.requiredDocs ?? []) {
    if (!group.some((t) => docTypes.has(t))) {
      blockers.push({ kind: 'document', message: `Allega ${group.map((t) => DOC_LABELS[t]).join(' o ')}`, ref: group[0] });
    }
  }
  for (const f of step.requiredFields ?? []) {
    if (!isFilled(ctx.fields[f])) blockers.push({ kind: 'field', message: f === 'fatture_verificate' ? 'Esegui il controllo delle fatture passive' : `Compila ${FIELD_LABELS[f]}`, ref: f });
  }
  return blockers;
}

/** Livello corrente = livello del primo step non completato (6 = pratica chiusa). */
export function currentLevel(completedSteps: number[]): number {
  const next = STEPS.find((s) => !completedSteps.includes(s.n));
  return next ? next.level : 6;
}

export function nextStep(completedSteps: number[]): Step | undefined {
  return STEPS.find((s) => !completedSteps.includes(s.n));
}

export function progress(completedSteps: number[]): number {
  return Math.round((completedSteps.filter((n) => n >= 1 && n <= 15).length / STEPS.length) * 100);
}
