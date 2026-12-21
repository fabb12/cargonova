/**
 * Adattatori LLM basati solo su fetch: girano identici in un Cloudflare Worker,
 * in Node e nel browser (per i modelli locali).
 */
import { LlmError, type LlmRequest, type LlmResponse, type Part, type ProviderConfig } from './types';
import { demoComplete } from './demo';

/** fetch con un nuovo tentativo quando il provider è momentaneamente sovraccarico (429, 500, 502, 503, 529). */
function withRetry(f: typeof fetch): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    let res = await f(input, init);
    for (let attempt = 1; attempt <= 2 && [429, 500, 502, 503, 529].includes(res.status); attempt++) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 800 * attempt;
      await new Promise((r) => setTimeout(r, Math.min(wait, 4000)));
      res = await f(input, init);
    }
    return res;
  }) as typeof fetch;
}

export async function complete(cfg: ProviderConfig, req: LlmRequest): Promise<LlmResponse> {
  const started = Date.now();
  const f = withRetry(cfg.fetch ?? fetch);
  let out: Omit<LlmResponse, 'latencyMs' | 'provider' | 'model'>;
  switch (cfg.provider) {
    case 'anthropic':
      out = await anthropic(cfg, req, f);
      break;
    case 'openai':
      out = await openaiCompatible(cfg, req, f, 'https://api.openai.com/v1', true);
      break;
    case 'local':
      out = await openaiCompatible(cfg, req, f, cfg.baseUrl ?? 'http://localhost:11434/v1', false);
      break;
    case 'gemini':
      out = await gemini(cfg, req, f);
      break;
    case 'demo':
      out = demoComplete(req);
      break;
    default:
      throw new LlmError(`Provider sconosciuto: ${cfg.provider}`, cfg.provider);
  }
  return { ...out, provider: cfg.provider, model: cfg.model, latencyMs: Date.now() - started };
}

function requireKey(cfg: ProviderConfig): string {
  if (!cfg.apiKey) throw new LlmError(`Chiave API mancante per ${cfg.provider}`, cfg.provider, 401);
  return cfg.apiKey;
}

async function readError(res: Response, provider: ProviderConfig['provider']): Promise<never> {
  const detail = await res.text().catch(() => '');
  throw new LlmError(`${provider} ha risposto ${res.status}`, provider, res.status, detail.slice(0, 2000));
}

function parseJsonLoose(text: string): unknown {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {
    const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenced) return JSON.parse(fenced[1]);
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(t.slice(start, end + 1));
    throw new Error('Risposta non in formato JSON');
  }
}

/* ------------------------------- Anthropic -------------------------------- */

/** Modelli che hanno rifiutato tool_choice forzato in questa istanza: si evita il primo tentativo a vuoto. */
const NO_FORCED_TOOL = new Set<string>();

function relaxToolChoice(body: Record<string, unknown>, toolName: string) {
  body.tool_choice = { type: 'auto' };
  body.system = `${body.system}\n\nRispondi esclusivamente chiamando lo strumento "${toolName}" con il risultato completo.`;
}

async function anthropic(cfg: ProviderConfig, req: LlmRequest, f: typeof fetch) {
  const content = req.user.map((p) => {
    if (p.type === 'text') return { type: 'text', text: p.text };
    if (p.mediaType === 'application/pdf') return { type: 'document', source: { type: 'base64', media_type: p.mediaType, data: p.data }, title: p.name };
    return { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } };
  });
  const body: Record<string, unknown> = {
    model: cfg.model,
    max_tokens: req.maxTokens ?? 4096,
    system: req.system,
    messages: [{ role: 'user', content }],
  };
  const toolName = req.schemaName ?? 'risultato';
  if (req.schema) {
    body.tools = [{ name: toolName, description: 'Restituisci il risultato strutturato.', input_schema: req.schema }];
    body.tool_choice = { type: 'tool', name: toolName };
  }
  const send = () =>
    f('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': requireKey(cfg), 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(body),
    });
  if (req.schema && NO_FORCED_TOOL.has(cfg.model)) relaxToolChoice(body, toolName);
  let res = await send();
  // Alcuni modelli (es. con ragionamento sempre attivo) non accettano lo strumento forzato:
  // si riprova lasciando scegliere al modello, con l'istruzione di usare lo strumento.
  if (res.status === 400 && req.schema) {
    const detail = await res.clone().text();
    if (/tool_choice/i.test(detail)) {
      NO_FORCED_TOOL.add(cfg.model);
      relaxToolChoice(body, toolName);
      res = await send();
    }
  }
  if (!res.ok) await readError(res, 'anthropic');
  const data = (await res.json()) as {
    content: { type: string; text?: string; input?: unknown }[];
    usage?: { input_tokens: number; output_tokens: number };
  };
  const tool = data.content.find((c) => c.type === 'tool_use');
  const text = data.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  let json: unknown = tool?.input;
  if (!json && req.schema && text) {
    try {
      json = parseJsonLoose(text);
    } catch {
      /* lo validerà il chiamante */
    }
  }
  return {
    text: tool ? JSON.stringify(tool.input) : text,
    json,
    usage: { inputTokens: data.usage?.input_tokens, outputTokens: data.usage?.output_tokens },
  };
}

