import { Calculator, FilePlus2, Inbox, LayoutDashboard, ListChecks, Settings, WifiOff } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { NavLink, Outlet } from 'react-router';

const NAV = [
  { to: '/', label: 'Panoramica', icon: LayoutDashboard, end: true },
  { to: '/pratiche', label: 'Pratiche', icon: ListChecks },
  { to: '/inbox', label: 'Inbox', icon: Inbox },
  { to: '/nuova', label: 'Nuova richiesta', short: 'Nuova', icon: FilePlus2 },
  { to: '/preventivo', label: 'Preventivo', icon: Calculator },
  { to: '/impostazioni', label: 'Impostazioni', short: 'Setup', icon: Settings },
];

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <defs>
        <linearGradient id="cn-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1993D1" />
          <stop offset="1" stopColor="#0B4F86" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#cn-g)" />
      <path d="M16 5c.9 5.1 2.3 6.5 7.4 7.4-5.1.9-6.5 2.3-7.4 7.4-.9-5.1-2.3-6.5-7.4-7.4C13.7 11.5 15.1 10.1 16 5Z" fill="#fff" />
      <path d="M6.5 24.5c2.4-1.6 4.8-1.6 7.2 0s4.8 1.6 7.2 0 4.2-1.4 5.6-.6" stroke="#7CC8EF" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Layout() {
  const online = useOnline();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col bg-ink px-4 py-6 text-white md:flex">
        <div className="mb-8 flex items-center gap-3 px-2">
          <Mark />
          <div>
            <div className="text-[17px] font-extrabold leading-none">Cargonova</div>
            <div className="mt-1 text-[12px] text-sky/80">Your AI Logistics Supernova</div>
          </div>
        </div>
        <nav className="flex flex-col gap-1" aria-label="Principale">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-md px-3 py-2 text-[14px] font-semibold transition-colors ${isActive ? 'bg-white/10 text-white shadow-[inset_3px_0_0_#7CC8EF]' : 'text-sky-100/70 hover:bg-white/5 hover:text-white'}`
              }
            >
              <Icon size={18} aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-2 px-2 text-[12px] text-sky-100/60">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-teal ring-2 ring-sky/30" /> Codice e database
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-ember ring-2 ring-orange-300/30" /> Motore LLM
          </div>
          <div className="pt-2 text-sky-100/40">v2 · PoC</div>
        </div>
      </aside>

      <div className="min-w-0">
        {import.meta.env.VITE_DEMO === '1' && <DemoBanner />}
        <AccessGate />
        {!online && (
          <div className="flex items-center gap-2 bg-harbor px-4 py-2 text-[13px] font-medium text-paper">
            <WifiOff size={14} aria-hidden /> Sei offline: vedi gli ultimi dati salvati. Le modifiche richiedono la connessione.
          </div>
        )}
        <header className="flex items-center gap-3 bg-ink px-4 py-3 text-paper md:hidden">
          <Mark />
          <span className="text-[17px] font-extrabold">Cargonova</span>
        </header>
        <main className="mx-auto max-w-[1240px] px-4 pb-28 pt-6 md:px-8 md:pb-12 md:pt-10">
          <Outlet />
        </main>
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-white/10 bg-ink/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        aria-label="Principale"
      >
        {NAV.map(({ to, label, short, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold ${isActive ? 'text-sky' : 'text-sky-100/60'}`}>
            <Icon size={20} aria-hidden />
            {short ?? label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function DemoBanner() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-peach px-4 py-2 text-[13px] text-amber md:px-8">
      <span>
        <strong>Demo online.</strong> Dati di esempio salvati solo in questo browser; senza chiavi API le letture usano il parser a regole.
      </span>
      <button
        className="font-semibold underline"
        onClick={async () => {
          (await import('../demo/mock')).resetDemo();
          location.reload();
        }}
      >
        Ripristina i dati di esempio
      </button>
    </div>
  );
}

/** Se il server richiede il codice di accesso (secret APP_TOKEN), lo chiede una volta e lo ricorda su questo dispositivo. */
function AccessGate() {
  const [open, setOpen] = useState(false);
  const [wrong, setWrong] = useState(false);
  useEffect(() => {
    const show = () => {
      setWrong(Boolean(localStorage.getItem('cn.appToken')));
      setOpen(true);
    };
    window.addEventListener('cn:unauthorized', show);
    return () => window.removeEventListener('cn:unauthorized', show);
  }, []);
  if (!open) return null;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code') ?? '').trim();
    if (!code) return;
    localStorage.setItem('cn.appToken', code);
    location.reload();
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/70 p-4" role="dialog" aria-modal="true" aria-labelledby="gate-title">
      <form onSubmit={submit} className="w-full max-w-sm rounded-lg bg-white p-6 shadow-xl">
        <h2 id="gate-title" className="text-[20px] font-bold">
          Accesso riservato
        </h2>
        <p className="mt-1 text-[14px] text-muted">Inserisci il codice di accesso dell'ufficio. Resta salvato su questo dispositivo.</p>
        {wrong && <p className="mt-3 rounded bg-red-50 px-3 py-2 text-[13px] text-red-700">Il codice salvato non è valido. Inseriscilo di nuovo.</p>}
        <label className="label mt-4" htmlFor="code">
          Codice di accesso
        </label>
        <input id="code" name="code" type="password" autoComplete="current-password" className="field" autoFocus />
        <button className="btn-primary mt-4 w-full">Entra</button>
      </form>
    </div>
  );
}
