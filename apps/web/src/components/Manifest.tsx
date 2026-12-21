import { STEPS } from '@cargonova/core';
import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router';
import type { Pratica } from '../api';
import { TIER_STYLE } from './Pyramid';
import { Lane, ModeIcon, fmtNum, modeLabel, money } from './ui';

/** 15 tacche raggruppate per livello: lo stato della pratica in un colpo d'occhio. */
export function StepTicks({ done }: { done: number }) {
  return (
    <span className="inline-flex items-center gap-[5px]" role="img" aria-label={`${done} step su 15 completati`}>
      {[1, 2, 3, 4, 5].map((lv) => (
        <span key={lv} className="inline-flex gap-[2px]">
          {STEPS.filter((s) => s.level === lv).map((s) => (
            <span key={s.n} className={`h-3.5 w-[5px] rounded-[1px] ${s.n <= done ? TIER_STYLE[lv].bg : 'bg-stone-200'}`} />
          ))}
        </span>
      ))}
    </span>
  );
}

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
        Nessuna pratica qui. <Link to="/nuova" className="font-semibold text-pine underline">Incolla una richiesta cliente</Link> per aprirne una.
      </div>
    );
  return (
    <div className="panel overflow-hidden">
      <table className="w-full text-left text-[14px]">
        <thead className="hidden bg-stone-50 text-[12px] font-semibold text-muted md:table-header-group">
          <tr>
            <th className="px-4 py-2.5 font-semibold">File</th>
            <th className="px-4 py-2.5 font-semibold">Cliente</th>
            <th className="px-4 py-2.5 font-semibold">Tratta</th>
            <th className="px-4 py-2.5 font-semibold">Merce</th>
            <th className="px-4 py-2.5 font-semibold">Avanzamento</th>
            <th className="px-4 py-2.5 text-right font-semibold">Offerta</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {rows.map((p) => {
            const done = p.stepCompletati ?? 0;
            const next = STEPS.find((s) => s.n === done + 1);
            return (
              <tr key={p.id} className="group relative block hover:bg-stone-50 md:table-row">
                <td className="block px-4 pt-3 md:table-cell md:py-3">
                  <Link to={`/pratiche/${p.id}`} className="num font-semibold text-ink after:absolute after:inset-0 group-hover:text-pine">
                    {p.numeroFile ?? 'Senza n° file'}
                  </Link>
                  <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATO[p.stato]}`}>{p.stato}</span>
                </td>
                <td className="block px-4 md:table-cell md:py-3">
                  <div className="font-semibold">{p.clienteAzienda ?? p.clienteNome ?? p.clienteEmail ?? 'Cliente da definire'}</div>
                </td>
                <td className="block px-4 md:table-cell md:py-3">
                  <span className="inline-flex items-center gap-2">
                    <ModeIcon mode={p.modalita} className="text-stone-500" />
                    <Lane from={p.origine} to={p.destinazione} />
                  </span>
                  <div className="text-[12px] text-muted">
                    {modeLabel(p.modalita)} · {p.incoterm ?? 'Incoterm ?'}
                  </div>
                </td>
                <td className="block px-4 md:table-cell md:py-3">
                  <span className="num">{fmtNum(p.pesoKg, 0)} kg</span>
                  <span className="num text-muted"> · {fmtNum(p.cbm, 2)} m³</span>
                  {p.adr && (
                    <span className="ml-2 inline-flex items-center gap-1 rounded bg-red-50 px-1.5 text-[11px] font-bold text-red-700">
                      <AlertTriangle size={11} aria-hidden /> ADR
                    </span>
                  )}
                </td>
                <td className="block px-4 md:table-cell md:py-3">
                  <StepTicks done={done} />
                  <div className="mt-1 text-[12px] text-muted">{next ? `Prossimo: ${next.n}. ${next.title}` : 'Pratica chiusa'}</div>
                </td>
                <td className="num block px-4 pb-3 font-semibold md:table-cell md:py-3 md:text-right">{money(p.totaleOfferta, p.valuta)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
