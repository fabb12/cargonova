import { KeyRound, ShieldCheck, UserPlus, UserRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, type Utente } from '../api';
import { useAuth } from '../auth';
import { ErrorNote, PageHeader, Spinner, fmtDate, useAsync, useToast } from '../components/ui';

export function UtentiPage() {
  const { utente: me } = useAuth();
  const toast = useToast();
  const list = useAsync(() => api.utenti());
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<Utente>();

  if (me.ruolo !== 'admin') return <ErrorNote error="Questa pagina è riservata agli amministratori." />;

  async function update(u: Utente, patch: Partial<Utente> & { password?: string }, ok: string) {
    try {
      await api.updateUtente(u.id, patch);
      toast(ok);
      list.reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <>
      <PageHeader
        title="Utenti"
        subtitle="Chi può accedere a Cargonova. I nuovi utenti ricevono una password provvisoria e la cambiano al primo accesso."
        actions={
          <button className="btn-primary" onClick={() => setAdding((x) => !x)}>
            <UserPlus size={16} aria-hidden /> Nuovo utente
          </button>
        }
      />
      {adding && <NewUserForm onDone={() => { setAdding(false); list.reload(); }} />}
      {resetting && <ResetForm utente={resetting} onClose={() => setResetting(undefined)} onSave={(pwd) => update(resetting, { password: pwd }, `Password provvisoria impostata per ${resetting.nome}`).then(() => setResetting(undefined))} />}
      <ErrorNote error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? (
        <Spinner label="Carico gli utenti" />
      ) : (
        <ul className="panel divide-y divide-rule">
          {list.data?.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${u.ruolo === 'admin' ? 'bg-ink text-white' : 'bg-mint text-pine'}`}>
                {u.ruolo === 'admin' ? <ShieldCheck size={18} aria-hidden /> : <UserRound size={18} aria-hidden />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{u.nome}</span>
                  {u.id === me.id && <span className="rounded bg-mint px-1.5 text-[11px] font-semibold text-pine">tu</span>}
                  {!u.attivo && <span className="rounded bg-red-50 px-1.5 text-[11px] font-semibold text-red-700">disattivato</span>}
                  {u.cambioPassword && u.attivo && <span className="rounded bg-peach px-1.5 text-[11px] font-semibold text-amber">password provvisoria</span>}
                </div>
                <div className="truncate text-[13px] text-muted">
                  {u.email} · ultimo accesso {u.ultimoAccesso ? fmtDate(u.ultimoAccesso) : 'mai'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="field w-auto py-1.5 text-[14px]"
                  value={u.ruolo}
                  disabled={u.id === me.id}
                  aria-label={`Ruolo di ${u.nome}`}
                  onChange={(e) => update(u, { ruolo: e.target.value as Utente['ruolo'] }, `Ruolo di ${u.nome} aggiornato`)}
                >
                  <option value="operatore">Operatore</option>
                  <option value="admin">Amministratore</option>
                </select>
                <button className="btn-ghost py-1.5" onClick={() => setResetting(u)}>
                  <KeyRound size={15} aria-hidden /> Password
                </button>
                {u.id !== me.id && (
                  <button className="btn-ghost py-1.5" onClick={() => update(u, { attivo: !u.attivo }, u.attivo ? `${u.nome} non può più accedere` : `${u.nome} può di nuovo accedere`)}>
                    {u.attivo ? 'Disattiva' : 'Riattiva'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[13px] text-muted">Gli operatori lavorano su pratiche, preventivi e documenti. Gli amministratori gestiscono anche utenti, modelli AI e parametri di prezzo.</p>
    </>
  );
}

function NewUserForm({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [error, setError] = useState<string>();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await api.createUtente({ nome: String(fd.get('nome')), email: String(fd.get('email')), ruolo: String(fd.get('ruolo')) as Utente['ruolo'], password: String(fd.get('password')) });
      toast('Utente creato: comunicagli email e password provvisoria');
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <form onSubmit={submit} className="panel mb-6 grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
      <div>
        <label className="label" htmlFor="nu-nome">Nome e cognome</label>
        <input id="nu-nome" name="nome" required className="field" />
      </div>
      <div>
        <label className="label" htmlFor="nu-email">Email</label>
        <input id="nu-email" name="email" type="email" required className="field" autoComplete="off" />
      </div>
      <div>
        <label className="label" htmlFor="nu-ruolo">Ruolo</label>
        <select id="nu-ruolo" name="ruolo" className="field">
          <option value="operatore">Operatore</option>
          <option value="admin">Amministratore</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor="nu-pwd">Password provvisoria</label>
        <input id="nu-pwd" name="password" type="password" required minLength={10} className="field" autoComplete="new-password" />
        <p className="mt-1 text-[12px] text-muted">Almeno 10 caratteri. L'utente la cambierà al primo accesso.</p>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700 sm:col-span-2">{error}</p>}
      <button className="btn-primary sm:col-span-2">Crea utente</button>
    </form>
  );
}

function ResetForm({ utente, onClose, onSave }: { utente: Utente; onClose: () => void; onSave: (pwd: string) => void }) {
  return (
    <form
      className="panel mb-6 flex flex-wrap items-end gap-3 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(String(new FormData(e.currentTarget).get('password')));
      }}
    >
      <div className="min-w-[220px] flex-1">
        <label className="label" htmlFor="rp">Nuova password provvisoria per {utente.nome}</label>
        <input id="rp" name="password" type="password" required minLength={10} className="field" autoComplete="new-password" />
      </div>
      <button className="btn-primary">Imposta</button>
      <button type="button" className="btn-ghost" onClick={onClose}>Annulla</button>
    </form>
  );
}
