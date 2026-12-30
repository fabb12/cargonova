import type { ProviderId } from './types';

export interface ModelInfo {
  id: string;
  label: string;
  tier: 'top' | 'bilanciato' | 'veloce';
  pdf: boolean; // accetta PDF nativi
  vision: boolean;
}

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  runsIn: 'server' | 'browser';
  secretName?: string;
  models: ModelInfo[];
  note: string;
}

/**
 * Catalogo modelli aggiornato a dicembre 2026. È solo un suggerimento:
 * nelle impostazioni si può scrivere qualsiasi ID modello del provider.
 */
export const PROVIDERS: ProviderInfo[] = [
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    runsIn: 'server',
    secretName: 'ANTHROPIC_API_KEY',
    note: 'PDF e immagini nativi. Output strutturato tramite tool forzato.',
    models: [
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', tier: 'top', pdf: true, vision: true },
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', tier: 'bilanciato', pdf: true, vision: true },
      { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', tier: 'veloce', pdf: true, vision: true },
    ],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    runsIn: 'server',
    secretName: 'OPENAI_API_KEY',
    note: 'Output strutturato con JSON Schema. PDF come file allegato.',
    models: [
      { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra', tier: 'top', pdf: true, vision: true },
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', tier: 'bilanciato', pdf: true, vision: true },
      { id: 'gpt-6-luna', label: 'GPT-6 Luna', tier: 'veloce', pdf: true, vision: true },
    ],
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    runsIn: 'server',
    secretName: 'GEMINI_API_KEY',
    note: 'PDF e immagini inline, responseJsonSchema.',
    models: [
      { id: 'gemini-4-argon', label: 'Gemini 4 Argon', tier: 'top', pdf: true, vision: true },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', tier: 'bilanciato', pdf: true, vision: true },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', tier: 'veloce', pdf: true, vision: true },
    ],
  },
  {
    id: 'local',
    label: 'Modello locale',
    runsIn: 'browser',
    note: 'Ollama, llama.cpp server, vLLM o LM Studio sul tuo PC (endpoint OpenAI-compatibile). La PWA lo chiama direttamente: i dati non escono dalla rete locale. I PDF vanno convertiti in testo.',
    models: [
      { id: 'qwen3:14b', label: 'Qwen 3 14B', tier: 'bilanciato', pdf: false, vision: false },
      { id: 'gemma3:27b', label: 'Gemma 3 27B', tier: 'top', pdf: false, vision: true },
      { id: 'llama3.3:70b', label: 'Llama 3.3 70B', tier: 'top', pdf: false, vision: false },
    ],
  },
  {
    id: 'demo',
    label: 'Demo (senza chiavi)',
    runsIn: 'server',
    note: 'Parser deterministico a regole (eredità v1) per provare il flusso senza API key.',
    models: [{ id: 'regole-v1', label: 'Parser a regole', tier: 'veloce', pdf: false, vision: false }],
  },
];

export type TaskId = 'rfq_extraction' | 'carrier_quote' | 'document_extraction' | 'cross_check' | 'drafting' | 'pod_vision' | 'agent_profile';

export const TASKS: { id: TaskId; label: string; steps: number[]; hint: string }[] = [
  { id: 'rfq_extraction', label: 'Lettura richieste cliente (RFQ)', steps: [1], hint: 'Volume alto: un modello veloce basta.' },
  { id: 'carrier_quote', label: 'Lettura quotazioni agenti e listini', steps: [2], hint: 'Tabelle e valute: serve precisione.' },
  { id: 'document_extraction', label: 'Lettura documenti (fatture, booking, B/L)', steps: [5, 7, 13], hint: 'PDF nativi: Claude, GPT o Gemini.' },
  { id: 'cross_check', label: 'Controllo incrociato documenti', steps: [8], hint: 'Ragionamento: modello top.' },
  { id: 'drafting', label: 'Bozze email (offerte, pick-up, pre-alert)', steps: [3, 6, 10], hint: 'Ottimo anche un modello locale.' },
  { id: 'pod_vision', label: 'Verifica POD (immagine)', steps: [12], hint: 'Serve un modello vision.' },
  { id: 'agent_profile', label: 'Informazioni sugli agenti dal loro sito', steps: [2], hint: 'Una lettura per agente: basta un modello veloce.' },
];

export type TaskRouting = Record<TaskId, { provider: ProviderId; model: string }>;

export const DEFAULT_ROUTING: TaskRouting = {
  rfq_extraction: { provider: 'anthropic', model: 'claude-haiku-5-5' },
  carrier_quote: { provider: 'anthropic', model: 'claude-sonnet-5-5' },
  document_extraction: { provider: 'anthropic', model: 'claude-sonnet-5-5' },
  cross_check: { provider: 'anthropic', model: 'claude-sonnet-5-5' },
  drafting: { provider: 'anthropic', model: 'claude-haiku-5-5' },
  pod_vision: { provider: 'gemini', model: 'gemini-3.8-flash' },
  agent_profile: { provider: 'anthropic', model: 'claude-haiku-5-5' },
};

/**
 * Se manca la chiave del provider scelto passa a un altro provider con la chiave, con un modello
 * dello stesso livello. undefined: nessuna chiave disponibile.
 */
export function rottaConChiave(route: { provider: ProviderId; model: string }, attivo: (p: ProviderId) => boolean): { provider: ProviderId; model: string } | undefined {
  if (attivo(route.provider)) return route;
  const altro = PROVIDERS.find((p) => p.secretName && attivo(p.id));
  if (!altro) return undefined;
  const tier = PROVIDERS.find((p) => p.id === route.provider)?.models.find((m) => m.id === route.model)?.tier ?? 'bilanciato';
  return { provider: altro.id, model: (altro.models.find((m) => m.tier === tier) ?? altro.models[0]).id };
}
