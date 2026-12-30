import { t, ts } from '../i18n';
import { MODE_LABELS, type Agente, type TransportMode } from '@cargonova/core';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../api';
import { useAuth } from '../auth';
import { Aiuto, VaiAlManuale } from '../components/Aiuto';
import { Anagrafiche } from '../components/Anagrafiche';
import { ErrorNote, Modal, PageHeader, Spinner, ask, fmtDate, useAsync, useToast } from '../components/ui';

export const MODI = Object.keys(MODE_LABELS) as TransportMode[];
const NUOVO: Omit<Agente, 'id'> = { nome: '', email: '', altreEmail: [], lingua: 'en', modalita: [], paesi: [], attivo: true, note: null };

export const copertura = (a: Agente) => `${a.modalita.length ? a.modalita.map((m) => ts(MODE_LABELS[m])).join(', ') : t('Tutte le modalità')} · ${a.paesi.length ? a.paesi.join(', ') : t('tutti i Paesi')}`;

/** Scheda già compilata: il mittente di una mail dall'Inbox, oppure i dati in un collegamento (`?nome=…&email=…&modalita=air&paesi=CN`). */
function daCompilare(loc: { state: unknown; search: string }) {
  const s = (loc.state as { agente?: { nome: string | null; email: string } } | null)?.agente;
  const q = new URLSearchParams(loc.search);
  const elenco = (k: string) => (q.get(k) ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const email = s?.email ?? q.get('email');
  return email ? { nome: s?.nome ?? q.get('nome') ?? '', email, modalita: MODI.filter((m) => elenco('modalita').includes(m)), paesi: elenco('paesi').join(', ') } : undefined;
}

/** Anagrafica degli agenti a cui chiedere i noli, e come sceglierli. */
export function AgentiPage() {
  const isAdmin = useAuth().utente.ruolo === 'admin';
  const toast = useToast();
  const q = useAsync(() => api.agenti());
  const [form, setForm] = useState<{ id?: string; dati: Omit<Agente, 'id'>; paesi: string; altre: string }>();
  const [busy, setBusy] = useState(false);
  const scelta = q.data?.scelta;

  const loc = useLocation();
  const nav = useNavigate();
  const nuovo = daCompilare(loc);
  useEffect(() => {
    if (!nuovo || !q.data) return;
    const noto = q.data.agenti.find((a) => a.email.toLowerCase() === nuovo.email.toLowerCase());
    if (noto) toast(t('{0} è già tra gli agenti', noto.nome));
    else if (!isAdmin) toast(t('Gli agenti li aggiunge un amministratore'), 'error');
    else setForm({ dati: { ...NUOVO, nome: nuovo.nome, email: nuovo.email, modalita: nuovo.modalita }, paesi: nuovo.paesi, altre: '' });
    nav(loc.pathname, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nuovo?.email, q.data]);

  async function salvaScelta(s: { auto: boolean; quanti: number }) {
    const prima = q.data!;
    q.setData({ ...prima, scelta: s });
    try {
      await api.saveSetting('agenti', s);
      toast(t('Impostazione salvata'));
    } catch (e) {
      q.setData(prima);
      toast((e as Error).message, 'error');
    }
  }

  async function salva() {
    setBusy(true);
    try {
      const voci = (x: string) => x.split(/[\s,;]+/).filter(Boolean);
      const { id } = await api.salvaAgente({ ...form!.dati, altreEmail: voci(form!.altre), paesi: voci(form!.paesi.toUpperCase()) }, form!.id);
      const nuovoAgente = !form!.id;
      setForm(undefined);
      toast(t('Agente salvato'));
      // La scheda cerca subito le informazioni sul sito
      if (nuovoAgente) return nav(`/agenti/${id}`);
      await q.reload();
    } catch (e) {
      toast(ts((e as Error).message), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function elimina(a: Agente) {
    if (!ask(t('Eliminare {0}? Le richieste già inviate restano nelle pratiche.', a.nome))) return;
    try {
      await api.eliminaAgente(a.id);
      await q.reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  const cambia = (x: Partial<Omit<Agente, 'id'>>) => setForm((f) => f && { ...f, dati: { ...f.dati, ...x } });
  return (
    <>
      <PageHeader title={t('Agenti')} subtitle={t('A chi chiedere i prezzi allo step 2. L’app propone quelli adatti a modalità e Paesi e prepara le mail.')} actions={<VaiAlManuale sezione="agenti" />} />
      <Anagrafiche />
      <ErrorNote error={q.error} onRetry={q.reload} />
      {q.loading && !q.data && <Spinner label={t('Carico')} />}
      <div className="panel">
        <ul className="divide-y divide-rule">
          {q.data?.agenti.length === 0 && <li className="px-4 py-6 text-center text-[14px] text-muted">{t('Nessun agente. Aggiungi il primo per poter chiedere i noli per mail.')}</li>}
          {q.data?.agenti.map((a) => (
            <li key={a.id} className={`flex items-center gap-3 px-4 py-3 ${a.attivo ? '' : 'opacity-60'}`}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">
                  <Link to={`/agenti/${a.id}`} className="hover:text-pine hover:underline">{a.nome}</Link> {!a.attivo && <span className="text-[12px] font-normal text-muted">({t('disattivato')})</span>}
                </div>
                <div className="truncate text-[13px] text-muted">{[a.email, ...(a.altreEmail ?? [])].join(', ')}</div>
                <div className="text-[13px] text-muted">
                  {copertura(a)}
                </div>
              </div>
              <div className="hidden text-right text-[13px] text-muted sm:block">
                {a.richieste ? t('{0} richieste, {1} con prezzo', a.richieste, a.risposte) : t('Nessuna richiesta')}
                {a.ultima && <div>{t('Ultima attività {0}', fmtDate(a.ultima))}</div>}
              </div>
              {isAdmin && (
                <>
                  <button className="p-2 text-muted hover:text-ink" aria-label={t('Modifica {0}', a.nome)} onClick={() => setForm({ id: a.id, dati: { nome: a.nome, email: a.email, lingua: a.lingua, modalita: a.modalita, paesi: a.paesi, attivo: a.attivo, note: a.note }, paesi: a.paesi.join(', '), altre: (a.altreEmail ?? []).join('\n') })}>
                    <Pencil size={16} aria-hidden />
                  </button>
                  <button className="p-2 text-muted hover:text-red-700" aria-label={t('Elimina {0}', a.nome)} onClick={() => elimina(a)}>
                    <Trash2 size={16} aria-hidden />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="space-y-3 border-t border-rule p-4">
          {isAdmin && (
            <button className="btn-ghost" onClick={() => setForm({ dati: NUOVO, paesi: '', altre: '' })}>
              <Plus size={15} aria-hidden /> {t('Aggiungi agente')}
            </button>
          )}
          {scelta && (
            <>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-pine" disabled={!isAdmin} checked={scelta.auto} onChange={(e) => salvaScelta({ ...scelta, auto: e.target.checked })} />
                <span>
                  <span className="block font-semibold">{t('Usa da solo il prezzo migliore')}</span>
                  <span className="block text-[13px] text-muted">{t('Quando hanno risposto tutti, o alla scadenza, il prezzo più basso tra le quotazioni più complete entra nel preventivo e l’app prepara l’offerta. Al cliente la invii tu.')}</span>
                </span>
              </label>
              <label className="flex flex-wrap items-center gap-2 text-sm">
                {t('Agenti da preselezionare')}
                <select className="field w-20 py-1" disabled={!isAdmin} value={scelta.quanti} onChange={(e) => salvaScelta({ ...scelta, quanti: Number(e.target.value) })}>
                  {Array.from({ length: 10 }, (_, i) => (
                    <option key={i}>{i + 1}</option>
                  ))}
                </select>
                <Aiuto su={t('Agenti da preselezionare')}>{t('Contano i prezzi già ricevuti sulla stessa tratta: vengono prima gli agenti in media più convenienti. Finché non c’è uno storico sono selezionati tutti quelli adatti.')}</Aiuto>
              </label>
            </>
          )}
        </div>
      </div>

      {form && (
        <Modal title={form.id ? t('Modifica agente') : t('Aggiungi agente')} onClose={() => setForm(undefined)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              salva();
            }}
          >
            <div>
              <label className="label" htmlFor="ag-email">{t('Email principale')}</label>
              <input id="ag-email" type="email" className="field" required value={form.dati.email} onChange={(e) => cambia({ email: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="ag-nome">{t('Nome (facoltativo)')}</label>
              <input id="ag-nome" className="field" maxLength={120} value={form.dati.nome} onChange={(e) => cambia({ nome: e.target.value })} />
              {!form.id && <p className="mt-1 text-[13px] text-muted">{t('Basta l’email: se lasci vuoto il nome, l’app legge il sito dell’agente e compila nome, modalità e Paesi. Con gmail, qq, 163 e simili scrivili tu.')}</p>}
            </div>
            <div>
              <label className="label" htmlFor="ag-altre">{t('Altri indirizzi email, uno per riga')}</label>
              <textarea id="ag-altre" className="field" rows={3} value={form.altre} onChange={(e) => setForm({ ...form, altre: e.target.value })} />
              <p className="mt-1 text-[13px] text-muted">{t('Le richieste partono verso l’email principale. Le risposte sono riconosciute da tutti gli indirizzi.')}</p>
            </div>
            <div>
              <label className="label" htmlFor="ag-lingua">{t('Lingua della mail')}</label>
              <select id="ag-lingua" className="field" value={form.dati.lingua} onChange={(e) => cambia({ lingua: e.target.value as Agente['lingua'] })}>
                <option value="en">English</option>
                <option value="it">Italiano</option>
              </select>
            </div>
            <fieldset>
              <legend className="label">{t('Modalità (nessuna = tutte)')}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {MODI.map((m) => (
                  <label key={m} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" className="h-4 w-4 accent-pine" checked={form.dati.modalita.includes(m)} onChange={(e) => cambia({ modalita: e.target.checked ? [...form.dati.modalita, m] : form.dati.modalita.filter((x) => x !== m) })} />
                    {ts(MODE_LABELS[m])}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label className="label" htmlFor="ag-paesi">{t('Paesi coperti, in partenza o in arrivo (vuoto = tutti)')}</label>
              <input id="ag-paesi" className="field code uppercase" placeholder="CN, HK" value={form.paesi} onChange={(e) => setForm({ ...form, paesi: e.target.value })} />
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="h-4 w-4 accent-pine" checked={form.dati.attivo} onChange={(e) => cambia({ attivo: e.target.checked })} /> {t('Attivo')}
            </label>
            <div>
              <label className="label" htmlFor="ag-note">{t('Note interne')}</label>
              <textarea id="ag-note" className="field" rows={3} maxLength={1000} value={form.dati.note ?? ''} onChange={(e) => cambia({ note: e.target.value || null })} />
            </div>
            <button className="btn-primary w-full" disabled={busy}>{t('Salva')}</button>
          </form>
        </Modal>
      )}
    </>
  );
}
