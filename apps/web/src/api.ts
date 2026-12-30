import { t } from './i18n';
import type { DatiTracking } from '@cargonova/core';
import type { Agente, InfoAgente, Macro, Proposta, QuotazioneAgente, RigaConfronto, SceltaAgenti, TransportMode, Azienda, VoceStorico, Blocker, EsitoFatture, Automazione, OffertaDati, OffertaNolo, CarrierQuote, CostLine, Draft, LevelDef, ProviderInfo, QuoteInput, QuoteResult, RfqExtraction, TaskRouting } from './types';

export class ApiError extends Error {
  constructor(message: string, public status: number, public data: any) {
    super(message);
  }
}

function headers(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h['content-type'] = 'application/json';
  return h;
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method,
    headers: headers(!isForm && body !== undefined),
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('cn:unauthorized'));
  if (!res.ok) throw new ApiError(data.error ?? t('Errore {0}', res.status), res.status, data);
  return data as T;
}

export interface Utente {
  id: string;
  email: string;
  nome: string;
  ruolo: 'admin' | 'operatore';
  attivo: boolean;
  cambioPassword: boolean;
  ultimoAccesso: string | null;
  createdAt: string;
}

export interface Pratica {
  id: string;
  numeroFile: string | null;
  clienteId: string | null;
  stato: 'bozza' | 'attiva' | 'chiusa' | 'persa';
  livello: number;
  clienteNome: string | null;
  clienteAzienda: string | null;
  clienteEmail: string | null;
  modalita: string | null;
  direzione: 'import' | 'export' | null;
  incoterm: string | null;
  origine: RfqExtraction['origin'] | null;
  destinazione: RfqExtraction['destination'] | null;
  merce: RfqExtraction['cargo'] | null;
  pesoKg: number | null;
  cbm: number | null;
  adr: boolean;
  vettore: string | null;
  bookingRef: string | null;
  volo: string | null;
  awb: string | null;
  nave: string | null;
  mmsi: string | null;
  preventivo: QuoteInput | null;
  fattureVerificateAt: string | null;
  fattureVerificateDa: string | null;
  etd: string | null;
  atd: string | null;
  eta: string | null;
  ata: string | null;
  valuta: string;
  totaleOfferta: number | null;
  rfq: RfqExtraction | null;
  origineRichiesta: string;
  note: string | null;
  cargowiseId: string | null;
  createdAt: string;
  updatedAt: string;
  stepCompletati?: number;
  costoPreventivo?: number | null;
  costoConsuntivo?: number | null;
}

export interface StepRow {
  id: string;
  step: number;
  stato: 'da_fare' | 'completato';
  completatoAt: string | null;
  completatoDa: string | null;
  alertAi: { severity: string; message: string }[] | null;
}

export interface Documento {
  id: string;
  tipo: string;
  nomeFile: string;
  mime: string | null;
  dimensione: number | null;
  storageKey: string | null;
  estratto: Record<string, any> | null;
  estrattoDa: string | null;
  fonte: 'cargowise' | null;
  cargowiseRef: string | null;
  createdAt: string;
}

export interface EventoCargoWise {
  id: string;
  direzione: 'in' | 'out';
  evento: string;
  messaggio: string;
  simulato: boolean;
  createdAt: string;
}

export interface Voce {
  id: string;
  tipo: 'costo' | 'ricavo';
  fase: 'preventivo' | 'consuntivo';
  codice: string | null;
  descrizione: string;
  categoria: string;
  importo: number;
  valuta: string;
  importoPratica: number;
  fornitore: string | null;
  numeroDocumento: string | null;
  fonte: string;
  extra: boolean;
}

export interface Offerta {
  id: string;
  praticaId: string;
  numero: string;
  revisione: number;
  stato: 'generata' | 'accettata' | 'superata';
  dati: OffertaDati;
  costo: number;
  margine: number;
  totale: number;
  valuta: string;
  validaFino: string;
  accettataAt: string | null;
  accettataDa: string | null;
  accettataVia: 'link' | 'operatore' | null;
  creataDa: string | null;
  createdAt: string;
}

