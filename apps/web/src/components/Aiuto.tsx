import { BookOpen, CircleHelp } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { t } from '../i18n';

/**
 * «?» con una spiegazione breve: passaggio del mouse, tasto Tab o tocco. Il riquadro usa il Popover API, così sta sopra
 * anche alle finestre modali. È uno span e non un button perché deve funzionare anche nei moduli disabilitati.
 */
export function Aiuto({ su, children, chiaro = false }: { su: string; children: ReactNode; chiaro?: boolean }) {
  const id = useId();
  const segno = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const [aperto, setAperto] = useState(false);

  useEffect(() => {
    const b = box.current;
    const s = segno.current;
    if (!aperto || !b || !s) return;
    b.showPopover?.();
    const r = s.getBoundingClientRect();
    const larghezza = b.offsetWidth;
    b.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - larghezza / 2, window.innerWidth - larghezza - 8))}px`;
    b.style.top = r.bottom + b.offsetHeight + 14 > window.innerHeight ? `${Math.max(8, r.top - b.offsetHeight - 6)}px` : `${r.bottom + 6}px`;
    const chiudi = () => setAperto(false);
    const fuori = (e: Event) => !s.contains(e.target as Node) && chiudi();
    window.addEventListener('scroll', chiudi, true);
    window.addEventListener('pointerdown', fuori);
    return () => {
      window.removeEventListener('scroll', chiudi, true);
      window.removeEventListener('pointerdown', fuori);
      b.hidePopover?.();
    };
  }, [aperto]);

  return (
    <>
      <span
        ref={segno}
        role="button"
        tabIndex={0}
        aria-label={t('Aiuto: {0}', su)}
        aria-describedby={aperto ? id : undefined}
        className={`inline-flex shrink-0 cursor-help rounded-full align-middle ${chiaro ? 'text-sky-100/70 hover:text-white' : 'text-stone-400 hover:text-pine'}`}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setAperto(true)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setAperto(false)}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setAperto(true)}
        onBlur={() => setAperto(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setAperto((x) => (window.matchMedia('(hover: hover)').matches ? true : !x));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && aperto) {
            e.preventDefault();
            e.stopPropagation();
            setAperto(false);
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setAperto((x) => !x);
          }
        }}
      >
        <CircleHelp size={14} aria-hidden />
      </span>
      <span ref={box} id={id} role="tooltip" popover="manual" className="m-0 w-max max-w-[min(300px,calc(100vw-16px))] rounded-lg bg-navy ring-1 ring-white/15 px-3 py-2 text-left text-[13px] font-normal normal-case leading-snug text-white shadow-xl">
        {children}
      </span>
    </>
  );
}

/** Etichetta di un campo con la sua spiegazione. */
export function Etichetta({ per, children, aiuto }: { per?: string; children: string; aiuto?: string }) {
  if (!aiuto)
    return (
      <label className="label" htmlFor={per}>
        {children}
      </label>
    );
  return (
    <span className="mb-1 flex items-center gap-1">
      <label className="label mb-0! min-w-0" htmlFor={per}>
        {children}
      </label>
      <Aiuto su={children}>{aiuto}</Aiuto>
    </span>
  );
}

/** Collegamento alla parte del manuale che spiega la pagina. */
export function VaiAlManuale({ sezione }: { sezione: string }) {
  return (
    <Link to={`/manuale#${sezione}`} className="btn-ghost">
      <BookOpen size={15} aria-hidden /> {t('Manuale')}
    </Link>
  );
}
