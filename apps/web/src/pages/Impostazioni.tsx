import { PROVIDERS, rottaConChiave, TASKS, type ProviderId, type TaskRouting } from '@cargonova/core';
import { Check, CircleAlert, Cpu, KeyRound, Save, Server } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { LOCAL_DEFAULT_URL, listLocalModels, localBaseUrl } from '../local-llm';
import { PostaInArrivo } from '../components/PostaInArrivo';
import { Connettori } from '../components/Connettori';
import { CartaIntestata } from '../components/CartaIntestata';
import { ErrorNote, PageHeader, Spinner, useAsync, useToast } from '../components/ui';

export function ImpostazioniPage() {
  const toast = useToast();
  const isAdmin = useAuth().utente.ruolo === 'admin';
  const settings = useAsync(() => api.settings());
  const providers = useAsync(() => api.providers());
  const usage = useAsync(() => api.usage());
  const [routing, setRouting] = useState<TaskRouting>();
  const [pricing, setPricing] = useState<any>();
  const [localUrl, setLocalUrl] = useState(localBaseUrl());
  const [localModels, setLocalModels] = useState<string[]>();
  const [localErr, setLocalErr] = useState<string>();
  const [tests, setTests] = useState<Record<string, string>>({});
  const [testModel, setTestModel] = useState<Record<string, string>>({});
  // Modelli disponibili per provider: letti dal provider con la chiave, altrimenti dal catalogo
  const [models, setModels] = useState<Record<string, { live: boolean; list: { id: string; label: string }[] }>>({});

  useEffect(() => {
    for (const p of PROVIDERS.filter((x) => x.runsIn === 'server')) {
      api
        .models(p.id)
        .then((r) => setModels((m) => ({ ...m, [p.id]: { live: r.live, list: r.models } })))
        .catch(() => setModels((m) => ({ ...m, [p.id]: { live: false, list: p.models.map((x) => ({ id: x.id, label: x.label })) } })));
    }
  }, []);

  const modelsFor = (provider: string) => {
    if (provider === 'local') return (localModels ?? PROVIDERS.find((p) => p.id === 'local')!.models.map((m) => m.id)).map((id) => ({ id, label: id }));
    return models[provider]?.list ?? PROVIDERS.find((p) => p.id === provider)?.models.map((m) => ({ id: m.id, label: m.label })) ?? [];
  };

  useEffect(() => {
    if (settings.data) {
      setRouting(settings.data.llm_routing);
      setPricing(settings.data.pricing);
    }
  }, [settings.data]);

  const configured = (id: string) => providers.data?.find((p) => p.id === id)?.configured;

  async function testLocal() {
    localStorage.setItem('cn.localUrl', localUrl);
    setLocalErr(undefined);
    try {
      setLocalModels(await listLocalModels(localUrl));
    } catch (e) {
      setLocalModels(undefined);
      setLocalErr(`${(e as Error).message}. Verifica che il server sia avviato e accetti richieste da questa origine (Ollama: OLLAMA_ORIGINS=${location.origin}).`);
    }
  }

  async function testCloud(provider: ProviderId, model: string) {
    setTests((t) => ({ ...t, [provider]: '…' }));
    try {
      const r = await api.testLlm(provider, model);
      setTests((t) => ({ ...t, [provider]: r.ok ? `${r.text} (${r.latencyMs} ms)` : (r.error ?? 'errore') }));
    } catch (e) {
      setTests((t) => ({ ...t, [provider]: (e as Error).message }));
    }
  }

  if (!routing || !pricing) return settings.error ? <ErrorNote error={settings.error} onRetry={settings.reload} /> : <Spinner label="Carico le impostazioni" />;

  return (
    <>
      <PageHeader title="Impostazioni" subtitle={isAdmin ? "Scegli quale modello esegue ogni compito, collega un modello locale e fissa i parametri di prezzo." : "Puoi consultare le impostazioni; per modificarle serve un account amministratore."} />

      <div className="3xl:grid 3xl:grid-cols-2 3xl:items-start 3xl:gap-10">
        <div className="min-w-0">
          <PostaInArrivo gmail={settings.data!.gmail} isAdmin={isAdmin} onChanged={settings.reload} />

          <CartaIntestata isAdmin={isAdmin} />

          <Connettori iniziali={settings.data!.connettori} isAdmin={isAdmin} />
        </div>

        <div className="min-w-0">
          <section className="mb-10">
            <h2 className="mb-3 text-[19px] font-bold">Provider LLM</h2>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {PROVIDERS.filter((p) => p.id !== 'demo').map((p) => {
                const ok = configured(p.id);
                return (
                  <div key={p.id} className="panel flex flex-col p-4">
                    <div className="mb-1 flex items-center justify-between">
                      <h3 className="font-bold">{p.label}</h3>
                      {p.runsIn === 'browser' ? (
                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-harbor">
                          <Cpu size={13} aria-hidden /> nel tuo PC
                        </span>
                      ) : ok ? (
                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-pine">
                          <Check size={13} aria-hidden /> chiave attiva
                        </span>
                      ) : import.meta.env.VITE_DEMO === '1' ? (
                        <span className="text-[12px] font-semibold text-muted">nell'app online</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-amber">
                          <KeyRound size={13} aria-hidden /> manca la chiave
                        </span>
                      )}
                    </div>
                    <p className="mb-3 text-[13px] text-muted">{p.note}</p>
                    {p.runsIn === 'server' && !ok && import.meta.env.VITE_DEMO !== '1' && (
                      <p className="mb-3 text-[12px] text-muted">Aggiungi il secret <code className="code rounded bg-mint px-1">{p.secretName}</code> nel Worker su Cloudflare.</p>
                    )}
                    {p.runsIn === 'server' && ok && (
                      <div className="mt-auto space-y-2">
                        <ModelSelect
                          value={testModel[p.id] ?? p.models[p.models.length - 1].id}
                          options={modelsFor(p.id)}
                          label={`Modello da provare per ${p.label}`}
                          onChange={(v) => setTestModel((t) => ({ ...t, [p.id]: v }))}
                        />
                        <button className="btn-ghost w-full" onClick={() => testCloud(p.id, testModel[p.id] ?? p.models[p.models.length - 1].id)}>
                          Prova il modello
                        </button>
                        <p className="text-[12px] text-muted">{models[p.id]?.live ? `${models[p.id].list.length} modelli disponibili con la tua chiave` : 'Elenco dal catalogo'}</p>
                      </div>
                    )}
                    {tests[p.id] && <p className="mt-2 text-[12px] text-muted">{tests[p.id]}</p>}
                    {p.runsIn === 'browser' && (
                      <div className="mt-auto space-y-2">
                        <input className="field num text-[13px]" value={localUrl} onChange={(e) => setLocalUrl(e.target.value)} placeholder={LOCAL_DEFAULT_URL} aria-label="Endpoint locale" />
                        <button className="btn-ghost w-full" onClick={testLocal}>
                          <Server size={15} aria-hidden /> Collega e cerca modelli
                        </button>
                        {localModels && <p className="text-[12px] text-pine">{localModels.length ? `Trovati: ${localModels.join(', ')}` : 'Server raggiunto, nessun modello installato.'}</p>}
                        {localErr && <p className="text-[12px] text-amber">{localErr}</p>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="mb-10">
            <div className="mb-3 flex items-end justify-between gap-4">
              <div>
                <h2 className="text-[19px] font-bold">Chi fa cosa</h2>
                <p className="text-[14px] text-muted">Ogni compito del workflow può usare un modello diverso. Se manca la chiave del provider scelto si usa un altro provider configurato; senza alcuna chiave, il parser a regole.</p>
              </div>
              <button
                className="btn-primary"
                disabled={!isAdmin}
                onClick={async () => {
                  await api.saveSetting('llm_routing', routing);
                  toast('Assegnazione modelli salvata');
                }}
              >
                <Save size={16} aria-hidden /> Salva
              </button>
            </div>
            <div className="panel divide-y divide-rule">
              {TASKS.map((t) => {
                const r = routing[t.id];
                const warn = !!providers.data && r.provider !== 'local' && r.provider !== 'demo' && !configured(r.provider);
                const altro = warn ? rottaConChiave(r, (id) => PROVIDERS.some((p) => p.id === id && p.secretName) && !!configured(id)) : undefined;
                return (
                  <div key={t.id} className="grid grid-cols-1 items-center gap-3 px-4 py-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_190px_minmax(0,280px)]">
                    <div className="sm:col-span-2 xl:col-span-1">
                      <div className="font-semibold">{t.label}</div>
                      <div className="text-[13px] text-muted">
                        Step {t.steps.join(', ')} · {t.hint}
                        {warn && (
                          <span className="ml-1 inline-flex items-center gap-1 text-amber">
                            <CircleAlert size={12} aria-hidden /> {import.meta.env.VITE_DEMO === '1' ? 'nella demo si usa il parser a regole' : altro ? `chiave mancante: userà ${altro.model}` : 'userà il parser a regole finché manca la chiave'}
                          </span>
                        )}
                      </div>
                    </div>
                    <select
                      className="field"
                      value={r.provider}
                      aria-label={`Provider per ${t.label}`}
                      onChange={(e) => {
                        const p = PROVIDERS.find((x) => x.id === e.target.value)!;
                        setRouting({ ...routing, [t.id]: { provider: p.id, model: modelsFor(p.id)[0]?.id ?? p.models[0].id } });
                      }}
                    >
                      {PROVIDERS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <ModelSelect value={r.model} options={modelsFor(r.provider)} label={`Modello per ${t.label}`} onChange={(v) => setRouting({ ...routing, [t.id]: { ...r, model: v } })} />
                  </div>
                );
              })}
            </div>
          </section>

          <section className="mb-10">
            <div className="mb-3 flex items-end justify-between">
              <div>
                <h2 className="text-[19px] font-bold">Parametri di prezzo</h2>
                <p className="text-[14px] text-muted">Valori predefiniti del preventivo. I cambi scritti qui servono solo quando quelli aggiornati non sono raggiungibili. Le spese ZRH sono quelle della prima versione di Cargonova.</p>
              </div>
              <button
                className="btn-primary"
                disabled={!isAdmin}
                onClick={async () => {
                  await api.saveSetting('pricing', pricing);
                  toast('Parametri di prezzo salvati');
                }}
              >
                <Save size={16} aria-hidden /> Salva
              </button>
            </div>
            <div className="panel grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
              <Num label="Margine %" v={pricing.marginPct} set={(v) => setPricing({ ...pricing, marginPct: v })} />
              <Num label={`Addizionale ${pricing.quoteCurrency}`} v={pricing.marginFixed} set={(v) => setPricing({ ...pricing, marginFixed: v })} />
              <Num label="Maggiorazione cambio %" v={pricing.fxMarkupPct} set={(v) => setPricing({ ...pricing, fxMarkupPct: v })} />
              <div>
                <label className="label">Valuta offerta</label>
                <input className="field num uppercase" maxLength={3} value={pricing.quoteCurrency} onChange={(e) => setPricing({ ...pricing, quoteCurrency: e.target.value.toUpperCase() })} />
              </div>
              {Object.entries(pricing.fx as Record<string, number>).map(([c, r]) => (
                <Num key={c} label={`1 ${c} in ${pricing.quoteCurrency}`} v={r} set={(v) => setPricing({ ...pricing, fx: { ...pricing.fx, [c]: v } })} />
              ))}
              <Num label="Transped dogana CHF" v={pricing.zrh.transpedDoganaChf} set={(v) => setPricing({ ...pricing, zrh: { ...pricing.zrh, transpedDoganaChf: v } })} />
              <Num label="Spese import ZRH CHF" v={pricing.zrh.speseImportZrhChf} set={(v) => setPricing({ ...pricing, zrh: { ...pricing.zrh, speseImportZrhChf: v } })} />
              <Num label="Tasse ZRH CHF" v={pricing.zrh.taxZrhChf} set={(v) => setPricing({ ...pricing, zrh: { ...pricing.zrh, taxZrhChf: v } })} />
            </div>
          </section>

          {import.meta.env.VITE_DEMO === '1' && (
            <section className="mb-10">
              <h2 className="mb-1 text-[19px] font-bold">Dati di esempio</h2>
              <p className="mb-3 text-[14px] text-muted">In questa versione dimostrativa i dati restano nel browser. Puoi riportarli alla situazione iniziale.</p>
              <button
                className="btn-ghost"
                onClick={async () => {
                  (await import('../demo/mock')).resetDemo();
                  location.reload();
                }}
              >
                Ripristina i dati di esempio
              </button>
            </section>
          )}

          <section>
            <h2 className="mb-3 text-[19px] font-bold">Uso dei modelli negli ultimi 30 giorni</h2>
            {usage.data?.length ? (
              <div className="panel overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="bg-mint/50 text-left text-[12px] text-muted">
                    <tr>
                      <th className="px-4 py-2">Compito</th>
                      <th className="px-4 py-2">Modello</th>
                      <th className="px-4 py-2 text-right">Chiamate</th>
                      <th className="px-4 py-2 text-right">Errori</th>
                      <th className="px-4 py-2 text-right">Token in / out</th>
                      <th className="px-4 py-2 text-right">Latenza media</th>
                    </tr>
                  </thead>
                  <tbody className="num divide-y divide-rule">
                    {usage.data.map((u, i) => (
                      <tr key={i}>
                        <td className="px-4 py-2 font-sans">{TASKS.find((t) => t.id === u.task)?.label ?? u.task}</td>
                        <td className="px-4 py-2">{u.model}</td>
                        <td className="px-4 py-2 text-right">{u.calls}</td>
                        <td className="px-4 py-2 text-right">{u.errors}</td>
                        <td className="px-4 py-2 text-right">
                          {u.inputTokens.toLocaleString('it-IT')} / {u.outputTokens.toLocaleString('it-IT')}
                        </td>
                        <td className="px-4 py-2 text-right">{u.avgLatency ?? '—'} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted">Ancora nessuna chiamata registrata.</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function Num({ label, v, set }: { label: string; v: number; set: (v: number) => void }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input className="field num" inputMode="decimal" defaultValue={v} onBlur={(e) => set(Number(e.target.value.replace(',', '.')) || 0)} />
    </div>
  );
}

/** Menu dei modelli del provider, con la voce "Altro" per scrivere un ID non in elenco. */
function ModelSelect({ value, options, label, onChange }: { value: string; options: { id: string; label: string }[]; label: string; onChange: (v: string) => void }) {
  const known = options.some((o) => o.id === value);
  const [custom, setCustom] = useState(!known && value !== '');
  if (custom)
    return (
      <div className="flex gap-2">
        <input className="field code text-[13px]" value={value} aria-label={label} placeholder="ID del modello" onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="btn-ghost shrink-0 px-2.5" onClick={() => { setCustom(false); if (options[0]) onChange(options[0].id); }}>
          Elenco
        </button>
      </div>
    );
  return (
    <select
      className="field text-[14px]"
      value={known ? value : ''}
      aria-label={label}
      onChange={(e) => (e.target.value === '__altro' ? setCustom(true) : onChange(e.target.value))}
    >
      {!known && <option value="">Scegli un modello</option>}
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label === o.id ? o.id : `${o.label} · ${o.id}`}
        </option>
      ))}
      <option value="__altro">Altro: scrivi l'ID…</option>
    </select>
  );
}
