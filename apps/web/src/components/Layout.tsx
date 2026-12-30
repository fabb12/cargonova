import { t } from '../i18n';
import { SceltaLinguaMenu } from './Lingua';
import { CambiaTema, SceltaTemaMenu } from './Tema';
import { BookOpen, Calculator, Contact, FilePlus2, Handshake, Inbox, LayoutDashboard, ListChecks, LogOut, Settings, UserRound, Users, WifiOff } from 'lucide-react';
import { useAuth } from '../auth';
import { OffertaAccettata } from './OffertaAccettata';
import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router';

const NAV = [
  { to: '/', label: t('Panoramica'), icon: LayoutDashboard, end: true },
  { to: '/pratiche', label: t('Pratiche'), icon: ListChecks },
  { to: '/clienti', label: t('Clienti'), icon: Contact },
  // Sul telefono si raggiunge dalla pagina Clienti
  { to: '/agenti', label: t('Agenti'), icon: Handshake, soloLargo: true },
  { to: '/inbox', label: 'Inbox', icon: Inbox },
  { to: '/nuova', label: t('Nuova richiesta'), short: t('Nuova'), icon: FilePlus2 },
  { to: '/preventivo', label: t('Preventivo'), icon: Calculator },
  { to: '/impostazioni', label: t('Impostazioni'), icon: Settings },
];
const MANUALE: (typeof NAV)[number] = { to: '/manuale', label: t('Manuale'), icon: BookOpen };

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
  const { utente, logout } = useAuth();
  const nav = utente.ruolo === 'admin' ? [...NAV.slice(0, -1), { to: '/utenti', label: t('Utenti'), icon: Users }, ...NAV.slice(-1)] : NAV;
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[76px_1fr] lg:grid-cols-[248px_1fr] print:block">
      <aside className="sticky top-0 abisso hidden h-dvh flex-col overflow-y-auto border-r border-white/5 px-3 py-6 text-white lg:px-4 md:flex print:hidden">
        <div className="mb-8 flex items-center justify-center gap-3 lg:justify-start lg:px-2">
          <Mark />
          <div className="hidden lg:block">
            <div className="text-[17px] font-extrabold leading-none">Cargonova</div>
            <div className="mt-1 text-[12px] text-sky/80">Your AI Logistics Supernova</div>
          </div>
        </div>
        <nav className="flex flex-col gap-1" aria-label={t('Principale')}>
          {[...nav, MANUALE].map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              viewTransition
              title={label}
              className={({ isActive }) =>
                `flex items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-semibold transition-colors lg:justify-start ${isActive ? 'bg-linear-to-r from-teal/45 to-teal/15 text-white ring-1 ring-sky/25' : 'text-sky-100/70 hover:bg-white/8 hover:text-white'}`
              }
            >
              <Icon size={18} className="shrink-0" aria-hidden />
              <span className="sr-only lg:not-sr-only">{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-4 pt-4">
          <CambiaTema className="mx-auto flex rounded-xl p-2.5 text-sky-100/70 hover:bg-white/10 hover:text-white lg:hidden" />
          <div className="hidden space-y-3 lg:block">
            <SceltaTemaMenu scuro />
            <SceltaLinguaMenu scuro id="lingua-menu" />
          </div>
          <div className="hidden space-y-2 px-2 lg:block text-[12px] text-sky-100/60">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-teal ring-2 ring-sky/30" /> {t('Codice e database')}
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-ember ring-2 ring-orange-300/30" /> {t('Motore LLM')}
            </div>
          </div>
          <div className="flex items-center flex-col gap-2 rounded-2xl bg-white/5 p-1.5 lg:flex-row lg:p-2">
            <NavLink to="/profilo" viewTransition title={t('Il tuo profilo')} aria-label={t('Il tuo profilo')} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 hover:bg-white/5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-[13px] font-bold">{utente.nome.charAt(0).toUpperCase()}</span>
              <span className="hidden min-w-0 lg:block">
                <span className="block truncate text-[13px] font-semibold text-white">{utente.nome}</span>
                <span className="block text-[11px] text-sky-100/60">{utente.ruolo === 'admin' ? t('Amministratore') : t('Operatore')}</span>
              </span>
            </NavLink>
            {import.meta.env.VITE_DEMO !== '1' && (
              <button onClick={logout} className="rounded-lg p-2 text-sky-100/70 hover:bg-white/10 hover:text-white" aria-label={t('Esci')} title={t('Esci')}>
                <LogOut size={16} />
              </button>
            )}
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        {!online && (
          <div className="flex items-center gap-2 bg-navy-2 px-4 py-2 text-[13px] font-medium text-white">
            <WifiOff size={14} aria-hidden /> {t('Sei offline: vedi gli ultimi dati salvati. Le modifiche richiedono la connessione.')}
          </div>
        )}
        <header className="abisso sticky top-0 z-30 flex items-center gap-1 px-4 py-2.5 text-white shadow-lg shadow-navy/20 md:hidden print:hidden">
          <Mark />
          <span className="ml-2 flex-1 text-[17px] font-extrabold">Cargonova</span>
          <CambiaTema className="rounded-full p-2 text-sky-100/80 hover:bg-white/10" />
          {utente.ruolo === 'admin' && (
            <NavLink to="/utenti" className="rounded-full p-2 text-sky-100/80 hover:bg-white/10" aria-label={t('Utenti')}>
              <Users size={18} />
            </NavLink>
          )}
          <NavLink to="/manuale" className="rounded-full p-2 text-sky-100/80 hover:bg-white/10" aria-label={t('Manuale')}>
            <BookOpen size={18} />
          </NavLink>
          <NavLink to="/impostazioni" className="rounded-full p-2 text-sky-100/80 hover:bg-white/10" aria-label={t('Impostazioni')}>
            <Settings size={18} />
          </NavLink>
          <NavLink to="/profilo" className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-[13px] font-bold" aria-label={t('Il tuo profilo')}>
            {utente.nome.charAt(0).toUpperCase() || <UserRound size={16} />}
          </NavLink>
        </header>
        <main className="px-4 pb-32 pt-6 md:px-6 md:pb-12 md:pt-10 lg:px-8 2xl:px-10">
          <Outlet />
        </main>
        <OffertaAccettata />
      </div>

      <nav
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 grid grid-cols-6 rounded-2xl bg-navy/90 p-1 shadow-xl shadow-navy/40 ring-1 ring-white/15 backdrop-blur-lg md:hidden print:hidden"
        aria-label={t('Principale')}
      >
        {/* Sul telefono Impostazioni sta in alto, per lasciare spazio alle voci di lavoro */}
        {NAV.slice(0, -1).filter((x) => !x.soloLargo).map(({ to, label, short, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} viewTransition className={({ isActive }) => `flex min-w-0 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${isActive ? 'bg-white/12 text-sky' : 'text-sky-100/70'}`}>
            <Icon size={20} aria-hidden />
            {short ?? label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