/* ------------------------ OpenAI e server compatibili ---------------------- */

function openaiParts(parts: Part[], allowPdf: boolean) {
  return parts.map((p) => {
    if (p.type === 'text') return { type: 'text', text: p.text };
    if (p.mediaType === 'application/pdf') {
      if (!allowPdf) throw new LlmError('Il modello locale non accetta PDF: converti il documento in testo', 'local', 415);
      return { type: 'file', file: { filename: p.name ?? 'documento.pdf', file_data: `data:${p.mediaType};base64,${p.data}` } };
    }
    return { type: 'image_url', image_url: { url: `data:${p.mediaType};base64,${p.data}` } };
  });
}

async function openaiCompatible(cfg: ProviderConfig, req: LlmRequest, f: typeof fetch, base: string, official: boolean) {
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages: [
      { role: official ? 'developer' : 'system', content: req.system },
      { role: 'user', content: openaiParts(req.user, official) },
    ],
  };
  // I modelli OpenAI con ragionamento consumano token prima della risposta: budget più ampio.
  if (official) body.max_completion_tokens = Math.max(req.maxTokens ?? 4096, 2048) * 2;
  else body.max_tokens = req.maxTokens ?? 4096;
  if (req.schema) {
    body.response_format = { type: 'json_schema', json_schema: { name: req.schemaName ?? 'risultato', schema: req.schema, strict: false } };
  }
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
  else if (official) requireKey(cfg);

  const res = await f(`${base.replace(/\/$/, '')}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!res.ok) await readError(res, cfg.provider);
  const data = (await res.json()) as {
    choices: { message: { content: string | null } }[];
    usage?: { prompt_tokens: number; completion_tokens: number };
  };
  const text = data.choices?.[0]?.message?.content ?? '';
  return {
    text,
    json: req.schema ? parseJsonLoose(text) : undefined,
    usage: { inputTokens: data.usage?.prompt_tokens, outputTokens: data.usage?.completion_tokens },
  };
}

/* --------------------------------- Gemini --------------------------------- */

async function gemini(cfg: ProviderConfig, req: LlmRequest, f: typeof fetch) {
  const parts = req.user.map((p) => (p.type === 'text' ? { text: p.text } : { inlineData: { mimeType: p.mediaType, data: p.data } }));
  const generationConfig: Record<string, unknown> = { maxOutputTokens: req.maxTokens ?? 4096 };
  if (req.schema) {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseJsonSchema = req.schema;
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`;
  const res = await f(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': requireKey(cfg) },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: req.system }] }, contents: [{ role: 'user', parts }], generationConfig }),
  });
  if (!res.ok) await readError(res, 'gemini');
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { promptTokenCount: number; candidatesTokenCount: number };
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  return {
    text,
    json: req.schema ? parseJsonLoose(text) : undefined,
    usage: { inputTokens: data.usageMetadata?.promptTokenCount, outputTokens: data.usageMetadata?.candidatesTokenCount },
  };
}

/* ------------------------- Elenco modelli disponibili ------------------------ */

export interface AvailableModel {
  id: string;
  label: string;
}

const OPENAI_EXCLUDE = /(embed|tts|whisper|dall-e|audio|realtime|moderation|image|transcribe|search|babbage|davinci|instruct|codex)/i;

/** Chiede al provider i modelli che la chiave può usare (per il menu delle impostazioni). */
export async function listModels(cfg: ProviderConfig): Promise<AvailableModel[]> {
  const f = cfg.fetch ?? fetch;
  if (cfg.provider === 'anthropic') {
    const res = await f('https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': requireKey(cfg), 'anthropic-version': '2023-06-01' } });
    if (!res.ok) await readError(res, 'anthropic');
    const data = (await res.json()) as { data: { id: string; display_name?: string }[] };
    return data.data.map((m) => ({ id: m.id, label: m.display_name ?? m.id }));
  }
  if (cfg.provider === 'openai' || cfg.provider === 'local') {
    const base = cfg.provider === 'openai' ? 'https://api.openai.com/v1' : (cfg.baseUrl ?? 'http://localhost:11434/v1');
    const headers: Record<string, string> = {};
    if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
    const res = await f(`${base.replace(/\/$/, '')}/models`, { headers });
    if (!res.ok) await readError(res, cfg.provider);
    const data = (await res.json()) as { data: { id: string; created?: number }[] };
    return data.data
      .filter((m) => cfg.provider === 'local' || (/^(gpt|o\d|chatgpt)/i.test(m.id) && !OPENAI_EXCLUDE.test(m.id)))
      .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
      .map((m) => ({ id: m.id, label: m.id }));
  }
  if (cfg.provider === 'gemini') {
    const res = await f('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': requireKey(cfg) } });
    if (!res.ok) await readError(res, 'gemini');
    const data = (await res.json()) as { models: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] };
    return data.models
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && /gemini/i.test(m.name) && !/(embedding|tts|image|audio|live)/i.test(m.name))
      .map((m) => ({ id: m.name.replace(/^models\//, ''), label: m.displayName ?? m.name }));
  }
  return [{ id: 'regole-v1', label: 'Parser a regole' }];
}
