import type { Blocker, CarrierQuote, CostLine, Draft, LevelDef, ProviderInfo, QuoteInput, QuoteResult, RfqExtraction, TaskRouting } from './types';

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
  if (!res.ok) throw new ApiError(data.error ?? `Errore ${res.status}`, res.status, data);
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
  stato: 'bozza' | 'attiva' | 'chiusa' | 'persa';
  livello: number;
  clienteNome: string | null;
  clienteAzienda: string | null;
  clienteEmail: string | null;
  modalita: string | null;
  incoterm: string | null;
  origine: RfqExtraction['origin'] | null;
  destinazione: RfqExtraction['destination'] | null;
  merce: RfqExtraction['cargo'] | null;
  pesoKg: number | null;
  cbm: number | null;
  adr: boolean;
  vettore: string | null;
  bookingRef: string | null;
  etd: string | null;
  atd: string | null;
  eta: string | null;
  ata: string | null;
  valuta: string;
  totaleOfferta: number | null;
  rfq: RfqExtraction | null;
  origineRichiesta: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  stepCompletati?: number;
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
  fonte: string;
  extra: boolean;
}

export interface PraticaFull {
  pratica: Pratica;
  steps: StepRow[];
  documenti: Documento[];
  voci: Voce[];
  blockers: Record<number, Blocker[]>;
  pl: {
    preventivo: { costi: number; ricavi: number; margine: number };
    consuntivo: { costi: number; ricavi: number; margine: number };
    scostamentoCosti: number | null;
  };
}

export interface Dashboard {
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
  stato: 'nuova' | 'elaborata' | 'ignorata' | 'errore';
  classificazione: 'quotazione_agente' | 'rfq_cliente' | 'altro' | null;
  praticaId: string | null;
}

export interface Settings {
  llm_routing: TaskRouting;
  pricing: { quoteCurrency: string; fx: Record<string, number>; marginPct: number; zrh: { transpedDoganaChf: number; speseImportZrhChf: number; taxZrhChf: number } };
  gmail: { configured: boolean };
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
  dashboard: () => req<Dashboard>('GET', '/dashboard'),
  pratiche: (q: Record<string, string> = {}) => req<Pratica[]>('GET', `/pratiche?${new URLSearchParams(q)}`),
  pratica: (id: string) => req<PraticaFull>('GET', `/pratiche/${id}`),
  createPratica: (body: { rfq?: RfqExtraction; rfqText?: string; origine?: string }) => req<{ id: string }>('POST', '/pratiche', body),
  updatePratica: (id: string, body: Partial<Pratica>) => req<PraticaFull>('PATCH', `/pratiche/${id}`, body),
  deletePratica: (id: string) => req<{ ok: true }>('DELETE', `/pratiche/${id}`),
  numeroFile: (id: string) => req<PraticaFull>('POST', `/pratiche/${id}/numero-file`),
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
  bozza: (id: string, kind: string) => req<TaskRun<Draft>>('POST', `/pratiche/${id}/bozza`, { kind }),
  crossCheck: (id: string) => req<TaskRun<any>>('POST', `/pratiche/${id}/cross-check`),
  parseRfq: (text: string) => req<TaskRun<RfqExtraction>>('POST', '/rfq/parse', { text }),
  parseCarrier: (text: string, grossKg?: number, cbm?: number) =>
    req<TaskRun<CarrierQuote> & { lines?: CostLine[]; chargeableKg?: number; mode?: string }>('POST', '/quote/carrier-parse', { text, grossKg, cbm }),
  settings: () => req<Settings>('GET', '/settings'),
  saveSetting: (key: string, value: unknown) => req<{ ok: true }>('PUT', `/settings/${key}`, value),
  models: (provider: string) => req<{ live: boolean; models: { id: string; label: string }[]; error?: string }>('GET', `/llm/models/${provider}`),
  providers: () => req<(ProviderInfo & { configured: boolean })[]>('GET', '/llm/providers'),
  testLlm: (provider: string, model: string) => req<{ ok: boolean; text?: string; latencyMs?: number; error?: string }>('POST', '/llm/test', { provider, model }),
  usage: () => req<any[]>('GET', '/llm/usage'),
  inbox: () => req<InboxMail[]>('GET', '/inbox'),
  addInbox: (body: { mittente?: string; oggetto?: string; corpo: string }) => req<InboxMail>('POST', '/inbox', body),
  pollInbox: () => req<{ lette: number; nuove: number }>('POST', '/inbox/poll'),
  convertInbox: (id: string) => req<{ id: string } | { clientSide: true }>('POST', `/inbox/${id}/convert`),
};
