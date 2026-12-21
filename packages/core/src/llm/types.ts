export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'local' | 'demo';

export type Part =
  | { type: 'text'; text: string }
  /** File in base64 (PDF o immagine). I modelli locali ricevono solo testo e immagini. */
  | { type: 'file'; mediaType: string; data: string; name?: string };

export interface LlmRequest {
  system: string;
  user: Part[];
  /** JSON Schema dell'output atteso (structured output). Se assente, risposta testuale. */
  schema?: Record<string, unknown>;
  schemaName?: string;
  maxTokens?: number;
}

export interface LlmUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface LlmResponse {
  text: string;
  json?: unknown;
  usage: LlmUsage;
  model: string;
  provider: ProviderId;
  latencyMs: number;
}

export interface ProviderConfig {
  provider: ProviderId;
  model: string;
  apiKey?: string;
  /** Per provider "local" (Ollama, llama.cpp, vLLM, LM Studio): endpoint OpenAI-compatibile. */
  baseUrl?: string;
  fetch?: typeof fetch;
}

export class LlmError extends Error {
  constructor(
    message: string,
    public provider: ProviderId,
    public status?: number,
    public detail?: string,
  ) {
    super(message);
  }
}
