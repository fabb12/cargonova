import { t } from '../i18n';
import { SceltaLinguaMenu } from '../components/Lingua';
import { SceltaTemaMenu } from '../components/Tema';
import { LogOut } from 'lucide-react';
import { useAuth, ChangePasswordForm } from '../auth';
import { PageHeader, useToast } from '../components/ui';

export function ProfiloPage() {
  const { utente, logout, refresh } = useAuth();
  const toast = useToast();
  return (
    <>
      <PageHeader title={t('Il tuo profilo')} subtitle={`${utente.nome} · ${utente.email} · ${utente.ruolo === 'admin' ? t('Amministratore') : t('Operatore')}`} />
      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,420px)]">
      <section className="panel p-5">
        <h2 className="mb-3 text-[17px] font-bold">{t('Lingua')}</h2>
        <SceltaLinguaMenu id="lingua-profilo" />
        <p className="mt-2 text-[13px] text-muted">{t('Automatica segue la lingua del dispositivo. La pagina si ricarica: salva prima il lavoro in corso.')}</p>
      </section>
      <section className="panel p-5">
        <h2 className="mb-3 text-[17px] font-bold">{t('Tema')}</h2>
        <SceltaTemaMenu />
        <p className="mt-2 text-[13px] text-muted">{t('Automatico segue il tema del dispositivo. La scelta vale per questo dispositivo.')}</p>
      </section>
      </div>
      {import.meta.env.VITE_DEMO === '1' ? (
        <p className="panel p-5 text-muted">{t("Nella demo non ci sono account: il profilo è attivo nell'app online.")}</p>
      ) : (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <section className="panel p-5">
          <h2 className="mb-3 text-[17px] font-bold">{t('Cambia password')}</h2>
          <ChangePasswordForm
            inline
            utente={utente}
            onDone={() => {
              toast(t('Password aggiornata'));
              refresh();
            }}
          />
        </section>
        <section className="panel self-start p-5">
          <h2 className="mb-1 text-[17px] font-bold">{t('Sessione')}</h2>
          <p className="mb-4 text-[14px] text-muted">{t("L'accesso resta valido su questo dispositivo per 14 giorni. Cambiando password esci dagli altri dispositivi.")}</p>
          <button className="btn-ghost" onClick={logout}>
            <LogOut size={16} aria-hidden /> {t('Esci')}
          </button>
        </section>
      </div>
      )}
    </>
  );
}
