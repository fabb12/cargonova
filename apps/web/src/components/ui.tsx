import { LOCALE, lingua, t, ts } from '../i18n';
import { ACTOR_LABELS, DIREZIONE_LABELS, MACROS, MODE_LABELS, type Actor, type TransportMode } from '@cargonova/core';
import { Bot, Database, Eye, Plane, Plug, Ship, TrainFront, Truck, User, X, Zap, Container, LoaderCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

/* ------------------------------ dati asincroni ------------------------------ */

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fnRef.current());
      setError(undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, setData, error, loading, reload };
}

/* ---------------------------------- toast ----------------------------------- */

type ToastKind = 'ok' | 'error' | 'ai';
const ToastCtx = createContext<(msg: string, kind?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; kind: ToastKind }[]>([]);
  const push = useCallback((msg: string, kind: ToastKind = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, msg: ts(msg), kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto max-w-md rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ring-1 ring-white/15 ${
              t.kind === 'error' ? 'bg-red-600 text-white' : t.kind === 'ai' ? 'bg-llm text-white' : 'bg-navy text-white'
            }`}
          >
            {t.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ------------------------------- elementi base ------------------------------ */

const ACTOR_STYLE: Record<Actor, string> = {
  db: 'bg-mint text-pine ring-pine/20',
  api: 'bg-mint text-harbor ring-harbor/20',
  llm: 'bg-peach text-amber ring-amber/25',
  vision: 'bg-peach text-amber ring-amber/25',
  human: 'bg-stone-100 text-stone-700 ring-stone-400/40',
};
const ACTOR_ICON: Record<Actor, typeof Database> = { db: Database, api: Plug, llm: Bot, vision: Eye, human: User };

const ACTOR_AIUTO: Record<Actor, string> = {
  db: t('Lo fa il programma con calcoli e controlli fissi'),
  api: t('Arriva da un servizio esterno, come vettori o CargoWise'),
  llm: t('Lo prepara l’intelligenza artificiale: controlla il risultato'),
  vision: t('L’intelligenza artificiale legge un’immagine: controlla il risultato'),
  human: t('Serve una tua decisione'),
};

export function ActorTag({ actor }: { actor: Actor }) {
  const Icon = ACTOR_ICON[actor];
  return (
    <span title={ACTOR_AIUTO[actor]} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset ${ACTOR_STYLE[actor]}`}>
      <Icon size={12} strokeWidth={2.4} aria-hidden />
      {ts(ACTOR_LABELS[actor])}
    </span>
  );
}

const MODE_ICON: Record<string, typeof Plane> = { air: Plane, sea_lcl: Ship, sea_fcl: Container, road: Truck, rail: TrainFront, express: Zap };

export function ModeIcon({ mode, size = 16, className = '' }: { mode?: string | null; size?: number; className?: string }) {
  const Icon = (mode && MODE_ICON[mode]) || Ship;
  return <Icon size={size} className={className} aria-label={mode ? ts(MODE_LABELS[mode as TransportMode]) : t('Modalità non indicata')} />;
}

export function modeLabel(mode?: string | null) {
  return mode ? ts(MODE_LABELS[mode as TransportMode] ?? mode) : t('Da definire');
}

/** Tratta in codici UN/LOCODE, come sulle etichette cargo. */
export function Lane({ from, to, big = false }: { from?: { unlocode?: string | null; city?: string | null } | null; to?: { unlocode?: string | null; city?: string | null } | null; big?: boolean }) {
  const code = (p?: { unlocode?: string | null; city?: string | null } | null) => p?.unlocode ?? p?.city?.slice(0, 5).toUpperCase() ?? '?????';
  return (
    <span className={`code inline-flex items-baseline gap-2 font-semibold tracking-tight ${big ? 'text-3xl md:text-4xl' : 'text-[14px]'}`}>
      <span>{code(from)}</span>
      <span className={`text-stone-400 ${big ? 'text-2xl' : ''}`} aria-label={t('verso')}>
        ⟶
      </span>
      <span>{code(to)}</span>
    </span>
  );
}

export function money(n: number | null | undefined, ccy = 'CHF') {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return new Intl.NumberFormat(lingua === 'it' ? 'it-CH' : 'en-CH', { style: 'currency', currency: ccy, maximumFractionDigits: 2 }).format(n);
}

export function fmtNum(n: number | null | undefined, digits = 2) {
  if (n === null || n === undefined) return '—';
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: digits }).format(n);
}

export function fmtDate(s?: string | null) {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString(LOCALE, { day: '2-digit', month: 'short', year: 'numeric' });
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-muted">
      <LoaderCircle size={16} className="animate-spin" aria-hidden />
      {label}
    </span>
  );
}