export interface Notifica {
  id: string;
  praticaId: string;
  dati: OffertaDati;
  accettataDa: string | null;
  accettataAt: string | null;
}

export interface Cambi {
  base: string;
  rates: Record<string, number>;
  fonte: 'XE' | 'BCE' | 'manuale' | 'esempio';
  data: string | null;
  lettiAt: string | null;
}

export interface PraticaFull {
  pratica: Pratica;
  steps: StepRow[];
  documenti: Documento[];
  voci: Voce[];
  blockers: Record<number, Blocker[]>;
  offerte: Offerta[];
  eventi: EventoCargoWise[];
  checkFatture: EsitoFatture[];
  pl: {
    preventivo: { costi: number; ricavi: number; margine: number };
    consuntivo: { costi: number; ricavi: number; margine: number };
    scostamentoCosti: number | null;
  };
}

export interface Dashboard {
  macro: Record<Macro, number>;
  livelli: (LevelDef & { pratiche: number; steps: number[] })[];
  stati: Record<string, number>;
  attenzione: {
    praticaId: string;
    numeroFile: string | null;
    cliente: string | null;
    origine: Pratica['origine'];
    destinazione: Pratica['destinazione'];
    modalita: string | null;
    adr: boolean;
    step: { n: number; title: string };
    motivo: string | null;
    bloccata: boolean;
  }[];
  agenda: {
    praticaId: string;
    numeroFile: string | null;
    cliente: string | null;
    tipo: 'partenza' | 'arrivo';
    data: string;
    origine: Pratica['origine'];
    destinazione: Pratica['destinazione'];
    modalita: string | null;
    vettore: string | null;
  }[];
  kpi: {
    attive: number;
    inQuotazione: number;
    inViaggio: number;
    arrivi: number;
    tempoRispostaRfqOre: number | null;
    winRate: number | null;
    marginePreventivato: number;
    emailDaGestire: number;
    chiamateLlm24h: number;
    tokenLlm24h: number;
  };
}

export interface InboxMail {
  id: string;
  messageId: string;
  mittente: string | null;
  oggetto: string | null;
  corpo: string | null;
  ricevutaAt: string | null;
  stato: 'nuova' | 'in_corso' | 'elaborata' | 'ignorata' | 'errore';
  direzione: 'import' | 'export' | null;
  classificazione: 'quotazione_agente' | 'rfq_cliente' | 'altro' | null;
  praticaId: string | null;
  clienteId: string | null;
  clienteNome?: string | null;
  /** Il mittente è un agente in anagrafica */
  agenteId?: string | null;
  agenteNome?: string | null;
  esito: string | null;
}

