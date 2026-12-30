import { LOCALE, t, ts } from '../i18n';
import { Aiuto, Etichetta, VaiAlManuale } from '../components/Aiuto';
import { PROVIDERS, rottaConChiave, TASKS, type ProviderId, type TaskRouting } from '@cargonova/core';
import { Check, CircleAlert, Cpu, KeyRound, Save, Server } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { LOCAL_DEFAULT_URL, listLocalModels, localBaseUrl } from '../local-llm';
import { PostaInArrivo } from '../components/PostaInArrivo';
import { Agenti } from '../components/Agenti';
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
      setLocalErr(t('{0}. Verifica che il server sia avviato e accetti richieste da questa origine (Ollama: OLLAMA_ORIGINS={1}).', (e as Error).message, location.origin));
    }
  }

  async function testCloud(provider: ProviderId, model: string) {
    setTests((x) => ({ ...x, [provider]: '…' }));
    try {
      const r = await api.testLlm(provider, model);
      setTests((x) => ({ ...x, [provider]: r.ok ? `${r.text} (${r.latencyMs} ms)` : ts(r.error ?? 'errore') }));
    } catch (e) {
      setTests((x) => ({ ...x, [provider]: ts((e as Error).message) }));
    }
  }

  if (!routing || !pricing) return settings.error ? <ErrorNote error={settings.error} onRetry={settings.reload} /> : <Spinner label={t('Carico le impostazioni')} />;

  return (
    <>
      <PageHeader title={t('Impostazioni')} subtitle={isAdmin ? t('Scegli quale modello esegue ogni compito, collega un modello locale e fissa i parametri di prezzo.') : t('Puoi consultare le impostazioni; per modificarle serve un account amministratore.')} actions={<VaiAlManuale sezione="impostazioni" />} />

      <div className="3xl:grid 3xl:grid-cols-2 3xl:items-start 3xl:gap-10">
        <div className="min-w-0">
          <PostaInArrivo gmail={settings.data!.gmail} isAdmin={isAdmin} onChanged={settings.reload} />

          <CartaIntestata isAdmin={isAdmin} />

          <Agenti isAdmin={isAdmin} />

          <Connettori iniziali={settings.data!.connettori} isAdmin={isAdmin} />
        </div>

        <div className="min-w-0">
          <section className="mb-10">
            <h2 className="mb-3 text-[19px] font-bold">{t('Provider LLM')} <Aiuto su={t('Provider LLM')}>{t('I servizi di intelligenza artificiale che leggono mail e documenti. Basta la chiave di uno; senza chiavi si usa un lettore a regole, meno preciso.')}</Aiuto></h2>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {PROVIDERS.filter((p) => p.id !== 'demo').map((p) => {
                const ok = configured(p.id);
                return (
                  <div key={p.id} className="panel flex flex-col p-4">
                    <div className="mb-1 flex items-center justify-between">
                      <h3 className="font-bold">{ts(p.label)}</h3>
                      {p.runsIn === 'browser' ? (
                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-harbor">
                          <Cpu size={13} aria-hidden /> {t('nel tuo PC')}
                        </span>
                      ) : ok ? (
                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-pine">
                          <Check size={13} aria-hidden /> {t('chiave attiva')}
                        </span>
                      ) : import.meta.env.VITE_DEMO === '1' ? (
                        <span className="text-[12px] font-semibold text-muted">{t("nell'app online")}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-amber">
                          <KeyRound size={13} aria-hidden /> {t('manca la chiave')}
                        </span>
                      )}
                    </div>
                    <p className="mb-3 text-[13px] text-muted">{ts(p.note)}</p>
                    {p.runsIn === 'server' && !ok && import.meta.env.VITE_DEMO !== '1' && (
                      <p className="mb-3 text-[12px] text-muted">{t('Aggiungi il secret')} <code className="code rounded bg-mint px-1">{p.secretName}</code> {t('nel Worker su Cloudflare.')}</p>
                    )}
                    {p.runsIn === 'server' && ok && (
                      <div className="mt-auto space-y-2">
                        <ModelSelect
                          value={testModel[p.id] ?? p.models[p.models.length - 1].id}
                          options={modelsFor(p.id)}
                          label={t('Modello da provare per {0}', ts(p.label))}
                          onChange={(v) => setTestModel((x) => ({ ...x, [p.id]: v }))}
                        />
                        <button className="btn-ghost w-full" onClick={() => testCloud(p.id, testModel[p.id] ?? p.models[p.models.length - 1].id)}>
                          {t('Prova il modello')}
                        </button>
                        <p className="text-[12px] text-muted">{models[p.id]?.live ? t('{0} modelli disponibili con la tua chiave', models[p.id].list.length) : t('Elenco dal catalogo')}</p>
                      </div>
                    )}
                    {tests[p.id] && <p className="mt-2 text-[12px] text-muted">{tests[p.id]}</p>}
                    {p.runsIn === 'browser' && (
                      <div className="mt-auto space-y-2">
                        <input className="field num text-[13px]" value={localUrl} onChange={(e) => setLocalUrl(e.target.value)} placeholder={LOCAL_DEFAULT_URL} aria-label={t('Endpoint locale')} />
                        <button className="btn-ghost w-full" onClick={testLocal}>
                          <Server size={15} aria-hidden /> {t('Collega e cerca modelli')}
                        </button>
                        {localModels && <p className="text-[12px] text-pine">{localModels.length ? t('Trovati: {0}', localModels.join(', ')) : t('Server raggiunto, nessun modello installato.')}</p>}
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
                <h2 className="text-[19px] font-bold">{t('Chi fa cosa')} <Aiuto su={t('Chi fa cosa')}>{t('Per ogni compito scegli il modello: uno veloce per le mail, uno più preciso per tariffe e controlli.')}</Aiuto></h2>
                <p className="text-[14px] text-muted">{t('Ogni compito del workflow può usare un modello diverso. Se manca la chiave del provider scelto si usa un altro provider configurato; senza alcuna chiave, il parser a regole.')}</p>
              </div>
              <button
                className="btn-primary"
                disabled={!isAdmin}
                onClick={async () => {
                  await api.saveSetting('llm_routing', routing);
                  toast(t('Assegnazione modelli salvata'));
                }}
              >
                <Save size={16} aria-hidden /> {t('Salva')}
              </button>
            </div>
            <div className="panel divide-y divide-rule">
              {TASKS.map((c) => {
                const r = routing[c.id];
                const warn = !!providers.data && r.provider !== 'local' && r.provider !== 'demo' && !configured(r.provider);
                const altro = warn ? rottaConChiave(r, (id) => PROVIDERS.some((p) => p.id === id && p.secretName) && !!configured(id)) : undefined;
                return (
                  <div key={c.id} className="grid grid-cols-1 items-center gap-3 px-4 py-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_190px_minmax(0,280px)]">
                    <div className="sm:col-span-2 xl:col-span-1">
                      <div className="font-semibold">{ts(c.label)}</div>
                      <div className="text-[13px] text-muted">
                        {t('Step {0} · {1}', c.steps.join(', '), ts(c.hint))}
                        {warn && (
                          <span className="ml-1 inline-flex items-center gap-1 text-amber">
                            <CircleAlert size={12} aria-hidden /> {import.meta.env.VITE_DEMO === '1' ? t('nella demo si usa il parser a regole') : altro ? t('chiave mancante: userà {0}', altro.model) : t('userà il parser a regole finché manca la chiave')}
                          </span>
                        )}
                      </div>
                    </div>
                    <select
                      className="field"
                      value={r.provider}
                      aria-label={t('Provider per {0}', ts(c.label))}
                      onChange={(e) => {
                        const p = PROVIDERS.find((x) => x.id === e.target.value)!;
                        setRouting({ ...routing, [c.id]: { provider: p.id, model: modelsFor(p.id)[0]?.id ?? p.models[0].id } });
                      }}
                    >
                      {PROVIDERS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {ts(p.label)}
                        </option>
                      ))}
                    </select>
                    <ModelSelect value={r.model} options={modelsFor(r.provider)} label={t('Modello per {0}', ts(c.label))} onChange={(v) => setRouting({ ...routing, [c.id]: { ...r, model: v } })} />
                  </div>
                );
              })}
            </div>
          </section>

          <section className="mb-10">
            <div className="mb-3 flex items-end justify-between">
              <div>
                <h2 className="text-[19px] font-bold">{t('Parametri di prezzo')}</h2>
                <p className="text-[14px] text-muted">{t('Valori predefiniti del preventivo. I cambi scritti qui servono solo quando quelli aggiornati non sono raggiungibili. Le spese ZRH sono quelle della prima versione di Cargonova.')}</p>
              </div>
              <button
                className="btn-primary"
                disabled={!isAdmin}
                onClick={async () => {
                  await api.saveSetting('pricing', pricing);
                  toast(t('Parametri di prezzo salvati'));
                }}
              >
                <Save size={16} aria-hidden /> {t('Salva')}
              </button>
            </div>
            <div className="panel grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
              <Num label={t('Margine %')} aiuto={t('Percentuale aggiunta ai costi per ottenere il prezzo di vendita.')} v={pricing.marginPct} set={(v) => setPricing({ ...pricing, marginPct: v })} />
              <Num label={t('Addizionale {0}', pricing.quoteCurrency)} aiuto={t('Importo fisso che si somma al margine in percentuale.')} v={pricing.marginFixed} set={(v) => setPricing({ ...pricing, marginFixed: v })} />
              <Num label={t('Maggiorazione cambio %')} aiuto={t('Margine di sicurezza sul cambio: aumenta i costi in valuta estera, per coprire le oscillazioni.')} v={pricing.fxMarkupPct} set={(v) => setPricing({ ...pricing, fxMarkupPct: v })} />
              <div>
                <label className="label">{t('Valuta offerta')}</label>
                <input className="field num uppercase" maxLength={3} value={pricing.quoteCurrency} onChange={(e) => setPricing({ ...pricing, quoteCurrency: e.target.value.toUpperCase() })} />
              </div>
              {Object.entries(pricing.fx as Record<string, number>).map(([c, r]) => (
                <Num key={c} label={t('1 {0} in {1}', c, pricing.quoteCurrency)} v={r} set={(v) => setPricing({ ...pricing, fx: { ...pricing.fx, [c]: v } })} />
              ))}
              <Num label={t('Transped dogana CHF')} v={pricing.zrh.transpedDoganaChf} set={(v) => setPricing({ ...pricing, zrh: { ...pricing.zrh, transpedDoganaChf: v } })} />
              <Num label={t('Spese import ZRH CHF')} v={pricing.zrh.speseImportZrhChf} set={(v) => setPricing({ ...pricing, zrh: { ...pricing.zrh, speseImportZrhChf: v } })} />
              <Num label={t('Tasse ZRH CHF')} v={pricing.zrh.taxZrhChf} set={(v) => setPricing({ ...pricing, zrh: { ...pricing.zrh, taxZrhChf: v } })} />
            </div>
          </section>

          {import.meta.env.VITE_DEMO === '1' && (
            <section className="mb-10">
              <h2 className="mb-1 text-[19px] font-bold">{t('Dati di esempio')}</h2>
              <p className="mb-3 text-[14px] text-muted">{t('In questa versione dimostrativa i dati restano nel browser. Puoi riportarli alla situazione iniziale.')}</p>
              <button
                className="btn-ghost"
                onClick={async () => {
                  (await import('../demo/mock')).resetDemo();
                  location.reload();
                }}
              >
                {t('Ripristina i dati di esempio')}
              </button>
            </section>
          )}

          <section>
            <h2 className="mb-3 text-[19px] font-bold">{t('Uso dei modelli negli ultimi 30 giorni')}</h2>
            {usage.data?.length ? (
              <div className="panel overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="bg-mint/50 text-left text-[12px] text-muted">
                    <tr>
                      <th className="px-4 py-2">{t('Compito')}</th>
                      <th className="px-4 py-2">{t('Modello')}</th>
                      <th className="px-4 py-2 text-right">{t('Chiamate')}</th>
                      <th className="px-4 py-2 text-right">{t('Errori')}</th>
                      <th className="px-4 py-2 text-right">{t('Token in / out')}</th>
                      <th className="px-4 py-2 text-right">{t('Latenza media')}</th>
                    </tr>
                  </thead>
                  <tbody className="num divide-y divide-rule">
                    {usage.data.map((u, i) => (
                      <tr key={i}>
                        <td className="px-4 py-2 font-sans">{ts(TASKS.find((x) => x.id === u.task)?.label ?? u.task)}</td>
                        <td className="px-4 py-2">{u.model}</td>
                        <td className="px-4 py-2 text-right">{u.calls}</td>
                        <td className="px-4 py-2 text-right">{u.errors}</td>
                        <td className="px-4 py-2 text-right">
                          {u.inputTokens.toLocaleString(LOCALE)} / {u.outputTokens.toLocaleString(LOCALE)}
                        </td>
                        <td className="px-4 py-2 text-right">{u.avgLatency ?? '—'} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted">{t('Ancora nessuna chiamata registrata.')}</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function Num({ label, v, set, aiuto }: { label: string; aiuto?: string; v: number; set: (v: number) => void }) {
  const id = useId();
  return (
    <div>
      <Etichetta per={id} aiuto={aiuto}>
        {label}
      </Etichetta>
      <input id={id} className="field num" inputMode="decimal" defaultValue={v} onBlur={(e) => set(Number(e.target.value.replace(',', '.')) || 0)} />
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
        <input className="field code text-[13px]" value={value} aria-label={label} placeholder={t('ID del modello')} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="btn-ghost shrink-0 px-2.5" onClick={() => { setCustom(false); if (options[0]) onChange(options[0].id); }}>
          {t('Elenco')}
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
      {!known && <option value="">{t('Scegli un modello')}</option>}
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label === o.id ? o.id : `${ts(o.label)} · ${o.id}`}
        </option>
      ))}
      <option value="__altro">{t("Altro: scrivi l'ID…")}</option>
    </select>
  );
}
