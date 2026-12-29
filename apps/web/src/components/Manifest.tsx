import { t, ts } from '../i18n';
import { STEPS } from '@cargonova/core';
import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router';
import type { Pratica } from '../api';
import { DirezioneTag, Lane, ModeIcon, fmtNum, modeLabel, money } from './ui';

export { PhaseProgress as StepTicks } from './Phases';
import { PhaseProgress } from './Phases';

const STATO: Record<Pratica['stato'], string> = {
  bozza: 'bg-peach text-amber',
  attiva: 'bg-mint text-pine',
  chiusa: 'bg-stone-100 text-stone-600',
  persa: 'bg-red-50 text-red-700',
};

export function Manifest({ rows }: { rows: Pratica[] }) {
  if (!rows.length)
    return (
      <div className="panel px-6 py-10 text-center text-muted">
        {t('Nessuna pratica qui.')} <Link to="/nuova" className="font-semibold text-pine underline">{t('Incolla una richiesta cliente')}</Link> {t('per aprirne una.')}
      </div>
    );
  return (
    <div className="panel overflow-hidden">
      <table className="w-full text-left text-[14px]">
        <thead className="hidden bg-mint/50 text-[12px] font-semibold text-muted xl:table-header-group">
          <tr>
            <th className="px-4 py-2.5 font-semibold">File</th>
            <th className="px-4 py-2.5 font-semibold">{t('Cliente')}</th>
            <th className="px-4 py-2.5 font-semibold">{t('Tratta')}</th>
            <th className="px-4 py-2.5 font-semibold">{t('Merce')}</th>
            <th className="px-4 py-2.5 font-semibold">{t('Fase')}</th>
            <th className="px-4 py-2.5 text-right font-semibold">{t('Costo')}</th>
            <th className="px-4 py-2.5 text-right font-semibold">{t('Offerta')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {rows.map((p) => {
            const done = p.stepCompletati ?? 0;
            const next = STEPS.find((s) => s.n === done + 1);
            return (
              <tr key={p.id} className="group relative grid grid-cols-2 gap-x-4 gap-y-2 px-4 py-4 transition-colors hover:bg-mint/40 md:grid-cols-4 md:px-5 xl:table-row">
                <td className="col-span-2 md:col-span-1 xl:table-cell xl:px-4 xl:py-3">
                  <Link to={`/pratiche/${p.id}`} className={`${p.numeroFile ? 'code font-semibold text-ink' : 'text-[13px] font-medium text-muted'} after:absolute after:inset-0 group-hover:text-pine`}>
                    {p.numeroFile ?? t('Nuova pratica')}
                  </Link>
                  <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATO[p.stato]}`}>{ts(p.stato)}</span>
                </td>
                <td className="col-span-2 md:col-span-1 xl:table-cell xl:px-4 xl:py-3">
                  <div className="font-semibold">{p.clienteAzienda ?? p.clienteNome ?? p.clienteEmail ?? t('Cliente da definire')}</div>
                </td>
                <td className="col-span-2 md:col-span-1 xl:table-cell xl:px-4 xl:py-3">
                  <span className="inline-flex items-center gap-2">
                    <ModeIcon mode={p.modalita} className="text-stone-500" />
                    <Lane from={p.origine} to={p.destinazione} />
                  </span>
                  <div className="text-[12px] text-muted">
                    <DirezioneTag direzione={p.direzione} /> {modeLabel(p.modalita)} · {p.incoterm ?? 'Incoterm ?'}
                  </div>
                </td>
                <td className="col-span-2 md:col-span-1 xl:table-cell xl:px-4 xl:py-3">
                  <span className="num">{fmtNum(p.pesoKg, 0)} kg</span>
                  <span className="num text-muted"> · {fmtNum(p.cbm, 2)} m³</span>
                  {p.adr && (
                    <span className="ml-2 inline-flex items-center gap-1 rounded bg-red-50 px-1.5 text-[11px] font-bold text-red-700">
                      <AlertTriangle size={11} aria-hidden /> ADR
                    </span>
                  )}
                </td>
                <td className="col-span-2 xl:table-cell xl:px-4 xl:py-3">
                  <PhaseProgress done={done} />
                  <div className="mt-0.5 text-[12px] text-muted">{next ? t('Prossimo: {0}', ts(next.title)) : t('Pratica chiusa')}</div>
                </td>
                <td className="num xl:table-cell xl:px-4 xl:py-3 xl:text-right">
                  <span className="mr-1 text-[12px] text-muted xl:hidden">{t('Costo')}</span>
                  {money(p.costoPreventivo, p.valuta)}
                  {p.costoConsuntivo != null && (
                    <div className={`text-[12px] ${p.costoPreventivo != null && p.costoConsuntivo > p.costoPreventivo ? 'text-red-700' : 'text-muted'}`}>{t('fatture {0}', money(p.costoConsuntivo, p.valuta))}</div>
                  )}
                </td>
                <td className="num xl:table-cell xl:px-4 xl:py-3 xl:text-right">
                  <span className="mr-1 text-[12px] text-muted xl:hidden">{t('Offerta')}</span>
                  <span className="font-semibold">{money(p.totaleOfferta, p.valuta)}</span>
                  {p.totaleOfferta != null && p.costoPreventivo != null && <div className={`text-[12px] ${p.totaleOfferta < p.costoPreventivo ? 'text-red-700' : 'text-pine'}`}>{t('margine {0}', money(p.totaleOfferta - p.costoPreventivo, p.valuta))}</div>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
