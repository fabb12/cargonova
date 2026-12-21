import type { Dashboard } from '../api';

/** Colori e larghezze dei livelli come nella slide 3 della presentazione. */
export const TIER_STYLE: Record<number, { bg: string; sub: string; width: string }> = {
  1: { bg: 'bg-amber', sub: 'text-orange-100', width: '52%' },
  2: { bg: 'bg-pine', sub: 'text-emerald-100', width: '64%' },
  3: { bg: 'bg-teal', sub: 'text-emerald-100', width: '76%' },
  4: { bg: 'bg-harbor', sub: 'text-slate-200', width: '88%' },
  5: { bg: 'bg-ink', sub: 'text-orange-200', width: '100%' },
};

interface Props {
  levels: Dashboard['livelli'];
  selected?: number;
  onSelect?: (n: number | undefined) => void;
}

/**
 * La piramide operativa: ogni banda è un livello del workflow, il numero a destra
 * conta le pratiche aperte in quel livello. Cliccare una banda filtra il manifesto.
 */
export function Pyramid({ levels, selected, onSelect }: Props) {
  return (
    <ol className="flex flex-col items-center gap-2" aria-label="Pratiche aperte per livello">
      {levels.map((l) => {
        const s = TIER_STYLE[l.n];
        const active = selected === l.n;
        const dim = selected !== undefined && !active;
        return (
          <li key={l.n} className="w-full" style={{ maxWidth: s.width }}>
            <button
              type="button"
              onClick={() => onSelect?.(active ? undefined : l.n)}
              aria-pressed={active}
              className={`tier group flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-paper transition-opacity md:py-3.5 ${s.bg} ${dim ? 'opacity-35' : ''} ${active ? 'ring-2 ring-ember ring-offset-2 ring-offset-paper' : ''}`}
            >
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-extrabold md:text-[16px]">
                  {l.n}. {l.area} <span className="hidden font-medium opacity-80 sm:inline">· {l.name}</span>
                </span>
                <span className={`block text-[12px] font-semibold ${s.sub}`}>
                  Step {l.steps[0]}–{l.steps[l.steps.length - 1]} → {l.output}
                </span>
              </span>
              <span className="num shrink-0 text-[26px] font-semibold leading-none md:text-[30px]" aria-label={`${l.pratiche} pratiche`}>
                {l.pratiche}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
