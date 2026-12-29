import { DEFAULT_ROUTING, PROVIDERS, rottaConChiave, type ProviderConfig, type ProviderId, type TaskId, type TaskRouting } from '@cargonova/core';
import { eq } from 'drizzle-orm';
import type { DB } from './db/client';
import { impostazioni, llmRuns } from './db/schema';
import type { Env } from './env';

export function keyFor(env: Env, provider: ProviderId): string | undefined {
  if (provider === 'anthropic') return env.ANTHROPIC_API_KEY;
  if (provider === 'openai') return env.OPENAI_API_KEY;
  if (provider === 'gemini') return env.GEMINI_API_KEY;
  return undefined;
}

export function providerStatus(env: Env) {
  return PROVIDERS.map((p) => ({
    ...p,
    configured: p.id === 'demo' || p.id === 'local' ? true : Boolean(keyFor(env, p.id)),
  }));
}

export async function getRouting(db: DB): Promise<TaskRouting> {
  const row = await db.select().from(impostazioni).where(eq(impostazioni.chiave, 'llm_routing')).get();
  return { ...DEFAULT_ROUTING, ...((row?.valore as Partial<TaskRouting>) ?? {}) };
}

export interface Resolved {
  cfg: ProviderConfig;
  fallback: boolean;
  /** Il compito è assegnato a un modello locale: va eseguito dal browser. */
  clientSide: boolean;
}

/**
 * Sceglie provider e modello per un compito. Se manca la chiave del provider scelto si usa un altro
 * provider configurato; senza alcuna chiave resta il parser demo, così il flusso non si blocca mai
 * (e la UI lo segnala). Con `override` si prova proprio quel provider, senza sostituirlo.
 */
export async function resolveTask(env: Env, db: DB, task: TaskId, override?: { provider: ProviderId; model: string }): Promise<Resolved> {
  const route = override ?? (await getRouting(db))[task];
  if (route.provider === 'local') return { cfg: { provider: 'local', model: route.model }, fallback: false, clientSide: true };
  if (route.provider === 'demo') return { cfg: { provider: 'demo', model: 'regole-v1' }, fallback: false, clientSide: false };
  const attivo = (p: ProviderId) => Boolean(keyFor(env, p));
  const rotta = override ? (attivo(route.provider) ? route : undefined) : rottaConChiave(route, attivo);
  if (!rotta) return { cfg: { provider: 'demo', model: 'regole-v1' }, fallback: true, clientSide: false };
  return { cfg: { ...rotta, apiKey: keyFor(env, rotta.provider) }, fallback: false, clientSide: false };
}

/** Esegue un compito LLM registrando l'esito. */
export async function runTask<T>(env: Env, db: DB, task: TaskId, fn: (cfg: ProviderConfig) => Promise<{ data: T; raw: { provider: string; model: string; usage: { inputTokens?: number; outputTokens?: number }; latencyMs: number } }>, praticaId?: string) {
  const r = await resolveTask(env, db, task);
  if (r.clientSide) return { clientSide: true as const, model: r.cfg.model };
  try {
    const out = await fn(r.cfg);
    await logRun(db, { task, provider: out.raw.provider, model: out.raw.model, inputTokens: out.raw.usage.inputTokens, outputTokens: out.raw.usage.outputTokens, latencyMs: out.raw.latencyMs, ok: true, praticaId });
    return { clientSide: false as const, data: out.data, provider: out.raw.provider, model: out.raw.model, fallback: r.fallback, latencyMs: out.raw.latencyMs };
  } catch (e) {
    await logRun(db, { task, provider: r.cfg.provider, model: r.cfg.model, ok: false, errore: (e as Error).message.slice(0, 500), praticaId });
    throw e;
  }
}

export async function logRun(
  db: DB,
  run: { task: string; provider: string; model: string; inputTokens?: number; outputTokens?: number; latencyMs?: number; ok: boolean; errore?: string; praticaId?: string },
) {
  try {
    await db.insert(llmRuns).values(run);
  } catch {
    /* il log non deve mai bloccare il flusso */
  }
}