/** Segnaposto con la forma dell'elenco che sta arrivando. */
export function Scheletro({ label, righe = 5 }: { label: string; righe?: number }) {
  return (
    <div role="status" className="panel divide-y divide-rule overflow-hidden">
      <span className="sr-only">{label}</span>
      {Array.from({ length: righe }, (_, i) => (
        <div key={i} className="scheletro flex items-center gap-4 px-5 py-4" style={{ animationDelay: `${i * 90}ms` }} aria-hidden>
          <span className="h-9 w-9 shrink-0 rounded-xl bg-stone-200" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-2/5 rounded-full bg-stone-200" />
            <span className="block h-2.5 w-3/5 rounded-full bg-stone-100" />
          </span>
        </div>
      ))}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight md:text-[32px]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-[70ch] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function ErrorNote({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <span>{ts(error)}</span>
      {onRetry && (
        <button className="font-semibold underline" onClick={onRetry}>
          {t('Riprova')}
        </button>
      )}
    </div>
  );
}

/** Indica quale motore ha prodotto un risultato (e se è il parser demo). */
export function EngineNote({ provider, model, fallback }: { provider?: string; model?: string; fallback?: boolean }) {
  if (!provider) return null;
  if (provider === 'demo' && import.meta.env.VITE_DEMO === '1')
    return (
      <p className="rounded-md bg-mint px-3 py-2 text-[13px] text-harbor">
        {t("Versione dimostrativa: lettura con il parser a regole. Claude, GPT e Gemini lavorano nell'app online su Cloudflare.")}
      </p>
    );
  if (provider === 'demo')
    return (
      <p className="rounded-md bg-peach px-3 py-2 text-[13px] text-amber">
        {t('Letto con il parser a regole{0}. Aggiungi una chiave in Impostazioni per usare un LLM.', fallback ? t(' perché manca la chiave API del modello scelto') : '')}
      </p>
    );
  return (
    <p className="text-[13px] text-muted">
      {t('Letto da')} <span className="num text-amber">{model}</span>
    </p>
  );
}

/** confirm() non funziona nei frame sandbox (demo online): lì l'azione procede. */
export function ask(msg: string): boolean {
  if (import.meta.env.VITE_DEMO === '1') return true;
  return window.confirm(msg);
}

/* ------------------------------ macro divisione ----------------------------- */

const MACRO_ICON = { mare: Ship, aereo: Plane, terra: Truck, treno: TrainFront };

/** Mare / Aereo / Terra / Treno, con conteggi facoltativi. Stringa vuota = tutte. */
export function MacroTabs({ value, onChange, counts, tutte = true }: { value: string; onChange: (v: string) => void; counts?: Record<string, number>; tutte?: boolean }) {
  return (
    <div role="group" aria-label={t('Divisione')} className={`grid w-full gap-1 rounded-xl bg-mint p-1 sm:inline-grid sm:w-auto ${tutte ? 'grid-cols-5' : 'grid-cols-4'}`}>
      {[...(tutte ? [{ id: '', label: t('Tutte') }] : []), ...MACROS].map((m) => {
        const Icon = MACRO_ICON[m.id as keyof typeof MACRO_ICON];
        const on = value === m.id;
        return (
          <button key={m.id} type="button" aria-pressed={on} onClick={() => onChange(m.id)} className={`inline-flex items-center justify-center gap-1 rounded-lg px-1 py-2 text-[14px] font-semibold transition-colors sm:gap-2 sm:px-4 ${on ? 'segmento' : 'text-muted hover:text-ink'}`}>
            {Icon && <Icon size={16} className="hidden sm:block" aria-hidden />}
            {ts(m.label)}
            {counts && m.id && <span className="num text-[12px] text-muted">{counts[m.id] ?? 0}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function DirezioneTag({ direzione }: { direzione?: 'import' | 'export' | null }) {
  if (!direzione) return null;
  return <span title={t('Import o export rispetto al paese della vostra sede')} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${direzione === 'import' ? 'bg-mint text-harbor' : 'bg-peach text-amber'}`}>{ts(DIREZIONE_LABELS[direzione])}</span>;
}

/** Segnala i dati finti prodotti dai simulatori. */
export function SimulatoTag() {
  return <span title={t('Dati inventati per provare l’app: non usarli con un cliente')} className="rounded bg-peach px-1.5 py-0.5 text-[11px] font-bold text-amber">{t('Dati simulati')}</span>;
}

/** Finestra modale nativa: gestisce da sola focus, Esc e sfondo. */
export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`m-auto max-h-[92dvh] w-[calc(100%-2rem)] overflow-auto rounded-3xl border border-rule bg-surface p-0 text-ink shadow-2xl backdrop:bg-navy/60 backdrop:backdrop-blur-sm ${wide ? 'max-w-4xl' : 'max-w-xl'}`}
    >
      <div className="flex items-center justify-between gap-4 border-b border-rule px-5 py-3">
        <h2 className="text-[18px] font-bold">{title}</h2>
        <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-mint hover:text-ink" aria-label={t('Chiudi')}>
          <X size={18} />
        </button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}
