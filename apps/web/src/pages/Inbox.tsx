import { t, ts } from '../i18n';
import { VaiAlManuale } from '../components/Aiuto';
import { ArrowRight, Calculator, Contact, FilePlus2, Handshake, MailPlus, RefreshCw } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { leggiMittente } from '@cargonova/core';
import { api, type InboxMail } from '../api';
import { useAuth } from '../auth';
import { DirezioneTag, ErrorNote, PageHeader, Spinner, fmtDate, useAsync, useToast } from '../components/ui';

const CLASS: Record<string, { label: string; cls: string }> = {
  rfq_cliente: { label: t('Richiesta cliente'), cls: 'bg-mint text-pine' },
  quotazione_agente: { label: t('Quotazione agente'), cls: 'bg-peach text-amber' },
  altro: { label: t('Altro'), cls: 'bg-stone-100 text-stone-600' },
};

/** Categoria: gli agenti in anagrafica e chi manda un prezzo; tutto il resto riguarda i clienti. */
const daAgente = (m: InboxMail) => Boolean(m.agenteId) || m.classificazione === 'quotazione_agente';

export function InboxPage() {
  const toast = useToast();
  const nav = useNavigate();
  const isAdmin = useAuth().utente.ruolo === 'admin';
  const list = useAsync(() => api.inbox());
  const settings = useAsync(() => api.settings());
  const [busy, setBusy] = useState<string>();
  const [selId, setSelId] = useState<string>();
  const sel = list.data?.find((m) => m.id === selId);
  const [adding, setAdding] = useState(false);
  const [dir, setDir] = useState<'' | 'import' | 'export'>('');
  const [chi, setChi] = useState<'' | 'clienti' | 'agenti'>('');
  const [perCliente, setPerCliente] = useState(false);
  const mails = list.data?.filter((m) => (!dir || m.direzione === dir) && (!chi || daAgente(m) === (chi === 'agenti')));
  // Un gruppo per cliente, nell'ordine dell'ultima mail; in fondo chi non è ancora in anagrafica
  const gruppi: { id: string; nome: string; mails: InboxMail[] }[] = [];
  for (const m of mails ?? []) {
    const id = perCliente ? (m.agenteId ?? m.clienteId ?? '') : 'tutte';
    const g = gruppi.find((x) => x.id === id);
    if (g) g.mails.push(m);
    else gruppi.push({ id, nome: m.agenteNome ?? m.clienteNome ?? t('Mittenti senza profilo'), mails: [m] });
  }
  gruppi.sort((a, b) => Number(!a.id) - Number(!b.id));
  const gmail = settings.data?.gmail;
  const caselle = gmail?.caselle ?? [];

  // Le procedure partono da sole: l'elenco si aggiorna mentre la pagina è aperta
  const { reload } = list;
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === 'visible' && reload(), 60_000);
    return () => clearInterval(t);
  }, [reload]);

  async function poll() {
    setBusy('poll');
    try {
      let nuove = 0;
      let avviate = 0;
      const errori = new Set<string>();
      // Il server legge poche mail e avvia una procedura per volta
      for (let i = 0, altre = true; altre && i < 10; i++) {
        const r = await api.pollInbox();
        nuove += r.nuove;
        r.errori?.forEach((e) => errori.add(e));
        altre = r.restano;
      }
      await reload();
      for (let i = 0, restano = 1; restano > 0 && i < 20; i++) {
        const r = await api.prossimaMail();
        if (r.esito) avviate++;
        restano = r.restano;
        await reload();
      }
      toast(nuove || avviate ? t('{0} nuove mail di lavoro, {1} elaborate', nuove, avviate) : t('Nessuna nuova mail di lavoro'));
      if (errori.size) toast([...errori].join(' · '), 'error');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(undefined);
    }
  }

  async function avvia(m: InboxMail) {
    setBusy(m.id);
    try {
      const r = await api.avviaMail(m.id);
      toast(r.esito, r.clientSide ? 'ai' : 'ok');
      if (r.praticaId) nav(`/pratiche/${r.praticaId}${/^Offerta/.test(r.esito) ? '?tab=offerta' : ''}`);
      else {
        await reload();
        setBusy(undefined);
      }
    } catch (e) {
      toast((e as Error).message, 'error');
      await reload();
      setBusy(undefined);
    }
  }

  return (
    <>
      <PageHeader
        title="Inbox"
        subtitle={gmail?.configured ? t('Controllo ogni minuto: {0}.', caselle.map((c) => (c === 'generale' ? (gmail.account?.email ?? t('casella generale')) : t('casella {0}', c))).join(', ')) : t('Gmail non è ancora collegato: puoi incollare un’email a mano per provare il flusso.')}
        actions={
          <>
            <VaiAlManuale sezione="mail" />
            <button className="btn-ghost" onClick={() => setAdding((x) => !x)}>
              <MailPlus size={16} aria-hidden /> {t('Incolla email')}
            </button>
            {settings.data?.gmail.configured && (
              <button className="btn-primary" onClick={poll} disabled={busy === 'poll'}>
                <RefreshCw size={16} className={busy === 'poll' ? 'animate-spin' : ''} aria-hidden /> {t('Controlla ora')}
              </button>
            )}
          </>
        }
      />
      <ErrorNote error={list.error} onRetry={list.reload} />
      {gmail && (!gmail.configured || gmail.account?.errore) && (
        <p className={`mb-4 rounded-md px-4 py-3 text-[14px] ${gmail.account?.errore ? 'bg-red-50 text-red-800' : 'bg-mint'}`}>
          {gmail.account?.errore ?? t('Collega il tuo account Gmail: le richieste dei clienti avvieranno le pratiche da sole.')}{' '}
          <Link to="/impostazioni" className="font-semibold underline">
            {t('Apri Impostazioni')}
          </Link>
        </p>
      )}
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
          <input name="m" className="field" placeholder={t('Mittente')} />
          <input name="o" className="field" placeholder={t('Oggetto')} />
          <textarea name="c" className="field code min-h-40 text-[13px] md:col-span-2" placeholder={t("Testo dell'email")} required />
          <select name="d" className="field" aria-label={t('Direzione')} defaultValue={dir}>
            <option value="">{t('Import o export: ricava dalla tratta')}</option>
            <option value="import">Import</option>
            <option value="export">Export</option>
          </select>
          <button className="btn-primary">{t("Aggiungi all'inbox")}</button>
        </form>
      )}

      <div role="group" aria-label={t('Categoria')} className="mb-4 inline-grid grid-cols-3 gap-1 rounded-xl bg-mint p-1 sm:mr-3">
        {(
          [
            ['', t('Tutti')],
            ['clienti', t('Clienti')],
            ['agenti', t('Agenti')],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={chi === k} onClick={() => setChi(k)} className={`rounded-lg px-4 py-2 text-[14px] font-semibold ${chi === k ? 'segmento' : 'text-muted hover:text-ink'}`}>
            {l} <span className="num text-[12px] text-muted">{list.data?.filter((m) => m.stato === 'nuova' && (!k || daAgente(m) === (k === 'agenti'))).length ?? 0}</span>
          </button>
        ))}
      </div>
      <div role="group" aria-label={t('Direzione')} className="mb-4 inline-grid grid-cols-3 gap-1 rounded-xl bg-mint p-1">
        {(
          [
            ['', t('Tutte')],
            ['import', 'Import'],
            ['export', 'Export'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={dir === k} onClick={() => setDir(k)} className={`rounded-lg px-4 py-2 text-[14px] font-semibold ${dir === k ? 'segmento' : 'text-muted hover:text-ink'}`}>
            {l} <span className="num text-[12px] text-muted">{list.data?.filter((m) => m.stato === 'nuova' && (!k || m.direzione === k)).length ?? 0}</span>
          </button>
        ))}
      </div>
      <div role="group" aria-label={t('Ordine')} className="mb-4 inline-grid grid-cols-2 gap-1 rounded-xl bg-mint p-1 sm:ml-3">
        {[false, true].map((x) => (
          <button key={String(x)} type="button" aria-pressed={perCliente === x} onClick={() => setPerCliente(x)} className={`rounded-lg px-4 py-2 text-[14px] font-semibold ${perCliente === x ? 'segmento' : 'text-muted hover:text-ink'}`}>
            {x ? t('Per mittente') : t('Per data')}
          </button>
        ))}
      </div>

      {list.loading && !list.data ? (
        <Spinner label={t('Carico')} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <ul className="panel divide-y divide-rule self-start">
            {mails?.length === 0 && <li className="px-4 py-8 text-center text-muted">{t('Nessuna email.')}</li>}
            {gruppi.map((g) => (
              <Fragment key={g.id}>
                {perCliente && (
                  <li className="flex items-center justify-between gap-2 bg-mint/60 px-4 py-2 text-[13px] font-bold">
                    <span className="truncate">
                      {g.nome} <span className="num font-semibold text-muted">{g.mails.length}</span>
                    </span>
                    {g.id && (
                      <Link to={`/${g.mails[0].agenteId ? 'agenti' : 'clienti'}/${g.id}`} className="shrink-0 text-pine hover:underline">
                        {t('Storico')}
                      </Link>
                    )}
                  </li>
                )}
                {g.mails.map((m) => {
                  const c = m.agenteId && m.classificazione !== 'quotazione_agente' ? { label: t('Agente'), cls: CLASS.quotazione_agente.cls } : CLASS[m.classificazione ?? 'altro'];
                  return (
                    <li key={m.id}>
                      <button onClick={() => setSelId(m.id)} className={`block w-full px-4 py-3 text-left hover:bg-mint/40 ${sel?.id === m.id ? 'bg-mint/50 shadow-[inset_3px_0_0_var(--color-teal)]' : ''}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`truncate font-semibold ${m.stato === 'nuova' ? '' : 'text-muted'}`}>{m.oggetto || t('(senza oggetto)')}</span>
                          <span className="flex shrink-0 gap-1">
                            <DirezioneTag direzione={m.direzione} />
                            <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${c.cls}`}>{c.label}</span>
                          </span>
                        </div>
                        <div className="truncate text-[13px] text-muted">
                          {!perCliente && (m.agenteNome ?? m.clienteNome) ? <span className="font-semibold text-ink">{m.agenteNome ?? m.clienteNome} · </span> : null}
                          {m.mittente} · {fmtDate(m.ricevutaAt)}
                        </div>
                        {(m.esito || m.stato === 'in_corso') && <div className={`mt-0.5 text-[13px] font-semibold ${m.stato === 'errore' ? 'text-red-700' : m.praticaId ? 'text-pine' : 'text-amber'}`}>{m.stato === 'in_corso' ? t('In lavorazione…') : ts(m.esito)}</div>}
                      </button>
                    </li>
                  );
                })}
              </Fragment>
            ))}
          </ul>

          {sel ? (
            <article className="panel p-5">
              <h2 className="text-[18px] font-bold">{sel.oggetto}</h2>
              <p className="mb-4 text-[13px] text-muted">
                {sel.mittente}
                {sel.agenteId && (
                  <Link to={`/agenti/${sel.agenteId}`} className="ml-2 inline-flex items-center gap-1 font-semibold text-pine hover:underline">
                    <Handshake size={14} aria-hidden /> {sel.agenteNome}
                  </Link>
                )}
                {sel.clienteId && !sel.agenteId && (
                  <Link to={`/clienti/${sel.clienteId}`} className="ml-2 inline-flex items-center gap-1 font-semibold text-pine hover:underline">
                    <Contact size={14} aria-hidden /> {sel.clienteNome}
                  </Link>
                )}
              </p>
              <pre className="code max-h-[420px] overflow-auto whitespace-pre-wrap rounded-md bg-mint/50 p-4 text-[13px] leading-6">{sel.corpo}</pre>
              {sel.stato !== 'in_corso' && sel.esito && <p className={`mt-4 text-[14px] font-semibold ${sel.stato === 'errore' ? 'text-red-700' : ''}`}>{ts(sel.esito)}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {sel.classificazione === 'quotazione_agente' && isAdmin && !sel.agenteId && leggiMittente(sel.mittente).email && (
                  <button className="btn-ghost" onClick={() => nav('/agenti', { state: { agente: leggiMittente(sel.mittente) } })}>
                    <Handshake size={16} aria-hidden /> {t('Salva tra gli agenti')}
                  </button>
                )}
                {sel.stato === 'in_corso' ? (
                  <Spinner label={t('Leggo la mail e preparo la pratica')} />
                ) : sel.praticaId ? (
                  <Link to={`/pratiche/${sel.praticaId}${/Offerta OFF/.test(sel.esito ?? '') ? '?tab=offerta' : ''}`} className="btn-primary">
                    {/Offerta OFF/.test(sel.esito ?? '') ? t('Controlla l’offerta') : t('Vai alla pratica')} <ArrowRight size={16} aria-hidden />
                  </Link>
                ) : sel.classificazione === 'quotazione_agente' ? (
                  <button className="btn-ai" onClick={() => nav('/preventivo', { state: { text: sel.corpo } })}>
                    <Calculator size={16} aria-hidden /> {t('Usa nel preventivo')}
                  </button>
                ) : (
                  <button className="btn-ai" onClick={() => avvia(sel)} disabled={!!busy}>
                    <FilePlus2 size={16} aria-hidden /> {busy === sel.id ? t('Leggo la mail…') : gmail?.automazione === 'offerta' ? t('Avvia pratica e offerta') : t('Apri pratica da questa email')}
                  </button>
                )}
              </div>
            </article>
          ) : (
            <div className="hidden items-center justify-center rounded-lg border border-dashed border-rule p-8 text-muted lg:flex">{t('Seleziona un’email per leggerla.')}</div>
          )}
        </div>
      )}
    </>
  );
}
