/**
 * Modelli locali (Ollama, llama.cpp, vLLM, LM Studio) chiamati direttamente dal browser.
 * Il server cloud non può raggiungere il tuo PC: per questo i compiti assegnati al provider
 * "local" vengono eseguiti qui, con la stessa libreria @cargonova/core usata dal Worker.
 *
 * Ollama: avviare con OLLAMA_ORIGINS=<origine della PWA> perché accetti richieste dal browser.
 */
import { t } from './i18n';
import { extractRfq, extractCarrierQuote, type ProviderConfig } from '@cargonova/core';

export const LOCAL_DEFAULT_URL = 'http://localhost:11434/v1';

export function localBaseUrl() {
  return localStorage.getItem('cn.localUrl') || LOCAL_DEFAULT_URL;
}

export function localCfg(model: string): ProviderConfig {
  return { provider: 'local', model, baseUrl: localBaseUrl() };
}

export async function listLocalModels(baseUrl = localBaseUrl()): Promise<string[]> {
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/models`);
  if (!res.ok) throw new Error(t('Il server locale ha risposto {0}', res.status));
  const data = (await res.json()) as { data?: { id: string }[] };
  return (data.data ?? []).map((m) => m.id);
}

export const runLocal = {
  rfq: (model: string, text: string) => extractRfq(localCfg(model), text),
  carrier: (model: string, text: string) => extractCarrierQuote(localCfg(model), text),
};
