import { t, ts } from './i18n';
import { SceltaLinguaMenu } from './components/Lingua';
import { SceltaTemaMenu } from './components/Tema';
import { LoaderCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, type Utente } from './api';

interface AuthState {
  utente: Utente;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthCtx = createContext<AuthState | null>(null);
export const useAuth = () => useContext(AuthCtx)!;

type Phase = { kind: 'loading' } | { kind: 'setup' } | { kind: 'login'; message?: string } | { kind: 'change'; utente: Utente } | { kind: 'ready'; utente: Utente };

/** Mostra l'app solo dopo l'accesso. Gestisce primo avvio, login e cambio password obbligatorio. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });

  const refresh = useCallback(async () => {
    try {
      const { utente } = await api.me();
      setPhase(utente.cambioPassword ? { kind: 'change', utente } : { kind: 'ready', utente });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        const st = await api.authStatus().catch(() => ({ setupRequired: false }));
        setPhase(st.setupRequired ? { kind: 'setup' } : { kind: 'login' });
      } else setPhase({ kind: 'login', message: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    refresh();
    const expired = () => setPhase({ kind: 'login', message: t('Sessione scaduta: accedi di nuovo.') });
    window.addEventListener('cn:unauthorized', expired);
    return () => window.removeEventListener('cn:unauthorized', expired);
  }, [refresh]);

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    // Ricarica dalla panoramica: il prossimo utente non riparte dall'ultima pagina di chi è uscito
    if (import.meta.env.VITE_DEMO !== '1') window.location.assign('/');
    else setPhase({ kind: 'login' });
  }, []);

  if (phase.kind === 'loading')
    return (
      <Screen>
        <LoaderCircle className="mx-auto animate-spin text-sky" size={28} aria-label={t('Caricamento')} />
      </Screen>
    );
  if (phase.kind === 'setup') return <SetupForm onDone={refresh} />;
  if (phase.kind === 'login') return <LoginForm message={phase.message} onDone={refresh} />;
  if (phase.kind === 'change') return <ChangePasswordForm utente={phase.utente} onDone={refresh} onLogout={logout} />;
  return <AuthCtx.Provider value={{ utente: phase.utente, logout, refresh }}>{children}</AuthCtx.Provider>;
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="sea flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-[400px]">
        <div className="mb-6 flex items-center justify-center gap-3 text-white">
          <svg viewBox="0 0 32 32" className="h-10 w-10" aria-hidden>
            <rect width="32" height="32" rx="9" fill="rgba(255,255,255,.12)" stroke="rgba(255,255,255,.25)" />
            <path d="M16 5c.9 5.1 2.3 6.5 7.4 7.4-5.1.9-6.5 2.3-7.4 7.4-.9-5.1-2.3-6.5-7.4-7.4C13.7 11.5 15.1 10.1 16 5Z" fill="#fff" />
            <path d="M6.5 24.5c2.4-1.6 4.8-1.6 7.2 0s4.8 1.6 7.2 0 4.2-1.4 5.6-.6" stroke="#7CC8EF" strokeWidth="2" strokeLinecap="round" fill="none" />
          </svg>
          <div>
            <div className="text-[22px] font-extrabold leading-none">Cargonova</div>
            <div className="mt-1 text-[12px] text-sky">Your AI Logistics Supernova</div>
          </div>
        </div>
        {children}
        <div className="mx-auto mt-5 max-w-[240px] space-y-3">
          <SceltaLinguaMenu scuro id="lingua-accesso" />
          <SceltaTemaMenu scuro />
        </div>
      </div>
    </div>
  );
}

function Card({ title, text, children, onSubmit }: { title: string; text?: string; children: ReactNode; onSubmit: (e: FormEvent<HTMLFormElement>) => void }) {
  return (
    <Screen>
      <form onSubmit={onSubmit} className="rounded-3xl bg-surface p-6 text-ink shadow-2xl shadow-navy/40 sm:p-8">
        <h1 className="text-[22px] font-bold">{title}</h1>
        {text && <p className="mt-1 text-[14px] text-muted">{text}</p>}
        <div className="mt-5 space-y-3">{children}</div>
      </form>
    </Screen>
  );
}

function useSubmit(fn: (fd: FormData) => Promise<void>) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await fn(new FormData(e.currentTarget));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, onSubmit };
}

const Err = ({ error }: { error?: string }) => (error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{ts(error)}</p> : null);

function Field({ id, label, type = 'text', autoComplete, hint }: { id: string; label: string; type?: string; autoComplete?: string; hint?: string }) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} name={id} type={type} autoComplete={autoComplete} required className="field" />
      {hint && <p className="mt-1 text-[12px] text-muted">{hint}</p>}
    </div>
  );
}

function LoginForm({ message, onDone }: { message?: string; onDone: () => void }) {
  const { error, busy, onSubmit } = useSubmit(async (fd) => {
    await api.login(String(fd.get('email')), String(fd.get('password')));
    onDone();
  });
  return (
    <Card title={t('Accedi')} text={ts(message) ?? t('Entra con il tuo account personale.')} onSubmit={onSubmit}>
      <Field id="email" label="Email" type="email" autoComplete="username" />
      <Field id="password" label="Password" type="password" autoComplete="current-password" />
      <Err error={error} />
      <button className="btn-primary w-full py-2.5" disabled={busy}>
        {busy ? t('Accesso…') : t('Accedi')}
      </button>
      <p className="text-center text-[12px] text-muted">{t("Non hai un account? Chiedilo all'amministratore.")}</p>
    </Card>
  );
}

function SetupForm({ onDone }: { onDone: () => void }) {
  const { error, busy, onSubmit } = useSubmit(async (fd) => {
    if (fd.get('password') !== fd.get('conferma')) throw new Error(t('Le due password non coincidono'));
    await api.setup({ nome: String(fd.get('nome')), email: String(fd.get('email')), password: String(fd.get('password')) });
    onDone();
  });
  return (
    <Card title={t("Crea l'amministratore")} text={t('Primo avvio: questo account potrà creare e gestire gli altri utenti.')} onSubmit={onSubmit}>
      <Field id="nome" label={t('Nome e cognome')} autoComplete="name" />
      <Field id="email" label="Email" type="email" autoComplete="username" />
      <Field id="password" label="Password" type="password" autoComplete="new-password" hint={t('Almeno 10 caratteri.')} />
      <Field id="conferma" label={t('Ripeti la password')} type="password" autoComplete="new-password" />
      <Err error={error} />
      <button className="btn-primary w-full py-2.5" disabled={busy}>
        {busy ? t('Creazione…') : t('Crea account e accedi')}
      </button>
    </Card>
  );
}

export function ChangePasswordForm({ utente, onDone, onLogout, inline = false }: { utente: Utente; onDone: () => void; onLogout?: () => void; inline?: boolean }) {
  const { error, busy, onSubmit } = useSubmit(async (fd) => {
    if (fd.get('nuova') !== fd.get('conferma')) throw new Error(t('Le due password non coincidono'));
    await api.changePassword(String(fd.get('attuale')), String(fd.get('nuova')));
    onDone();
  });
  const fields = (
    <>
      <Field id="attuale" label={utente.cambioPassword ? t('Password provvisoria') : t('Password attuale')} type="password" autoComplete="current-password" />
      <Field id="nuova" label={t('Nuova password')} type="password" autoComplete="new-password" hint={t('Almeno 10 caratteri.')} />
      <Field id="conferma" label={t('Ripeti la nuova password')} type="password" autoComplete="new-password" />
      <Err error={error} />
      <button className="btn-primary w-full py-2.5" disabled={busy}>
        {busy ? t('Salvataggio…') : t('Salva la nuova password')}
      </button>
    </>
  );
  if (inline)
    return (
      <form onSubmit={onSubmit} className="space-y-3">
        {fields}
      </form>
    );
  return (
    <Card title={t('Ciao {0}', utente.nome.split(' ')[0])} text={t('Prima di continuare scegli una password personale al posto di quella provvisoria.')} onSubmit={onSubmit}>
      {fields}
      {onLogout && (
        <button type="button" className="w-full text-center text-[13px] text-muted underline" onClick={onLogout}>
          {t('Esci')}
        </button>
      )}
    </Card>
  );
}
