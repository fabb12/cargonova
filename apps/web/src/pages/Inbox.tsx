import { ArrowRight, Calculator, FilePlus2, MailPlus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, type InboxMail } from '../api';
import { DirezioneTag, ErrorNote, PageHeader, Spinner, fmtDate, useAsync, useToast } from '../components/ui';

const CLASS: Record<string, { label: string; cls: string }> = {
  rfq_cliente: { label: 'Richiesta cliente', cls: 'bg-mint text-pine' },
  quotazione_agente: { label: 'Quotazione agente', cls: 'bg-peach text-amber' },
  altro: { label: 'Altro', cls: 'bg-stone-100 text-stone-600' },
};

export function InboxPage() {
  const toast = useToast();
  const nav = useNavigate();
  const list = useAsync(() => api.inbox());
  const settings = useAsync(() => api.settings());
  const [busy, setBusy] = useState<string>();
  const [sel, setSel] = useState<InboxMail>();
  const [adding, setAdding] = useState(false);
  const [dir, setDir] = useState<'' | 'import' | 'export'>('');
  const mails = list.data?.filter((m) => !dir || m.direzione === dir);
  const caselle = settings.data?.gmail.caselle ?? [];

  async function poll() {
    setBusy('poll');
    try {
      const r = await api.pollInbox();
      toast(`${r.nuove} nuove email su ${r.lette} lette`);
      if (r.errori?.length) toast(r.errori.join(' · '), 'error');
      list.reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(undefined);
    }
  }

  async function convert(m: InboxMail) {
    setBusy(m.id);
    try {
      const r = await api.convertInbox(m.id);
      if ('clientSide' in r) toast('Estrazione assegnata al modello locale: usa Nuova richiesta', 'ai');
      else nav(`/pratiche/${r.id}`);
    } catch (e) {
      toast((e as Error).message, 'error');
      setBusy(undefined);
    }
  }

  return (
    <>
      <PageHeader
        title="Inbox"
        subtitle={settings.data?.gmail.configured ? `Controllo ogni 5 minuti: ${caselle.map((c) => (c === 'generale' ? 'casella generale' : `casella ${c}`)).join(', ')}. Le email riconosciute diventano pratiche in un clic.` : 'Gmail non è ancora collegato: puoi incollare un’email a mano per provare il flusso.'}
        actions={
          <>
            <button className="btn-ghost" onClick={() => setAdding((x) => !x)}>
              <MailPlus size={16} aria-hidden /> Incolla email
            </button>
            {settings.data?.gmail.configured && (
              <button className="btn-primary" onClick={poll} disabled={busy === 'poll'}>
                <RefreshCw size={16} className={busy === 'poll' ? 'animate-spin' : ''} aria-hidden /> Controlla ora
              </button>
            )}
          </>
        }
      />
      <ErrorNote error={list.error} onRetry={list.reload} />
      {adding && (
        <form
          className="panel mb-6 grid gap-3 p-4 md:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            await api.addInbox({ mittente: String(fd.get('m') || ''), oggetto: String(fd.get('o') || ''), corpo: String(fd.get('c')), direzione: (String(fd.get('d') || '') || null) as 'import' | null });
            setAdding(false);
            list.reload();
          }}
        >
          <input name="m" className="field" placeholder="Mittente" />
          <input name="o" className="field" placeholder="Oggetto" />
          <textarea name="c" className="field code min-h-40 text-[13px] md:col-span-2" placeholder="Testo dell'email" required />
          <select name="d" className="field" aria-label="Direzione" defaultValue={dir}>
            <option value="">Import o export: ricava dalla tratta</option>
            <option value="import">Import</option>
            <option value="export">Export</option>
          </select>
          <button className="btn-primary">Aggiungi all'inbox</button>
        </form>
      )}

      <div role="group" aria-label="Direzione" className="mb-4 inline-grid grid-cols-3 gap-1 rounded-xl bg-mint p-1">
        {(
          [
            ['', 'Tutte'],
            ['import', 'Import'],
            ['export', 'Export'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={dir === k} onClick={() => setDir(k)} className={`rounded-lg px-4 py-2 text-[14px] font-semibold ${dir === k ? 'bg-white shadow-sm' : 'text-muted hover:text-ink'}`}>
            {l} <span className="num text-[12px] text-muted">{list.data?.filter((m) => m.stato === 'nuova' && (!k || m.direzione === k)).length ?? 0}</span>
          </button>
        ))}
      </div>

      {list.loading && !list.data ? (
        <Spinner label="Carico" />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <ul className="panel divide-y divide-rule self-start">
            {mails?.length === 0 && <li className="px-4 py-8 text-center text-muted">Nessuna email.</li>}
            {mails?.map((m) => {
              const c = CLASS[m.classificazione ?? 'altro'];
              return (
                <li key={m.id}>
                  <button onClick={() => setSel(m)} className={`block w-full px-4 py-3 text-left hover:bg-mint/40 ${sel?.id === m.id ? 'bg-mint/50 shadow-[inset_3px_0_0_#0F5247]' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`truncate font-semibold ${m.stato === 'nuova' ? '' : 'text-muted'}`}>{m.oggetto || '(senza oggetto)'}</span>
                      <span className="flex shrink-0 gap-1">
                        <DirezioneTag direzione={m.direzione} />
                        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${c.cls}`}>{c.label}</span>
                      </span>
                    </div>
                    <div className="truncate text-[13px] text-muted">
                      {m.mittente} · {fmtDate(m.ricevutaAt)} {m.stato === 'elaborata' ? '· pratica aperta' : ''}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          {sel ? (
            <article className="panel p-5">
              <h2 className="text-[18px] font-bold">{sel.oggetto}</h2>
              <p className="mb-4 text-[13px] text-muted">{sel.mittente}</p>
              <pre className="code max-h-[420px] overflow-auto whitespace-pre-wrap rounded-md bg-mint/50 p-4 text-[13px] leading-6">{sel.corpo}</pre>
              <div className="mt-4 flex flex-wrap gap-2">
                {sel.praticaId ? (
                  <Link to={`/pratiche/${sel.praticaId}`} className="btn-primary">
                    Vai alla pratica <ArrowRight size={16} aria-hidden />
                  </Link>
                ) : sel.classificazione === 'quotazione_agente' ? (
                  <button className="btn-ai" onClick={() => nav('/preventivo', { state: { text: sel.corpo } })}>
                    <Calculator size={16} aria-hidden /> Usa nel preventivo
                  </button>
                ) : (
                  <button className="btn-ai" onClick={() => convert(sel)} disabled={busy === sel.id}>
                    <FilePlus2 size={16} aria-hidden /> {busy === sel.id ? 'Leggo e apro la pratica…' : 'Apri pratica da questa email'}
                  </button>
                )}
              </div>
            </article>
          ) : (
            <div className="hidden items-center justify-center rounded-lg border border-dashed border-rule p-8 text-muted lg:flex">Seleziona un’email per leggerla.</div>
          )}
        </div>
      )}
    </>
  );
}
