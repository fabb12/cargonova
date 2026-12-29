import { ChevronLeft, ChevronRight, MousePointer2, Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';

/**
 * Animazione guidata del manuale: una piccola schermata finta che avanza per passi, con un cursore e una didascalia.
 * Parte quando entra in vista e si ferma alla fine. Tutto dipende dal numero del passo, così si può andare avanti e indietro.
 */
export interface Passo {
  testo: string;
  /** Elemento indicato dal cursore: quello con `data-p` uguale a questo nome */
  punta?: string;
  /** Il cursore preme: l'effetto si vede nel passo successivo */
  clic?: boolean;
}

const menoMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Il tempo di leggere la didascalia e guardare l'effetto */
const durata = (p: Passo) => Math.max(3400, 1600 + p.testo.length * 48);

export function Scena({ titolo, finestra, passi, children }: { titolo: string; /** Titolo della finta finestra, passo per passo */ finestra: (n: number) => string; passi: Passo[]; children: (n: number) => ReactNode }) {
  const [n, setN] = useState(0);
  const [attiva, setAttiva] = useState(false);
  const [inVista, setInVista] = useState(false);
  const [cursore, setCursore] = useState<{ x: number; y: number }>();
  const riquadro = useRef<HTMLElement>(null);
  const palco = useRef<HTMLDivElement>(null);
  const partita = useRef(false);
  const passo = passi[n];
  const ultimo = n === passi.length - 1;

  useEffect(() => {
    const o = new IntersectionObserver(
      ([e]) => {
        setInVista(e.isIntersecting);
        if (!e.isIntersecting || partita.current || menoMovimento()) return;
        partita.current = true;
        setAttiva(true);
      },
      { threshold: 0.45 },
    );
    o.observe(riquadro.current!);
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    if (!attiva || !inVista) return;
    const id = setTimeout(() => (ultimo ? setAttiva(false) : setN(n + 1)), durata(passo));
    return () => clearTimeout(id);
  }, [attiva, inVista, n, ultimo, passo]);

  useLayoutEffect(() => {
    const p = palco.current!;
    const misura = () => {
      const bersaglio = passo.punta ? p.querySelector<HTMLElement>(`[data-p="${passo.punta}"]`) : null;
      if (!bersaglio) return;
      // Le posizioni «offset» ignorano gli spostamenti delle animazioni in corso
      // Un po' in basso a destra, per non coprire la scritta
      let x = bersaglio.offsetWidth * 0.82;
      let y = bersaglio.offsetHeight * 0.65;
      for (let e: HTMLElement | null = bersaglio; e && e !== p; e = e.offsetParent as HTMLElement | null) {
        x += e.offsetLeft;
        y += e.offsetTop;
      }
      setCursore({ x, y });
    };
    misura();
    const o = new ResizeObserver(misura);
    o.observe(p);
    return () => o.disconnect();
  }, [passo]);

  const vai = (k: number) => {
    partita.current = true;
    setAttiva(false);
    setN(k);
  };
  const avvia = () => {
    partita.current = true;
    if (attiva) return setAttiva(false);
    if (ultimo) setN(0);
    setAttiva(true);
  };
  const [Icona, comando] = attiva ? ([Pause, t('Pausa')] as const) : ultimo ? ([RotateCcw, t('Rivedi')] as const) : ([Play, t('Avvia')] as const);
  const tasto = 'flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-mint hover:text-pine disabled:pointer-events-none disabled:opacity-35';

  return (
    <section ref={riquadro} aria-label={t('Animazione: {0}', titolo)} className="panel mb-6 overflow-hidden print:hidden">
      {/* La schermata è solo da guardare: a chi usa un lettore di schermo bastano le didascalie */}
      <div aria-hidden inert className="select-none border-b border-rule bg-paper">
        <div className="flex items-center gap-1.5 border-b border-rule bg-surface px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky" />
          <span className="h-2.5 w-2.5 rounded-full bg-teal" />
          <span className="h-2.5 w-2.5 rounded-full bg-azione" />
          <span className="ml-2 truncate text-[12px] font-semibold text-muted">{finestra(n)}</span>
        </div>
        <div ref={palco} className="@container relative p-4 text-[14px]">
          {children(n)}
          {cursore && (
            <span className={`absolute left-0 top-0 z-20 transition duration-700 ease-in-out ${passo.punta ? '' : 'opacity-0'}`} style={{ transform: `translate(${cursore.x}px, ${cursore.y}px)` }}>
              {passo.clic && <span key={n} className="scena-clic absolute -left-5 -top-5 h-10 w-10 rounded-full border-2 border-teal bg-teal/30" />}
              <MousePointer2 size={24} className="relative -left-1 -top-1 fill-navy text-white drop-shadow-md" />
            </span>
          )}
        </div>
      </div>
      <div className="flex items-start gap-3 px-4 pt-3">
        <span className="num mt-0.5 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-lg bg-azione px-1 text-[12px] font-bold text-white">{n + 1}</span>
        {/* Didascalie sovrapposte: l'altezza è quella della più lunga e la pagina non salta */}
        <div className="grid flex-1 text-[15px] font-medium" aria-live={attiva ? 'off' : 'polite'}>
          {passi.map((p, i) => (
            <span key={i} aria-hidden={i !== n} className={`[grid-area:1/1] transition-opacity duration-300 ${i === n ? '' : 'invisible opacity-0'}`}>
              {p.testo}
            </span>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-1 px-3 pb-2 pt-1">
        <button type="button" className={`${tasto} bg-mint text-pine`} onClick={avvia} aria-label={comando} title={comando}>
          <Icona size={16} aria-hidden />
        </button>
        <button type="button" className={tasto} onClick={() => vai(n - 1)} disabled={n === 0} aria-label={t('Passo precedente')} title={t('Passo precedente')}>
          <ChevronLeft size={18} aria-hidden />
        </button>
        <button type="button" className={tasto} onClick={() => vai(n + 1)} disabled={ultimo} aria-label={t('Passo successivo')} title={t('Passo successivo')}>
          <ChevronRight size={18} aria-hidden />
        </button>
        <div className="ml-2 flex flex-1 gap-1" aria-hidden>
          {passi.map((_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i <= n ? 'bg-teal' : 'bg-stone-200'}`} />
          ))}
        </div>
        <span className="num ml-2 text-[12px] text-muted">{t('{0} di {1}', n + 1, passi.length)}</span>
      </div>
    </section>
  );
}

/** Compare o sparisce senza spostare il resto: il suo posto è sempre occupato. */
export function V({ se, dopo = 0, className = '', children }: { se: boolean; /** Ritardo in ms, per far entrare le voci una alla volta */ dopo?: number; className?: string; children: ReactNode }) {
  return (
    <div className={`transition duration-500 ${se ? '' : 'pointer-events-none translate-y-2 opacity-0'} ${className}`} style={{ transitionDelay: se ? `${dopo}ms` : '0ms' }}>
      {children}
    </div>
  );
}

/** Da 0 a 1 mentre `attivo`; subito 1 quando `fatto`. */
function useAvanzamento(attivo: boolean, fatto: boolean, ms: number) {
  const [f, setF] = useState(0);
  useEffect(() => {
    if (!attivo) return;
    if (menoMovimento()) return setF(1);
    const inizio = performance.now();
    let id = requestAnimationFrame(function giro(ora) {
      const x = Math.min(1, Math.max(0, (ora - inizio) / ms));
      setF(x);
      if (x < 1) id = requestAnimationFrame(giro);
    });
    return () => {
      cancelAnimationFrame(id);
      setF(0);
    };
  }, [attivo, ms]);
  return fatto ? 1 : attivo ? f : 0;
}

/** Testo battuto a macchina. La parte non ancora scritta occupa già il suo spazio. */
export function Scrivi({ testo, attivo, fatto, ms = 1800 }: { testo: string; attivo: boolean; fatto: boolean; ms?: number }) {
  const k = Math.round(useAvanzamento(attivo, fatto, ms) * testo.length);
  return (
    <>
      {testo.slice(0, k)}
      <span className="opacity-0">{testo.slice(k)}</span>
    </>
  );
}

/** Un numero che scorre fino al nuovo valore. */
export function useScorri(meta: number, ms = 900) {
  const [v, setV] = useState(meta);
  const ora = useRef(meta);
  useEffect(() => {
    const da = ora.current;
    if (da === meta) return;
    const metti = (x: number) => setV((ora.current = x));
    if (menoMovimento()) return metti(meta);
    const inizio = performance.now();
    let id = requestAnimationFrame(function giro(adesso) {
      const x = Math.min(1, Math.max(0, (adesso - inizio) / ms));
      metti(x === 1 ? meta : da + (meta - da) * (1 - (1 - x) ** 3));
      if (x < 1) id = requestAnimationFrame(giro);
    });
    return () => cancelAnimationFrame(id);
  }, [meta, ms]);
  return v;
}
