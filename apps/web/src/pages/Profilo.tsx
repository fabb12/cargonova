import { LogOut } from 'lucide-react';
import { useAuth, ChangePasswordForm } from '../auth';
import { PageHeader, useToast } from '../components/ui';

export function ProfiloPage() {
  const { utente, logout, refresh } = useAuth();
  const toast = useToast();
  return (
    <>
      <PageHeader title="Il tuo profilo" subtitle={`${utente.nome} · ${utente.email} · ${utente.ruolo === 'admin' ? 'Amministratore' : 'Operatore'}`} />
      {import.meta.env.VITE_DEMO === '1' ? (
        <p className="panel p-5 text-muted">Nella demo non ci sono account: il profilo è attivo nell'app online.</p>
      ) : (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <section className="panel p-5">
          <h2 className="mb-3 text-[17px] font-bold">Cambia password</h2>
          <ChangePasswordForm
            inline
            utente={utente}
            onDone={() => {
              toast('Password aggiornata');
              refresh();
            }}
          />
        </section>
        <section className="panel self-start p-5">
          <h2 className="mb-1 text-[17px] font-bold">Sessione</h2>
          <p className="mb-4 text-[14px] text-muted">L'accesso resta valido su questo dispositivo per 14 giorni. Cambiando password esci dagli altri dispositivi.</p>
          <button className="btn-ghost" onClick={logout}>
            <LogOut size={16} aria-hidden /> Esci
          </button>
        </section>
      </div>
      )}
    </>
  );
}
