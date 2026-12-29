import { t, ts } from '../i18n';
import { Aiuto, VaiAlManuale } from '../components/Aiuto';
import { MODE_LABELS, rfqMissingFields, type RfqExtraction } from '@cargonova/core';
import { AlertTriangle, Bot, FilePlus2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api';
import { runLocal } from '../local-llm';
import { EngineNote, Lane, PageHeader, Spinner, fmtNum, useToast } from '../components/ui';

const EXAMPLE = `Buongiorno,
vi chiediamo una quotazione per spedizione via mare LCL da La Spezia a Mumbai, resa FOB.
Merce: valvole industriali, 5 casse 120x100x90 cm, peso lordo totale 3.400 kg.
Valore merce 54000 EUR, ci serve anche l'assicurazione.
Merce pronta il 18/01/2027.

Cordiali saluti
Elena Marchetti
Idraulica Ligure SpA
e.marchetti@idraulicaligure.it`;

export function NuovaRichiestaPage() {
  const nav = useNavigate();
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'parse' | 'save'>();
  const [rfq, setRfq] = useState<RfqExtraction>();
  const [engine, setEngine] = useState<{ provider: string; model: string; fallback: boolean }>();

  async function parse() {
    setBusy('parse');
    try {
      const r = await api.parseRfq(text);
      if (r.clientSide) {
        const local = await runLocal.rfq(r.model, text);
        setRfq(local.data);
        setEngine({ provider: 'local', model: r.model, fallback: false });
      } else {
        setRfq(r.data);
        setEngine({ provider: r.provider, model: r.model, fallback: r.fallback });
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(undefined);
    }
  }

  async function create() {
    if (!rfq) return;
    setBusy('save');
    try {
      const { id } = await api.createPratica({ rfq: { ...rfq, missingFields: rfqMissingFields(rfq) }, rfqText: text, origine: 'manuale' });
      toast(t('Pratica aperta in bozza'));
      nav(`/pratiche/${id}`);
    } catch (e) {
      toast((e as Error).message, 'error');
      setBusy(undefined);
    }
  }

  const upd = (fn: (r: RfqExtraction) => void) => {
    if (!rfq) return;
    const copy = structuredClone(rfq);
    fn(copy);
    copy.missingFields = rfqMissingFields(copy);
    setRfq(copy);
  };
  const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')));

  return (
    <>
      <PageHeader title={t('Nuova richiesta')} subtitle={t("Incolla l'email del cliente: l'LLM estrae merce, pesi, tratta e Incoterm, tu controlli e apri la pratica.")} actions={<VaiAlManuale sezione="nuova-richiesta" />} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="flex flex-col gap-3">
          <label className="label" htmlFor="rfq">
            {t('Email del cliente')}
          </label>
          <textarea id="rfq" className="field code min-h-[340px] text-[13.5px] leading-6" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Incolla qui il testo della richiesta di quotazione')} />
          <div className="flex flex-wrap gap-2">
            <button className="btn-ai" onClick={parse} disabled={text.trim().length < 10 || !!busy}>
              <Bot size={16} aria-hidden /> {busy === 'parse' ? t('Leggo la richiesta…') : t('Leggi la richiesta')}
            </button>
            {!text && (
              <button className="btn-ghost" onClick={() => setText(EXAMPLE)}>
                {t('Usa un esempio')}
              </button>
            )}
          </div>
        </section>

        <section aria-live="polite">
          {busy === 'parse' && <Spinner label={t('Estrazione in corso')} />}
          {!rfq && !busy && (
            <div className="flex h-full min-h-[200px] items-center justify-center rounded-lg border border-dashed border-rule p-8 text-center text-muted">
              {t('La scheda RFQ comparirà qui, pronta da controllare.')}
            </div>
          )}
          {rfq && (
            <div className="panel p-5">
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <Lane from={rfq.origin} to={rfq.destination} big />
                  <p className="mt-1 text-[14px] text-muted">{rfq.summary}</p>
                </div>
              </div>
              <EngineNote {...engine} />

              {rfq.missingFields.length > 0 && (
                <div className="my-4 rounded-md border border-amber/30 bg-peach px-4 py-3 text-[14px]">
                  <div className="mb-1 flex items-center gap-2 font-bold text-amber">
                    <AlertTriangle size={16} aria-hidden /> {t('Dati mancanti')} <Aiuto su={t('Dati mancanti')}>{t('Informazioni che servono per quotare e che il cliente non ha scritto. Puoi aprire comunque la pratica e chiederle con una bozza di mail.')}</Aiuto>
                  </div>
                  <ul className="list-disc pl-5 text-ink">
                    {rfq.missingFields.map((m) => (
                      <li key={m}>{ts(m)}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[13px] text-muted">{t("Puoi completarli qui o aprire la pratica e generare l'email di richiesta al cliente.")}</p>
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="label">{t('Cliente')}</label>
                  <input className="field" value={rfq.customer.company ?? ''} placeholder={t('Azienda')} onChange={(e) => upd((r) => (r.customer.company = e.target.value || null))} />
                </div>
                <input className="field" value={rfq.customer.name ?? ''} placeholder={t('Referente')} aria-label={t('Referente')} onChange={(e) => upd((r) => (r.customer.name = e.target.value || null))} />
                <input className="field" value={rfq.customer.email ?? ''} placeholder="Email" aria-label="Email" onChange={(e) => upd((r) => (r.customer.email = e.target.value || null))} />
                <div>
                  <label className="label">{t('Modalità')}</label>
                  <select className="field" value={rfq.mode} onChange={(e) => upd((r) => (r.mode = e.target.value as RfqExtraction['mode']))}>
                    <option value="unknown">{t('Da definire')}</option>
                    {Object.entries(MODE_LABELS).map(([k, l]) => (
                      <option key={k} value={k}>
                        {ts(l)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Incoterm</label>
                  <input className="field code uppercase" value={rfq.incoterm ?? ''} onChange={(e) => upd((r) => (r.incoterm = e.target.value.toUpperCase() || null))} />
                </div>
                <div>
                  <label className="label">{t('Origine')}</label>
                  <input className="field" value={rfq.origin.city ?? ''} onChange={(e) => upd((r) => (r.origin.city = e.target.value || null))} />
                </div>
                <div>
                  <label className="label">{t('Destinazione')}</label>
                  <input className="field" value={rfq.destination.city ?? ''} onChange={(e) => upd((r) => (r.destination.city = e.target.value || null))} />
                </div>
                <div>
                  <label className="label">{t('Peso lordo kg')}</label>
                  <input className="field num" inputMode="decimal" value={rfq.cargo.totalGrossKg ?? ''} onChange={(e) => upd((r) => (r.cargo.totalGrossKg = numOrNull(e.target.value)))} />
                </div>
                <div>
                  <label className="label">{t('Volume m³')}</label>
                  <input className="field num" inputMode="decimal" value={rfq.cargo.totalCbm ?? ''} onChange={(e) => upd((r) => (r.cargo.totalCbm = numOrNull(e.target.value)))} />
                </div>
                <div>
                  <label className="label">{t('Merce pronta')}</label>
                  <input className="field" type="date" value={rfq.readyDate ?? ''} onChange={(e) => upd((r) => (r.readyDate = e.target.value || null))} />
                </div>
                <label className="mt-6 flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={rfq.cargo.adr.dangerous} onChange={(e) => upd((r) => (r.cargo.adr.dangerous = e.target.checked))} className="h-4 w-4 accent-amber" />
                  {t('Merce pericolosa')}
                </label>
              </div>

              {rfq.cargo.packages.length > 0 && (
                <p className="mt-4 text-[13px] text-muted">
                  {t('Colli:')}
                  {rfq.cargo.packages.map((p, i) => (
                    <span key={i} className="num">
                      {p.count} {p.type ?? t('colli')} {p.lengthCm ? `${fmtNum(p.lengthCm, 0)}×${fmtNum(p.widthCm, 0)}×${fmtNum(p.heightCm, 0)} cm` : ''}
                      {i < rfq.cargo.packages.length - 1 ? '; ' : ''}
                    </span>
                  ))}
                  {rfq.cargo.description ? ` · ${rfq.cargo.description}` : ''}
                </p>
              )}

              <button className="btn-primary mt-5 w-full" onClick={create} disabled={busy === 'save'}>
                <FilePlus2 size={16} aria-hidden /> {busy === 'save' ? t('Apro la pratica…') : t('Apri la pratica')}
              </button>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
