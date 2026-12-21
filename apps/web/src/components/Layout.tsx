import { Calculator, FilePlus2, Inbox, LayoutDashboard, ListChecks, Settings, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router';

const NAV = [
  { to: '/', label: 'Piramide', icon: LayoutDashboard, end: true },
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
    <svg viewBox="0 0 40 32" className="h-7 w-9" aria-hidden>
      <rect x="11" y="0" width="18" height="5" rx="1" fill="#EA580C" />
      <rect x="8.5" y="6.75" width="23" height="5" rx="1" fill="#0F5247" />
      <rect x="6" y="13.5" width="28" height="5" rx="1" fill="#136F63" />
      <rect x="3" y="20.25" width="34" height="5" rx="1" fill="#2F4A5C" />
      <rect x="0" y="27" width="40" height="5" rx="1" fill="#FAF9F6" />
    </svg>
  );
}

export function Layout() {
  const online = useOnline();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col bg-ink px-4 py-6 text-paper md:flex">
        <div className="mb-8 flex items-center gap-3 px-2">
          <Mark />
          <div>
            <div className="text-[17px] font-extrabold leading-none">Cargonova</div>
            <div className="mt-1 text-[12px] text-emerald-200/70">Your logistics supernova</div>
          </div>
        </div>
        <nav className="flex flex-col gap-1" aria-label="Principale">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-md px-3 py-2 text-[14px] font-semibold transition-colors ${isActive ? 'bg-ink-2 text-paper shadow-[inset_3px_0_0_#EA580C]' : 'text-stone-300 hover:bg-ink-2 hover:text-paper'}`
              }
            >
              <Icon size={18} aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-2 px-2 text-[12px] text-stone-400">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-pine ring-2 ring-emerald-400/40" /> Codice e database
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-amber ring-2 ring-orange-400/40" /> Motore LLM
          </div>
          <div className="pt-2 text-stone-500">v2 · PoC</div>
        </div>
      </aside>

      <div className="min-w-0">
        {import.meta.env.VITE_DEMO === '1' && <DemoBanner />}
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
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-ink-2 bg-ink pb-[env(safe-area-inset-bottom)] md:hidden"
        aria-label="Principale"
      >
        {NAV.map(({ to, label, short, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold ${isActive ? 'text-ember' : 'text-stone-400'}`}>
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
