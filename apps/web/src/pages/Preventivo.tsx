import { t, ts } from '../i18n';
import { Aiuto, Etichetta, VaiAlManuale } from '../components/Aiuto';
import { CATEGORY_LABELS as CATS, GRUPPI_AEREO, MODE_LABELS, chargeableWeight, gruppoDi, macroOf, modesOf, priceQuote, quoteInputDaVoci, rebaseFx, round, vociOfferta, type CostLine, type GruppoAereo, type TransportMode } from '@cargonova/core';
import { Bot, ListPlus, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { api, type Cambi } from '../api';
import { runLocal } from '../local-llm';
import { NoliVettori } from '../components/NoliVettori';
import { EngineNote, MacroTabs, PageHeader, fmtDate, fmtNum, money, useAsync, useToast } from '../components/ui';

const BASES: Record<string, string> = { per_kg: t('/kg tassabile'), per_cbm: '/m³', per_unit: t('× unità'), flat: t('forfait'), percent_of_value: t('% valore merce'), percent_of_freight: t('% del nolo') };
const CAT_COLOR: Record<string, string> = { freight: 'bg-teal', origin: 'bg-sky-200', destination: 'bg-sky-600', customs: 'bg-amber', insurance: 'bg-ember', transport: 'bg-sky', other: 'bg-slate-400' };

/** Le tre voci del nolo aereo: A nolo, B sbarco, C consegna. */
const treVoci = (ccy: string): CostLine[] => [
  { code: 'A', label: 'Nolo aereo', category: 'freight', gruppo: 'nolo', basis: 'per_kg', rate: 0, currency: 'USD', source: 'manuale' },
  { code: 'B', label: 'Sbarco', category: 'destination', gruppo: 'sbarco', basis: 'flat', rate: 0, currency: ccy, source: 'manuale' },
  { code: 'C', label: 'Consegna', category: 'transport', gruppo: 'consegna', basis: 'flat', rate: 0, currency: ccy, source: 'manuale' },
];

export function PreventivoPage() {
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const [sp] = useSearchParams();
  const praticaId = sp.get('pratica') ?? '';
  const settings = useAsync(() => api.settings());
  const pratica = useAsync(() => (praticaId ? api.pratica(praticaId) : Promise.resolve(undefined)), [praticaId]);

  const [mode, setMode] = useState<TransportMode>('air');
  const [grossKg, setGrossKg] = useState(250);
  const [cbm, setCbm] = useState(0.11);
  const [goodsValue, setGoodsValue] = useState<number | undefined>();
  const [goodsCurrency, setGoodsCurrency] = useState('EUR');
  const [quoteCurrency, setQuoteCurrency] = useState('CHF');
  const [marginPct, setMarginPct] = useState(10);
  const [marginFixed, setMarginFixed] = useState(0);
  const [fxMarkupPct, setFxMarkupPct] = useState(2);
  const [cambi, setCambi] = useState<Cambi>({ base: 'CHF', rates: {}, fonte: 'manuale', data: null, lettiAt: null });
  const [lines, setLines] = useState<CostLine[]>([]);
  const [vettore, setVettore] = useState<string>();
  const [agentText, setAgentText] = useState<string>((loc.state as { text?: string } | null)?.text ?? '');
  const [engine, setEngine] = useState<{ provider: string; model: string; fallback: boolean }>();
  const [busy, setBusy] = useState<string>();

  // Se la valuta dell'offerta cambia prima che arrivino i nuovi cambi, quelli in memoria si riesprimono
  const fx = useMemo(() => rebaseFx(cambi.rates, cambi.base, quoteCurrency), [cambi, quoteCurrency]);
  const setTasso = (c: string, v: number) => setCambi({ base: quoteCurrency, rates: { ...fx, [c]: v }, fonte: 'manuale', data: null, lettiAt: null });

  async function leggiCambi(aggiorna = false) {
    setBusy('fx');
    try {
      const r = await api.fx(quoteCurrency, aggiorna);
      setCambi(r);
      if (aggiorna) toast(r.fonte === 'manuale' ? t('Cambi online non raggiungibili: uso quelli delle Impostazioni') : t('Cambi {0} aggiornati', r.fonte), r.fonte === 'manuale' ? 'error' : 'ok');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy((b) => (b === 'fx' ? undefined : b));
    }
  }
  const pronto = !!settings.data;
  useEffect(() => {
    if (!pronto || !/^[A-Z]{3}$/.test(quoteCurrency)) return;
    leggiCambi();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pronto, quoteCurrency]);

  useEffect(() => {
    const s = settings.data?.pricing;
    if (!s || pratica.loading) return;
    const p = pratica.data?.pratica;
    // Riquotazione: si riparte dal preventivo salvato, con i cambi aggiornati
    const prec = p && (p.preventivo ?? quoteInputDaVoci(pratica.data!.voci, p));
    setQuoteCurrency(prec?.quoteCurrency ?? s.quoteCurrency);
    setMarginPct(prec?.marginPct ?? s.marginPct);
    setMarginFixed(prec ? (prec.marginFixed ?? 0) : (s.marginFixed ?? 0));
    setFxMarkupPct(prec?.fxMarkupPct ?? s.fxMarkupPct ?? 2);
    if (prec) setLines(prec.lines);
    setVettore(prec?.vettore);
    if (!p) return;
    if (p.modalita) setMode(p.modalita as TransportMode);
    if (p.pesoKg) setGrossKg(p.pesoKg);
    if (p.cbm) setCbm(p.cbm);
    if (p.merce?.goodsValue) {
      setGoodsValue(p.merce.goodsValue);
      if (p.merce.goodsCurrency) setGoodsCurrency(p.merce.goodsCurrency);
    }
  }, [settings.data, pratica.data, pratica.loading]);

  const result = useMemo(() => {
    try {
      return priceQuote({ mode, grossKg, cbm, goodsValue, goodsCurrency, quoteCurrency, fx, marginPct, marginFixed, fxMarkupPct, lines });
    } catch (e) {
      return undefined;
    }
  }, [mode, grossKg, cbm, goodsValue, goodsCurrency, quoteCurrency, fx, marginPct, marginFixed, fxMarkupPct, lines]);

  async function parseAgent() {
    setBusy('parse');
    try {
      const r = await api.parseCarrier(agentText, grossKg, cbm);
      setVettore(undefined);
      if (r.clientSide) {
        const local = await runLocal.carrier(r.model, agentText);
        setLines(local.data.charges.map((c, i) => ({ code: `L${i + 1}`, label: c.label, category: c.category, basis: c.basis, rate: c.rate, currency: c.currency, minimum: c.minimum ?? undefined, source: 'llm' })));
        setEngine({ provider: 'local', model: r.model, fallback: false });
      } else {
        setLines(r.lines ?? []);
        toast(r.lines?.length ? t('{0} voci importate dalla quotazione', r.lines.length) : t('Nessuna voce riconosciuta: aggiungile a mano o configura un LLM'), r.lines?.length ? 'ai' : 'error');
        if (r.mode && r.mode in MODE_LABELS) setMode(r.mode as TransportMode);
        if (!praticaId && r.data.grossKg) setGrossKg(r.data.grossKg);
        if (!praticaId && r.data.cbm) setCbm(r.data.cbm);
        setEngine({ provider: r.provider, model: r.model, fallback: r.fallback });
      }

    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(undefined);
    }
  }

  async function save() {
    if (!praticaId) return;
    setBusy('save');
    try {
      await api.savePreventivo(praticaId, { mode, grossKg, cbm, goodsValue, goodsCurrency, quoteCurrency, fx, marginPct, marginFixed, fxMarkupPct, lines, vettore });
      toast(t('Preventivo salvato: ora puoi generare l’offerta in PDF'));
      nav(`/pratiche/${praticaId}?tab=offerta`);
    } catch (e) {
      toast((e as Error).message, 'error');
      setBusy(undefined);
    }
  }

  const updLine = (i: number, patch: Partial<CostLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch, ...('rate' in patch && l.source === 'simulato' ? { source: 'manuale' as const } : {}) } : l)));
  const kg = chargeableWeight(mode, grossKg, cbm);
  const p = pratica.data?.pratica;
  const riquota = p?.totaleOfferta != null;
  // Si mostrano i cambi delle valute usate, più dollaro ed euro
  const valute = [...new Set(['USD', 'EUR', ...lines.map((l) => l.currency), ...(goodsValue ? [goodsCurrency] : [])])].filter((c) => /^[A-Z]{3}$/.test(c) && c !== quoteCurrency);
  const voci = result && lines.length ? vociOfferta(result, mode) : [];
  const incompleto = !!result && result.lines.length !== lines.length;
  const vuoti = mode === 'air' && lines.length ? GRUPPI_AEREO.slice(0, 3).filter((g) => !voci.some((v) => v.codice === g.codice)) : [];

  return (
    <>
      <PageHeader
        title={riquota ? t('Riquota') : t('Preventivo')}
        subtitle={p ? t('Per la pratica {0} di {1}. Il calcolo si aggiorna mentre modifichi.', p.numeroFile ?? t('in bozza'), p.clienteAzienda ?? t('cliente')) : t('Incolla la quotazione di un agente o costruisci le voci a mano. Il calcolo si aggiorna mentre modifichi.')}
        actions={<VaiAlManuale sezione="preventivo" />}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px] 3xl:grid-cols-[minmax(0,1fr)_480px]">
        <div className="min-w-0 space-y-6">
          <MacroTabs value={macroOf(mode) ?? ''} onChange={(m) => macroOf(mode) !== m && setMode(modesOf(m)[0])} tutte={false} />

          <section className="panel p-4">
            <Etichetta per="agent" aiuto={t('Incolla la mail con le tariffe: l’AI la trasforma in voci di costo. Le voci già presenti vengono sostituite.')}>
              {t("Quotazione dell'agente o del vettore")}
            </Etichetta>
            <textarea id="agent" className="field code min-h-36 text-[13px]" value={agentText} onChange={(e) => setAgentText(e.target.value)} placeholder={t('Es. EXW Dongguan TO ZRH, AF USD 3.69/KG, TERMINAL USD 0.09/KG…')} />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button className="btn-ai" onClick={parseAgent} disabled={agentText.trim().length < 10 || busy === 'parse'}>
                <Bot size={16} aria-hidden /> {busy === 'parse' ? t('Leggo…') : t('Importa le voci')}
              </button>
              <EngineNote {...engine} />
            </div>
          </section>

          <section className="panel grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
            <div>
              <label className="label">{t('Modalità')}</label>
              <select className="field" value={mode} onChange={(e) => setMode(e.target.value as TransportMode)}>
                {modesOf(macroOf(mode)).map((k) => (
                  <option key={k} value={k}>
                    {ts(MODE_LABELS[k])}
                  </option>
                ))}
              </select>
            </div>
            <NumField label={t('Peso lordo kg')} value={grossKg} onChange={setGrossKg} />
            <NumField label={t('Volume m³')} value={cbm} onChange={setCbm} />
            <div>
              <div className="label">{t('Peso tassabile')} <Aiuto su={t('Peso tassabile')}>{t('Il maggiore tra peso lordo e peso volumetrico. 1 m³ vale 167 kg in aereo, 200 express, 333 su strada, 500 in treno, 1.000 via mare LCL. Per i container non si applica.')}</Aiuto></div>
              <div className="num py-2 text-[17px] font-semibold text-pine">{fmtNum(kg)} kg</div>
            </div>
            <NumField label={t('Valore merce')} aiuto={t('Serve solo per le voci calcolate in percentuale sul valore, come l’assicurazione.')} value={goodsValue ?? 0} onChange={(v) => setGoodsValue(v || undefined)} />
            <TextField label={t('Valuta merce')} value={goodsCurrency} onChange={setGoodsCurrency} />
            <TextField label={t('Valuta offerta')} value={quoteCurrency} onChange={setQuoteCurrency} />
          </section>

          <NoliVettori
            input={{ mode, grossKg, cbm, goodsValue, goodsCurrency, quoteCurrency, fx, fxMarkupPct }}
            tratta={{ origine: p?.origine?.city, destinazione: p?.destinazione?.city }}
            scelto={vettore}
            onScegli={(o) => {
              setLines(o.lines);
              setVettore(o.vettore);
              toast(t('Voci di {0} inserite nel preventivo', ts(o.vettore)));
            }}
          />

          <section className="panel p-4" aria-labelledby="cambi">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="cambi" className="text-[15px] font-bold">
                  {t('Cambio {0}', fxMarkupPct ? `+ ${fmtNum(fxMarkupPct)}%` : '')}
                </h2>
                <p className="text-[12px] text-muted">
                  {t('{0}. La maggiorazione vale per i costi in valuta estera.', cambi.fonte === 'manuale' ? t('Cambi inseriti a mano') : cambi.fonte === 'esempio' ? t('Cambi di esempio della demo') : t('Fonte {0}{1}', cambi.fonte, cambi.data ? `, ${fmtDate(cambi.data)}` : ''))}
                </p>
              </div>
              <button className="btn-ghost" onClick={() => leggiCambi(true)} disabled={busy === 'fx'}>
                <RefreshCw size={15} className={busy === 'fx' ? 'animate-spin' : ''} aria-hidden /> {t('Aggiorna cambi')}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <NumField label={t('Maggiorazione %')} aiuto={t('Margine di sicurezza sul cambio: aumenta i costi in valuta estera, per coprire le oscillazioni.')} value={fxMarkupPct} onChange={setFxMarkupPct} />
              {valute.map((c) => (
                <div key={c}>
                  <NumField label={t('1 {0} in {1}', c, quoteCurrency)} value={fx[c] ?? 0} onChange={(v) => setTasso(c, v)} />
                  <p className="num mt-1 text-[12px] text-muted">{t('applicato {0}', fx[c] ? fmtNum(round(fx[c] * (1 + fxMarkupPct / 100), 4), 4) : '—')}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="panel min-w-0 overflow-hidden" aria-label={t('Voci di costo')}>
            {/* Intestazione solo su schermi larghi; sotto, ogni voce diventa una scheda */}
            <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_88px_68px_80px_104px_24px] gap-2 bg-mint/50 px-3 py-2 text-[12px] font-semibold text-muted 2xl:grid">
              <span>{t('Voce')}</span>
              <span>{t('Categoria')}</span>
              <span>{t('Base')} <Aiuto su={t('Base')}>{t('Come si moltiplica la tariffa: per kg tassabile, per m³, per unità (container, polizza), importo fisso o percentuale.')}</Aiuto></span>
              <span className="text-right">{t('Tariffa')}</span>
              <span>{t('Valuta')}</span>
              <span className="text-right">{t('Minimo')} <Aiuto su={t('Minimo')}>{t('Se il calcolo dà meno di questo importo, si applica il minimo.')}</Aiuto></span>
              <span className="text-right">{t('Importo {0}', quoteCurrency)}</span>
              <span />
            </div>
            <ul className="divide-y divide-rule">
              {lines.length === 0 && <li className="px-4 py-6 text-center text-[14px] text-muted">{t('Importa una quotazione o aggiungi le voci a mano.')}</li>}
              {lines.map((l, i) => {
                const priced = result?.lines.find((x) => x.code === l.code && x.label === l.label);
                const lab = 'mb-1 block text-[11px] font-semibold text-muted 2xl:sr-only';
                return (
                  <li key={i} className="grid grid-cols-2 gap-x-3 gap-y-2 px-3 py-3 sm:grid-cols-3 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_88px_68px_80px_104px_24px] 2xl:items-start 2xl:gap-2 2xl:py-2">
                    <div className="col-span-2 sm:col-span-3 2xl:col-span-1">
                      <label className={lab}>{t('Voce')}</label>
                      <input className="field py-1.5" value={l.label} onChange={(e) => updLine(i, { label: e.target.value })} aria-label={t('Voce')} />
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted">
                        <span className="truncate">{t('{0} · fonte {1}', ts(priced?.explain), ts(l.source))}</span>
                        {mode === 'air' && (
                          <select className="shrink-0 rounded border border-rule bg-surface px-1 py-0.5 text-[12px] font-semibold text-ink" value={gruppoDi(l)} onChange={(e) => updLine(i, { gruppo: e.target.value as GruppoAereo })} aria-label={t("Voce dell'offerta")}>
                            {GRUPPI_AEREO.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.codice} - {ts(g.label)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className={lab}>{t('Categoria')}</label>
                      <select className="field py-1.5" value={l.category} onChange={(e) => updLine(i, { category: e.target.value as CostLine['category'], gruppo: undefined })} aria-label={t('Categoria')}>
                        {Object.entries(CATS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {ts(v)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={lab}>{t('Base')}</label>
                      <select className="field py-1.5" value={l.basis} onChange={(e) => updLine(i, { basis: e.target.value as CostLine['basis'] })} aria-label={t('Base')}>
                        {Object.entries(BASES).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={lab}>{t('Tariffa')}</label>
                      <input className="field num py-1.5 text-right" inputMode="decimal" value={l.rate} onChange={(e) => updLine(i, { rate: Number(e.target.value.replace(',', '.')) || 0 })} aria-label={t('Tariffa')} />
                    </div>
                    <div>
                      <label className={lab}>{t('Valuta')}</label>
                      <input className="field code py-1.5 uppercase" maxLength={3} value={l.currency} onChange={(e) => updLine(i, { currency: e.target.value.toUpperCase() })} aria-label={t('Valuta')} />
                    </div>
                    <div>
                      <label className={lab}>{t('Minimo')}</label>
                      <input className="field num py-1.5 text-right" inputMode="decimal" value={l.minimum ?? ''} onChange={(e) => updLine(i, { minimum: e.target.value ? Number(e.target.value.replace(',', '.')) : undefined })} aria-label={t('Minimo')} />
                    </div>
                    <div className="flex items-end justify-between gap-2 2xl:block 2xl:pt-1.5 2xl:text-right">
                      <div>
                        <span className={lab}>{t('Importo {0}', quoteCurrency)}</span>
                        <span className="num text-[15px] font-semibold">{priced ? fmtNum(priced.amountQuote) : '—'}</span>
                      </div>
                    </div>
                    <div className="col-span-2 flex justify-end sm:col-span-3 2xl:col-span-1 2xl:pt-2">
                      <button aria-label={t('Rimuovi voce')} className="inline-flex items-center gap-1 text-[12px] text-muted hover:text-red-700" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                        <Trash2 size={14} aria-hidden /> <span className="2xl:sr-only">{t('Rimuovi')}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {mode === 'air' && lines.length === 0 && (
              <button className="btn-ghost m-3 mb-0" onClick={() => setLines(treVoci(quoteCurrency))}>
                <ListPlus size={15} aria-hidden /> {t('Inserisci le 3 voci: nolo, sbarco, consegna')}
              </button>
            )}
            <button
              className="m-3 inline-flex items-center gap-1 text-[13px] font-semibold text-pine"
              onClick={() => setLines((ls) => [...ls, { code: `M${ls.length + 1}`, label: t('Nuova voce'), category: 'other', basis: 'flat', rate: 0, currency: quoteCurrency, source: 'manuale' }])}
            >
              <Plus size={14} aria-hidden /> {t('Aggiungi voce')}
            </button>
          </section>
        </div>

        <aside className="min-w-0 xl:sticky xl:top-6 xl:self-start">
          <div className="abisso rounded-2xl p-5 text-white shadow-xl shadow-navy/20">
            <div className="text-[13px] font-semibold text-sky-100/70">{t('Prezzo al cliente')}</div>
            <div className="num text-[34px] font-semibold leading-tight">{money(result?.sellTotal, quoteCurrency)}</div>
            <div className="mt-1 text-[13px] text-sky-100/70">
              {t('costi')} <span className="num text-white">{money(result?.costTotal, quoteCurrency)}</span>
            </div>
            {p?.totaleOfferta != null && p.valuta === quoteCurrency && result && Math.abs(result.sellTotal - p.totaleOfferta) >= 0.01 && (
              <div className="mt-1 text-[13px] text-sky-100/70">
                {t('offerta attuale')} <span className="num text-white">{money(p.totaleOfferta, quoteCurrency)}</span> ({result.sellTotal > p.totaleOfferta ? '+' : ''}
                {fmtNum(result.sellTotal - p.totaleOfferta)})
              </div>
            )}

            <div className={`mt-4 rounded-lg p-3 ring-1 ${result && result.margin < 0 ? 'bg-red-900/40 ring-red-400/60' : 'bg-ember/15 ring-ember/60'}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-bold text-orange-200">{t('Margine')}</span>
                <span className="num text-[24px] font-bold leading-none text-white">{fmtNum(result?.marginOnCostPct ?? 0, 1)}%</span>
              </div>
              <div className="num mt-1 flex justify-between gap-2 text-[13px] text-orange-100">
                <span>{money(result?.margin, quoteCurrency)}</span>
                <span>{t('{0}% sul prezzo', fmtNum(result?.marginOnSellPct ?? 0, 1))}</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 [&_.label]:text-orange-100">
                <NumField label={t('Margine %')} aiuto={t('Percentuale aggiunta ai costi per ottenere il prezzo di vendita.')} value={marginPct} onChange={setMarginPct} />
                <NumField label={t('Addizionale {0}', quoteCurrency)} aiuto={t('Importo fisso che si somma al margine in percentuale.')} value={marginFixed} onChange={setMarginFixed} />
              </div>
              <p className="mt-2 text-[12px] text-orange-100/80">{t('Uso interno: nell’offerta il margine non compare.')}</p>
            </div>

            {voci.length > 0 && (
              <div className="mt-5">
                <h2 className="mb-1.5 text-[13px] font-semibold text-sky-100/70">{t('Come lo vede il cliente')}</h2>
                <dl className="space-y-1.5 text-[13px]">
                  {voci.map((v) => (
                    <div key={v.codice} className="flex items-center justify-between gap-3">
                      <dt>
                        <span className="mr-2 font-bold text-sky">{v.codice}</span>
                        {v.label}
                      </dt>
                      <dd className="num">{money(v.importo, quoteCurrency)}</dd>
                    </div>
                  ))}
                </dl>
                {vuoti.length > 0 && <p className="mt-2 text-[12px] text-orange-200">{t('Senza costi, non compare: {0}.', vuoti.map((g) => ts(g.label).toLowerCase()).join(', '))}</p>}
              </div>
            )}

            {result && result.costTotal > 0 && (
              <>
                <div className="mt-5 flex h-2.5 overflow-hidden rounded-full" role="img" aria-label={t('Ripartizione dei costi per categoria')}>
                  {Object.entries(result.byCategory)
                    .filter(([, v]) => v > 0)
                    .map(([k, v]) => (
                      <span key={k} className={CAT_COLOR[k]} style={{ width: `${(v / result.costTotal) * 100}%` }} />
                    ))}
                </div>
                <dl className="mt-4 space-y-1.5 text-[13px]">
                  {Object.entries(result.byCategory)
                    .filter(([, v]) => v > 0)
                    .map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between">
                        <dt className="flex items-center gap-2 text-sky-100/80">
                          <span className={`h-2 w-2 rounded-sm ${CAT_COLOR[k]}`} />
                          {ts(CATS[k as keyof typeof CATS])}
                        </dt>
                        <dd className="num">{money(v, quoteCurrency)}</dd>
                      </div>
                    ))}
                </dl>
              </>
            )}
            {result?.warnings.map((w) => (
              <p key={w} className="mt-3 rounded bg-amber/20 px-2 py-1 text-[12px] text-orange-200">
                {ts(w)}
              </p>
            ))}
            {praticaId ? (
              <button className="btn-primary mt-5 w-full py-2.5 ring-1 ring-white/20" onClick={save} disabled={!lines.length || incompleto || !result || busy === 'save'}>
                <Save size={16} aria-hidden /> {t('Salva nella pratica')}
              </button>
            ) : (
              <p className="mt-5 text-[12px] text-sky-100/70">{t('Apri il preventivo da una pratica per salvarlo come voci economiche.')}</p>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}

function NumField({ label, value, onChange, aiuto }: { label: string; aiuto?: string; value: number; onChange: (v: number) => void }) {
  const id = useId();
  const [s, setS] = useState(String(value));
  useEffect(() => {
    if (Number(s.replace(',', '.')) !== value) setS(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div>
      <Etichetta per={id} aiuto={aiuto}>
        {label}
      </Etichetta>
      <input
        id={id}
        className="field num"
        inputMode="decimal"
        value={s}
        onChange={(e) => {
          setS(e.target.value);
          const n = Number(e.target.value.replace(',', '.'));
          if (!Number.isNaN(n)) onChange(n);
        }}
      />
    </div>
  );
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input className="field num uppercase" maxLength={3} value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} />
    </div>
  );
}
