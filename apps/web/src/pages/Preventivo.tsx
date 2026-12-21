import { MODE_LABELS, chargeableWeight, priceQuote, type CostLine, type TransportMode } from '@cargonova/core';
import { Bot, Plus, Save, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api';
import { runLocal } from '../local-llm';
import { EngineNote, PageHeader, fmtNum, money, useAsync, useToast } from '../components/ui';

const CATS: Record<string, string> = { freight: 'Nolo', origin: 'Origine', destination: 'Destino', customs: 'Dogana', insurance: 'Assicurazione', transport: 'Trasporto', other: 'Altro' };
const BASES: Record<string, string> = { per_kg: '/kg tassabile', per_cbm: '/m³', per_unit: '× unità', flat: 'forfait', percent_of_value: '% valore merce', percent_of_freight: '% del nolo' };
const CAT_COLOR: Record<string, string> = { freight: 'bg-pine', origin: 'bg-teal', destination: 'bg-harbor', customs: 'bg-amber', insurance: 'bg-ember', transport: 'bg-stone-500', other: 'bg-stone-300' };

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
  const [fx, setFx] = useState<Record<string, number>>({ USD: 0.86, EUR: 0.94 });
  const [lines, setLines] = useState<CostLine[]>([]);
  const [agentText, setAgentText] = useState<string>((loc.state as { text?: string } | null)?.text ?? '');
  const [engine, setEngine] = useState<{ provider: string; model: string; fallback: boolean }>();
  const [busy, setBusy] = useState<string>();

  useEffect(() => {
    const s = settings.data?.pricing;
    if (!s) return;
    setQuoteCurrency(s.quoteCurrency);
    setMarginPct(s.marginPct);
    setFx(s.fx);
  }, [settings.data]);

  useEffect(() => {
    const p = pratica.data?.pratica;
    if (!p) return;
    if (p.modalita) setMode(p.modalita as TransportMode);
    if (p.pesoKg) setGrossKg(p.pesoKg);
    if (p.cbm) setCbm(p.cbm);
    if (p.merce?.goodsValue) {
      setGoodsValue(p.merce.goodsValue);
      if (p.merce.goodsCurrency) setGoodsCurrency(p.merce.goodsCurrency);
    }
  }, [pratica.data]);

  const result = useMemo(() => {
    try {
      return priceQuote({ mode, grossKg, cbm, goodsValue, goodsCurrency, quoteCurrency, fx, marginPct, lines });
    } catch (e) {
      return undefined;
    }
  }, [mode, grossKg, cbm, goodsValue, goodsCurrency, quoteCurrency, fx, marginPct, lines]);

  async function parseAgent() {
    setBusy('parse');
    try {
      const r = await api.parseCarrier(agentText, grossKg, cbm);
      if (r.clientSide) {
        const local = await runLocal.carrier(r.model, agentText);
        setLines(local.data.charges.map((c, i) => ({ code: `L${i + 1}`, label: c.label, category: c.category, basis: c.basis, rate: c.rate, currency: c.currency, minimum: c.minimum ?? undefined, source: 'llm' })));
        setEngine({ provider: 'local', model: r.model, fallback: false });
      } else {
        setLines(r.lines ?? []);
        toast(r.lines?.length ? `${r.lines.length} voci importate dalla quotazione` : 'Nessuna voce riconosciuta: aggiungile a mano o configura un LLM', r.lines?.length ? 'ai' : 'error');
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
      await api.savePreventivo(praticaId, { mode, grossKg, cbm, goodsValue, goodsCurrency, quoteCurrency, fx, marginPct, lines });
      toast('Preventivo salvato nella pratica');
      nav(`/pratiche/${praticaId}`);
    } catch (e) {
      toast((e as Error).message, 'error');
      setBusy(undefined);
    }
  }

  const updLine = (i: number, patch: Partial<CostLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const kg = chargeableWeight(mode, grossKg, cbm);
  const p = pratica.data?.pratica;

  return (
    <>
      <PageHeader
        title="Preventivo"
        subtitle={p ? `Per la pratica ${p.numeroFile ?? 'in bozza'} di ${p.clienteAzienda ?? 'cliente'}. Il calcolo si aggiorna mentre modifichi.` : 'Incolla la quotazione di un agente o costruisci le voci a mano. Il calcolo si aggiorna mentre modifichi.'}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <section className="panel p-4">
            <label className="label" htmlFor="agent">
              Quotazione dell'agente o del vettore
            </label>
            <textarea id="agent" className="field num min-h-36 text-[13px]" value={agentText} onChange={(e) => setAgentText(e.target.value)} placeholder="Es. EXW Dongguan TO ZRH, AF USD 3.69/KG, TERMINAL USD 0.09/KG…" />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button className="btn-ai" onClick={parseAgent} disabled={agentText.trim().length < 10 || busy === 'parse'}>
                <Bot size={16} aria-hidden /> {busy === 'parse' ? 'Leggo…' : 'Importa le voci'}
              </button>
              <EngineNote {...engine} />
            </div>
          </section>

          <section className="panel grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
            <div>
              <label className="label">Modalità</label>
              <select className="field" value={mode} onChange={(e) => setMode(e.target.value as TransportMode)}>
                {Object.entries(MODE_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <NumField label="Peso lordo kg" value={grossKg} onChange={setGrossKg} />
            <NumField label="Volume m³" value={cbm} onChange={setCbm} />
            <div>
              <div className="label">Peso tassabile</div>
              <div className="num py-2 text-[17px] font-semibold text-pine">{fmtNum(kg)} kg</div>
            </div>
            <NumField label="Valore merce" value={goodsValue ?? 0} onChange={(v) => setGoodsValue(v || undefined)} />
            <TextField label="Valuta merce" value={goodsCurrency} onChange={setGoodsCurrency} />
            <TextField label="Valuta offerta" value={quoteCurrency} onChange={setQuoteCurrency} />
            <NumField label="Margine %" value={marginPct} onChange={setMarginPct} />
            {Object.entries(fx).map(([c, r]) => (
              <NumField key={c} label={`1 ${c} = ? ${quoteCurrency}`} value={r} onChange={(v) => setFx({ ...fx, [c]: v })} />
            ))}
          </section>

          <section className="panel overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead className="bg-stone-50 text-left text-[12px] text-muted">
                <tr>
                  <th className="px-3 py-2 font-semibold">Voce</th>
                  <th className="px-2 py-2 font-semibold">Categoria</th>
                  <th className="px-2 py-2 font-semibold">Base</th>
                  <th className="px-2 py-2 text-right font-semibold">Tariffa</th>
                  <th className="px-2 py-2 font-semibold">Valuta</th>
                  <th className="px-2 py-2 text-right font-semibold">Minimo</th>
                  <th className="px-3 py-2 text-right font-semibold">Importo {quoteCurrency}</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {lines.map((l, i) => {
                  const priced = result?.lines.find((x) => x.code === l.code && x.label === l.label);
                  return (
                    <tr key={i}>
                      <td className="px-3 py-1.5">
                        <input className="field py-1" value={l.label} onChange={(e) => updLine(i, { label: e.target.value })} aria-label="Voce" />
                        <div className="mt-0.5 text-[11px] text-muted">{priced?.explain} · fonte {l.source}</div>
                      </td>
                      <td className="px-2">
                        <select className="field py-1" value={l.category} onChange={(e) => updLine(i, { category: e.target.value as CostLine['category'] })} aria-label="Categoria">
                          {Object.entries(CATS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2">
                        <select className="field py-1" value={l.basis} onChange={(e) => updLine(i, { basis: e.target.value as CostLine['basis'] })} aria-label="Base">
                          {Object.entries(BASES).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2">
                        <input className="field num w-24 py-1 text-right" inputMode="decimal" value={l.rate} onChange={(e) => updLine(i, { rate: Number(e.target.value.replace(',', '.')) || 0 })} aria-label="Tariffa" />
                      </td>
                      <td className="px-2">
                        <input className="field num w-16 py-1 uppercase" maxLength={3} value={l.currency} onChange={(e) => updLine(i, { currency: e.target.value.toUpperCase() })} aria-label="Valuta" />
                      </td>
                      <td className="px-2">
                        <input className="field num w-20 py-1 text-right" inputMode="decimal" value={l.minimum ?? ''} onChange={(e) => updLine(i, { minimum: e.target.value ? Number(e.target.value.replace(',', '.')) : undefined })} aria-label="Minimo" />
                      </td>
                      <td className="num px-3 text-right font-semibold">{priced ? fmtNum(priced.amountQuote) : '—'}</td>
                      <td className="pr-2">
                        <button aria-label="Rimuovi voce" className="text-stone-300 hover:text-red-700" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <button
              className="m-3 inline-flex items-center gap-1 text-[13px] font-semibold text-pine"
              onClick={() => setLines((ls) => [...ls, { code: `M${ls.length + 1}`, label: 'Nuova voce', category: 'other', basis: 'flat', rate: 0, currency: quoteCurrency, source: 'manuale' }])}
            >
              <Plus size={14} aria-hidden /> Aggiungi voce
            </button>
          </section>
        </div>

        <aside className="xl:sticky xl:top-6 xl:self-start">
          <div className="rounded-lg bg-ink p-5 text-paper">
            <div className="text-[13px] font-semibold text-stone-400">Prezzo al cliente</div>
            <div className="num text-[34px] font-semibold leading-tight">{money(result?.sellTotal, quoteCurrency)}</div>
            <div className="mt-1 text-[13px] text-stone-400">
              costi <span className="num text-paper">{money(result?.costTotal, quoteCurrency)}</span> + margine <span className="num text-ember">{money(result?.margin, quoteCurrency)}</span>
            </div>

            {result && result.costTotal > 0 && (
              <>
                <div className="mt-5 flex h-2.5 overflow-hidden rounded-full" role="img" aria-label="Ripartizione dei costi per categoria">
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
                        <dt className="flex items-center gap-2 text-stone-300">
                          <span className={`h-2 w-2 rounded-sm ${CAT_COLOR[k]}`} />
                          {CATS[k]}
                        </dt>
                        <dd className="num">{money(v, quoteCurrency)}</dd>
                      </div>
                    ))}
                </dl>
              </>
            )}
            {result?.warnings.map((w) => (
              <p key={w} className="mt-3 rounded bg-amber/20 px-2 py-1 text-[12px] text-orange-200">
                {w}
              </p>
            ))}
            {praticaId ? (
              <button className="btn mt-5 w-full bg-ember text-paper hover:bg-amber" onClick={save} disabled={!lines.length || busy === 'save'}>
                <Save size={16} aria-hidden /> Salva nella pratica
              </button>
            ) : (
              <p className="mt-5 text-[12px] text-stone-400">Apri il preventivo da una pratica per salvarlo come voci economiche.</p>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [s, setS] = useState(String(value));
  useEffect(() => {
    if (Number(s.replace(',', '.')) !== value) setS(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div>
      <label className="label">{label}</label>
      <input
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
