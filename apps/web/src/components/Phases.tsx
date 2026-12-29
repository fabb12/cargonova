import { t, ts } from '../i18n';
import { LEVELS, STEPS } from '@cargonova/core';
import type { Dashboard } from '../api';

/** Avanzamento per fasi: 5 segmenti, ognuno riempito in base agli step completati della fase. */
export function PhaseProgress({ done, showLabel = true }: { done: number; showLabel?: boolean }) {
  const current = STEPS.find((s) => s.n === done + 1);
  const phase = LEVELS.find((l) => l.n === current?.level);
  return (
    <div className="min-w-[150px]">
      <div className="flex gap-1" role="img" aria-label={t('{0} step su 15 completati', done)}>
        {LEVELS.map((l) => {
          const steps = STEPS.filter((s) => s.level === l.n);
          const filled = steps.filter((s) => s.n <= done).length / steps.length;
          return (
            <span key={l.n} className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-200">
              <span className="block h-full rounded-full bg-linear-to-r from-azione to-teal transition-[width] duration-500" style={{ width: `${filled * 100}%` }} />
            </span>
          );
        })}
      </div>
      {showLabel && (
        <div className="mt-1.5 flex justify-between text-[12px] text-muted">
          <span>{phase ? ts(phase.area) : t('Completata')}</span>
          <span className="num">{done}/15</span>
        </div>
      )}
    </div>
  );
}

/** Pipeline delle pratiche aperte per fase. Selezionare una fase filtra l'elenco. */
export function Pipeline({ levels, selected, onSelect }: { levels: Dashboard['livelli']; selected?: number; onSelect: (n: number | undefined) => void }) {
  const total = levels.reduce((a, l) => a + l.pratiche, 0) || 1;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {levels.map((l) => {
        const active = selected === l.n;
        return (
          <button
            key={l.n}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(active ? undefined : l.n)}
            className={`panel flex flex-col px-4 pb-4 pt-3.5 text-left transition duration-150 last:col-span-2 hover:-translate-y-0.5 hover:border-teal active:translate-y-0 md:last:col-span-1 ${active ? 'border-teal! bg-mint! ring-2 ring-teal/30' : ''}`}
          >
            <span className="flex items-center gap-2 text-[13px] md:max-lg:flex-col md:max-lg:items-start font-semibold text-muted">
              <span className={`num flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[12px] ${active ? 'bg-azione text-white' : 'bg-mint text-pine'}`}>{l.n}</span>
              {ts(l.area)}
            </span>
            <span className="num mt-2 block text-[32px] font-extrabold leading-none text-ink">{l.pratiche}</span>
            <span className="mb-3 mt-1 block text-[12px] text-muted">{ts(l.name)}</span>
            <span className="mt-auto block h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
              <span className="block h-full rounded-full bg-linear-to-r from-azione to-teal transition-[width] duration-500" style={{ width: `${(l.pratiche / total) * 100}%` }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