export interface Cliente {
  id: string;
  nome: string;
  telefono: string | null;
  indirizzo: string | null;
  piva: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClienteRiga extends Cliente {
  email: string | null;
  pratiche: number;
  aperte: number;
  mail: number;
  ultima: string;
  /** Offerte accettate, per valuta */
  valore: Record<string, number>;
}

export interface ClienteScheda {
  cliente: Cliente;
  contatti: { id: string; email: string; nome: string | null }[];
  mail: InboxMail[];
  valore: Record<string, number>;
  offerte: { emesse: number; accettate: number };
  storico: VoceStorico[];
}

export interface RichiestaAgente {
  id: string;
  agenteId: string | null;
  agenteNome: string;
  email: string;
  codice: string;
  modalita: TransportMode;
  stato: 'in_invio' | 'errore' | 'inviata' | 'risposta' | 'scaduta';
  inviataAt: string | null;
  scadenza: string;
  rispostaAt: string | null;
  quotazione: QuotazioneAgente | null;
  nota: string | null;
}

export type AgenteRiga = Agente & { richieste: number; risposte: number; ultima: string | null };
export interface AgenteScheda {
  agente: Agente;
  /** null: sito non ancora cercato */
  info: InfoAgente | null;
  richieste: (RichiestaAgente & { praticaId: string; costo: number | null; valuta: string | null; createdAt: string; numeroFile: string | null; origine: { city: string | null } | null; destinazione: { city: string | null } | null })[];
  mail: InboxMail[];
}

export interface SchedaNoli {
  scelta: SceltaAgenti;
  /** Dati della pratica necessari per scrivere agli agenti */
  manca: string[];
  firma: string;
  gmail: boolean;
  richieste: RichiestaAgente[];
  proposte: Proposta[];
  confronto: RigaConfronto[];
  errori: string[];
  valuta: string;
}

export interface Settings {
  llm_routing: TaskRouting;
  pricing: { quoteCurrency: string; fx: Record<string, number>; marginPct: number; marginFixed: number; fxMarkupPct: number; zrh: { transpedDoganaChf: number; speseImportZrhChf: number; taxZrhChf: number } };
  gmail: {
    configured: boolean;
    caselle: ('generale' | 'import' | 'export')[];
    /** L'app è registrata su Google: si può collegare un account */
    credenziali: boolean;
    ritorno: string;
    account: { email: string; collegatoAt: string; ultimoControllo: string | null; errore: string | null } | null;
    automazione: Automazione;
    /** L'AI valuta anche le mail dubbie di chi non è in anagrafica */
    valutaTutti: boolean;
  };
  connettori: { noli: 'simulato' | 'off'; cargowise: 'simulato' | 'off'; vettori: { id: string; nome: string }[]; /** Chiavi presenti: il valore non lascia il server */ tracking: { adsb: boolean; ais: boolean }; credenziali: Credenziali };
}

/** Password, chiavi e segreti: si sa solo se ci sono */
export interface Credenziali {
  cifrate: boolean;
  cargowise: { url: string; utente: string; password: boolean; enterprise: string; server: string; company: string } | null;
  vettori: { id: string; nome: string; url: string; chiave: boolean; segreto: boolean }[];
}

export type TaskRun<T> =
  | { clientSide: true; model: string }
  | { clientSide: false; data: T; provider: string; model: string; fallback: boolean; latencyMs: number };

export const api = {
  authStatus: () => req<{ setupRequired: boolean }>('GET', '/auth/status'),
  me: () => req<{ utente: Utente }>('GET', '/auth/me'),
  login: (email: string, password: string) => req<{ utente: Utente }>('POST', '/auth/login', { email, password }),
  logout: () => req<{ ok: true }>('POST', '/auth/logout'),
  setup: (b: { nome: string; email: string; password: string }) => req<{ utente: Utente }>('POST', '/auth/setup', b),
  changePassword: (attuale: string, nuova: string) => req<{ ok: true }>('POST', '/auth/password', { attuale, nuova }),
  utenti: () => req<Utente[]>('GET', '/utenti'),
  createUtente: (b: { nome: string; email: string; ruolo: Utente['ruolo']; password: string }) => req<Utente>('POST', '/utenti', b),
  updateUtente: (id: string, b: Partial<Utente> & { password?: string }) => req<Utente>('PATCH', `/utenti/${id}`, b),
  dashboard: (macro = '') => req<Dashboard>('GET', `/dashboard${macro ? `?macro=${macro}` : ''}`),
  pratiche: (q: Record<string, string> = {}) => req<Pratica[]>('GET', `/pratiche?${new URLSearchParams(q)}`),
  pratica: (id: string) => req<PraticaFull>('GET', `/pratiche/${id}`),
  createPratica: (body: { rfq?: RfqExtraction; rfqText?: string; origine?: string }) => req<{ id: string }>('POST', '/pratiche', body),
  updatePratica: (id: string, body: Partial<Pratica>) => req<PraticaFull>('PATCH', `/pratiche/${id}`, body),
  deletePratica: (id: string) => req<{ ok: true }>('DELETE', `/pratiche/${id}`),
  apriPratica: (id: string, b: { riferimento?: string; note?: string }) => req<PraticaFull>('POST', `/pratiche/${id}/apri`, b),
  completeStep: (id: string, n: number) => req<PraticaFull>('POST', `/pratiche/${id}/steps/${n}/complete`),
  reopenStep: (id: string, n: number) => req<PraticaFull>('POST', `/pratiche/${id}/steps/${n}/reopen`),
  upload: (id: string, file: File, tipo: string, estrai: boolean) => {
    const fd = new FormData();
    fd.set('file', file);
    fd.set('tipo', tipo);
    if (estrai) fd.set('estrai', '1');
    return req<{ documento: Documento; note?: string }>('POST', `/pratiche/${id}/documenti`, fd);
  },
  deleteDocumento: (id: string) => req<{ ok: true }>('DELETE', `/documenti/${id}`),
  addVoce: (id: string, v: Partial<Voce>) => req<PraticaFull>('POST', `/pratiche/${id}/voci`, v),
  deleteVoce: (id: string) => req<{ ok: true }>('DELETE', `/voci/${id}`),
  savePreventivo: (id: string, input: QuoteInput) => req<{ quote: QuoteResult; pratica: PraticaFull }>('POST', `/pratiche/${id}/preventivo`, input),
  noli: (b: { mode: string; grossKg: number; cbm: number; origine?: string | null; destinazione?: string | null }) => req<{ offerte: OffertaNolo[]; simulati: boolean; errori: string[] }>('POST', '/quote/noli', b),
  schedaNoli: (id: string, mode: string) => req<SchedaNoli>('GET', `/pratiche/${id}/noli${mode ? `?mode=${mode}` : ''}`),
  chiediNoli: (id: string, b: { mode: string; scadenza: string; via: 'gmail' | 'manuale'; messaggi: { agenteId: string; oggetto: string; corpo: string }[] }) => req<{ inviate: number; errori: string[] }>('POST', `/pratiche/${id}/noli/richieste`, b),
  usaQuotazione: (id: string, b: { id: string; mode: string }) => req<PraticaFull>('POST', `/pratiche/${id}/noli/usa`, b),
  agenti: () => req<{ agenti: AgenteRiga[]; scelta: SceltaAgenti }>('GET', '/agenti'),
  agente: (id: string) => req<AgenteScheda>('GET', `/agenti/${id}`),
  salvaAgente: (a: Omit<Agente, 'id'>, id?: string) => req<{ id: string }>(id ? 'PUT' : 'POST', `/agenti${id ? `/${id}` : ''}`, a),
  ignoraProposte: (id: string, voci: string[]) => req<{ ok: true }>('POST', `/agenti/${id}/ignora`, { voci }),
  cercaInfoAgente: (id: string, sito?: string) => req<InfoAgente>('POST', `/agenti/${id}/info`, { sito }),
  eliminaAgente: (id: string) => req<{ ok: true }>('DELETE', `/agenti/${id}`),
  cargowiseRicevi: (id: string) => req<{ messaggio: string; pratica: PraticaFull }>('POST', `/pratiche/${id}/cargowise/ricevi`),
  cargowiseInvia: (id: string) => req<{ messaggio: string; pratica: PraticaFull }>('POST', `/pratiche/${id}/cargowise/invia`),
  cargowiseAzzera: (id: string) => req<{ messaggio: string; pratica: PraticaFull }>('DELETE', `/pratiche/${id}/cargowise/simulazione`),
  tracking: (id: string, aggiorna = false) => req<DatiTracking>(aggiorna ? 'POST' : 'GET', `/pratiche/${id}/tracking`),
  verificaFatture: (id: string) => req<PraticaFull>('POST', `/pratiche/${id}/verifica-fatture`),
  creaOfferta: (id: string, b: { validaFino?: string; transitTime?: string; note?: string }) => req<{ offertaId: string; pratica: PraticaFull }>('POST', `/pratiche/${id}/offerte`, b),
  accettaOfferta: (id: string) => req<PraticaFull>('POST', `/offerte/${id}/accetta`),
  bozzaGmail: (id: string, b: { to: string; subject: string; body: string; pdf: string; nomeFile: string }) => req<{ ok: true; casella: string }>('POST', `/offerte/${id}/bozza-gmail`, b),
  notifiche: () => req<Notifica[]>('GET', '/notifiche'),
  notificaVista: (id: string) => req<{ ok: true }>('POST', `/notifiche/${id}/vista`),
  azienda: () => req<Azienda>('GET', '/azienda'),
  salvaAzienda: (a: Azienda) => req<Azienda>('PUT', '/azienda', a),
  fx: (base: string, aggiorna = false) => req<Cambi>('GET', `/fx?base=${base}${aggiorna ? '&aggiorna=1' : ''}`),
  bozza: (id: string, kind: string) => req<TaskRun<Draft>>('POST', `/pratiche/${id}/bozza`, { kind }),
  crossCheck: (id: string) => req<TaskRun<any>>('POST', `/pratiche/${id}/cross-check`),
  parseRfq: (text: string) => req<TaskRun<RfqExtraction>>('POST', '/rfq/parse', { text }),
  parseCarrier: (text: string, grossKg?: number, cbm?: number) =>
    req<TaskRun<CarrierQuote> & { lines?: CostLine[]; chargeableKg?: number; mode?: string }>('POST', '/quote/carrier-parse', { text, grossKg, cbm }),
  clienti: (q = '') => req<{ clienti: ClienteRiga[]; daCollegare: boolean }>('GET', `/clienti${q ? `?${new URLSearchParams({ q })}` : ''}`),
  allineaClienti: () => req<{ restano: boolean }>('POST', '/clienti/allinea'),
  cliente: (id: string) => req<ClienteScheda>('GET', `/clienti/${id}`),
  updateCliente: (id: string, b: Partial<Cliente>) => req<{ ok: true }>('PATCH', `/clienti/${id}`, b),
  addContatto: (id: string, b: { email: string; nome?: string }) => req<{ ok: true }>('POST', `/clienti/${id}/contatti`, b),
  deleteContatto: (id: string, contatto: string) => req<{ ok: true }>('DELETE', `/clienti/${id}/contatti/${contatto}`),
  unisciCliente: (id: string, con: string) => req<{ id: string }>('POST', `/clienti/${id}/unisci`, { con }),
  settings: () => req<Settings>('GET', '/settings'),
  saveSetting: (key: string, value: unknown) => req<{ ok: true }>('PUT', `/settings/${key}`, value),
  salvaCargoWise: (b: Record<string, string | undefined>) => req<Credenziali>('PUT', '/credenziali/cargowise', b),
  togliCargoWise: () => req<Credenziali>('DELETE', '/credenziali/cargowise'),
  provaCargoWise: () => req<{ ok: boolean; messaggio: string }>('POST', '/credenziali/cargowise/prova'),
  salvaVettore: (b: Record<string, string | undefined>, id?: string) => req<Credenziali>(id ? 'PUT' : 'POST', `/credenziali/vettori${id ? `/${id}` : ''}`, b),
  togliVettore: (id: string) => req<Credenziali>('DELETE', `/credenziali/vettori/${id}`),
  models: (provider: string) => req<{ live: boolean; models: { id: string; label: string }[]; error?: string }>('GET', `/llm/models/${provider}`),
  providers: () => req<(ProviderInfo & { configured: boolean })[]>('GET', '/llm/providers'),
  testLlm: (provider: string, model: string) => req<{ ok: boolean; text?: string; latencyMs?: number; error?: string }>('POST', '/llm/test', { provider, model }),
  usage: () => req<any[]>('GET', '/llm/usage'),
  inbox: () => req<InboxMail[]>('GET', '/inbox'),
  addInbox: (body: { mittente?: string; oggetto?: string; corpo: string; direzione?: 'import' | 'export' | null }) => req<InboxMail>('POST', '/inbox', body),
  pollInbox: () => req<{ lette: number; nuove: number; restano: boolean; errori?: string[] }>('POST', '/inbox/poll'),
  /** Avvia le procedure per la prossima mail in attesa */
  prossimaMail: () => req<{ esito?: string; restano: number }>('POST', '/inbox/prossima'),
  avviaMail: (id: string) => req<{ praticaId?: string; esito: string; clientSide?: true }>('POST', `/inbox/${id}/avvia`),
  scollegaGmail: () => req<{ ok: true }>('DELETE', '/gmail'),
};
