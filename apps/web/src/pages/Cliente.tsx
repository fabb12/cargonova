import { LOCALE, t, ts } from '../i18n';
import { Aiuto } from '../components/Aiuto';
import type { VoceStorico } from '@cargonova/core';
import { ArrowLeft, BadgeCheck, Check, FilePlus2, FileText, Mail, Merge, Plug, Plus, Send, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, type ClienteScheda, type Pratica } from '../api';
import { Manifest } from '../components/Manifest';
import { ErrorNote, Modal, Spinner, ask, fmtDate, useAsync, useToast } from '../components/ui';
import { valori } from './Clienti';

const ICONA: Record<VoceStorico['tipo'], typeof Mail> = { mail: Mail, pratica: FilePlus2, offerta: Send, accettazione: BadgeCheck, documento: FileText, step: Check, cargowise: Plug };
const FILTRI: { id: string; label: string; tipi?: VoceStorico['tipo'][] }[] = [
  { id: 'tutto', label: t('Tutto') },
  { id: 'offerte', label: t('Offerte'), tipi: ['offerta', 'accettazione'] },
  { id: 'documenti', label: t('Documenti'), tipi: ['documento'] },
  { id: 'operazioni', label: t('Operazioni'), tipi: ['pratica', 'step', 'cargowise'] },
];
type Tab = 'storico' | 'mail' | 'pratiche';

export function ClientePage() {
  const { id = '' } = useParams();
  const scheda = useAsync(() => api.cliente(id), [id]);
  const pratiche = useAsync(() => api.pratiche({ cliente: id }), [id]);
  const [tab, setTab] = useState<Tab>('storico');
  const [mailId, setMailId] = useState<string>();
  const [unione, setUnione] = useState(false);

  if (scheda.loading && !scheda.data) return <Spinner label={t('Carico il cliente')} />;
  if (!scheda.data) return <ErrorNote error={scheda.error ?? t('Cliente non trovato')} onRetry={scheda.reload} />;
  const { cliente: c, mail, valore, offerte, storico } = scheda.data;
  const righe = pratiche.data ?? [];
  const aperte = righe.filter((p) => ['bozza', 'attiva'].includes(p.stato)).length;

  return (
    <>
      <Link to="/clienti" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft size={16} aria-hidden /> {t('Clienti')}
      </Link>
      <header className="mb-6">
        <h1 className="break-words text-[28px] font-extrabold leading-tight tracking-tight md:text-[32px]">{c.nome}</h1>
        <p className="mt-1 text-muted">{t('Cliente dal {0}', fmtDate(righe.map((p) => p.createdAt).concat(c.createdAt).sort()[0]))}</p>
      </header>
      <dl className="panel mb-8 grid grid-cols-2 gap-px overflow-hidden bg-rule md:grid-cols-4">
        {[
          [t('Pratiche'), `${righe.length}${aperte ? t(' ({0} in corso)', aperte) : ''}`],
          [t('Offerte accettate'), t('{0} su {1}', offerte.accettate, offerte.emesse)],
          [t('Valore accettato'), valori(valore)],
          [t('Mail ricevute'), String(mail.length)],
        ].map(([l, v]) => (
          <div key={l} className="bg-white px-4 py-3">
            <dt className="text-[13px] font-semibold text-muted">{l}</dt>
            <dd className="num text-[18px] font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label={t('Storico del cliente')} className="min-w-0">
          <div role="tablist" className="mb-4 inline-grid grid-cols-3 gap-1 rounded-xl bg-mint p-1">
            {(
              [
                ['storico', t('Storico')],
                ['mail', t('Mail {0}', mail.length)],
                ['pratiche', t('Pratiche {0}', righe.length)],
              ] as [Tab, string][]
            ).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-2 text-[14px] font-semibold sm:px-5 ${tab === k ? 'bg-white shadow-sm' : 'text-muted hover:text-ink'}`}>
                {l}
              </button>
            ))}
          </div>
          {tab === 'storico' && (
            <Storico
              voci={storico}
              pratiche={righe}
              onMail={(m) => {
                setMailId(m);
                setTab('mail');
              }}
            />
          )}
          {tab === 'mail' && <Corrispondenza mail={mail} pratiche={righe} aperta={mailId} onApri={setMailId} />}
          {tab === 'pratiche' && (pratiche.loading && !pratiche.data ? <Spinner label={t('Carico')} /> : <Manifest rows={righe} />)}
        </section>

        <aside className="space-y-4">
          <Profilo data={scheda.data} onChanged={scheda.reload} />
          <Contatti data={scheda.data} onChanged={scheda.reload} />
          <button className="inline-flex items-center gap-1 text-[13px] font-semibold text-muted hover:text-ink" onClick={() => setUnione(true)}>
            <Merge size={14} aria-hidden /> {t('È un doppione? Unisci a un altro cliente')}
          </button>
        </aside>
      </div>
      {unione && <Unione id={id} nome={c.nome} onClose={() => setUnione(false)} />}
    </>
  );
}

const nomePratica = (p?: Pratica) => (p ? (p.numeroFile ?? `${p.origine?.city ?? '?'} → ${p.destinazione?.city ?? '?'}`) : t('Pratica'));

function Storico({ voci, pratiche, onMail }: { voci: VoceStorico[]; pratiche: Pratica[]; onMail: (id: string) => void }) {
  const [filtro, setFiltro] = useState('tutto');
  const [quante, setQuante] = useState(60);
  const tipi = FILTRI.find((f) => f.id === filtro)?.tipi;
  const visibili = voci.filter((v) => !tipi || tipi.includes(v.tipo));
  const giorni = new Map<string, VoceStorico[]>();
  for (const v of visibili.slice(0, quante)) giorni.set(fmtDate(v.quando), [...(giorni.get(fmtDate(v.quando)) ?? []), v]);
  return (
    <>
      <div role="group" aria-label={t('Filtra lo storico')} className="mb-4 flex flex-wrap gap-2">
        {FILTRI.map((f) => (
          <button key={f.id} aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)} className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${filtro === f.id ? 'border-pine bg-pine text-white' : 'border-rule bg-white text-muted hover:text-ink'}`}>
            {f.label}
          </button>
        ))}
      </div>
      {!visibili.length && <p className="panel px-4 py-8 text-center text-muted">{t('Ancora nulla da mostrare.')}</p>}
      {[...giorni].map(([giorno, righe]) => (
        <section key={giorno} className="mb-5">
          <h2 className="mb-2 text-[14px] font-bold">{giorno}</h2>
          <ol className="panel divide-y divide-rule">
            {righe.map((v, i) => {
              const Icona = ICONA[v.tipo];
              return (
                <li key={i} className="flex items-start gap-3 px-4 py-2.5">
                  <Icona size={16} className={`mt-1 shrink-0 ${v.tipo === 'accettazione' ? 'text-pine' : 'text-stone-400'}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    {v.mailId ? (
                      <button className="text-left text-[14px] font-semibold hover:text-pine hover:underline" onClick={() => onMail(v.mailId!)}>
                        {ts(v.titolo)}
                      </button>
                    ) : (
                      <div className="text-[14px] font-semibold">{ts(v.titolo)}</div>
                    )}
                    <div className="break-words text-[13px] text-muted">
                      {[new Date(v.quando).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }), ts(v.dettaglio)].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  {v.praticaId && (
                    <Link to={`/pratiche/${v.praticaId}`} className="shrink-0 text-[13px] font-semibold text-pine hover:underline">
                      {nomePratica(pratiche.find((p) => p.id === v.praticaId))}
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {visibili.length > quante && (
        <button className="btn-ghost" onClick={() => setQuante((n) => n + 60)}>
          {t('Mostra altri eventi')}
        </button>
      )}
    </>
  );
}

function Corrispondenza({ mail, pratiche, aperta, onApri }: { mail: ClienteScheda['mail']; pratiche: Pratica[]; aperta?: string; onApri: (id?: string) => void }) {
  if (!mail.length) return <p className="panel px-4 py-8 text-center text-muted">{t('Nessuna mail da questo cliente.')}</p>;
  return (
    <ul className="panel divide-y divide-rule">
      {mail.map((m) => (
        <li key={m.id}>
          <button className="block w-full px-4 py-3 text-left hover:bg-mint/40" aria-expanded={aperta === m.id} onClick={() => onApri(aperta === m.id ? undefined : m.id)}>
            <span className="block font-semibold">{m.oggetto || t('(senza oggetto)')}</span>
            <span className="block truncate text-[13px] text-muted">
              {m.mittente} · {fmtDate(m.ricevutaAt)}
            </span>
          </button>
          {aperta === m.id && (
            <div className="px-4 pb-4">
              <pre className="code max-h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-md bg-mint/50 p-4 text-[13px] leading-6">{m.corpo}</pre>
              <p className="mt-3 text-[14px]">
                {ts(m.esito)}{' '}
                {m.praticaId ? (
                  <Link to={`/pratiche/${m.praticaId}`} className="font-semibold text-pine underline">
                    {nomePratica(pratiche.find((p) => p.id === m.praticaId))}
                  </Link>
                ) : (
                  <Link to="/inbox" className="font-semibold text-pine underline">
                    {t('Gestisci nell’Inbox')}
                  </Link>
                )}
              </p>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Profilo({ data, onChanged }: { data: ClienteScheda; onChanged: () => void }) {
  const toast = useToast();
  const c = data.cliente;
  const [busy, setBusy] = useState(false);
  async function salva(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    try {
      await api.updateCliente(c.id, b);
      toast(t('Profilo salvato'));
      onChanged();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="panel space-y-3 p-4" onSubmit={salva} key={c.updatedAt}>
      <h2 className="text-[16px] font-bold">{t('Profilo')}</h2>
      {(
        [
          ['nome', t('Ragione sociale'), c.nome],
          ['telefono', t('Telefono'), c.telefono],
          ['indirizzo', t('Indirizzo'), c.indirizzo],
          ['piva', t('Partita IVA'), c.piva],
        ] as const
      ).map(([k, l, v]) => (
        <div key={k}>
          <label className="label" htmlFor={`cl-${k}`}>
            {l}
          </label>
          <input id={`cl-${k}`} name={k} className="field" defaultValue={v ?? ''} required={k === 'nome'} />
        </div>
      ))}
      <div>
        <label className="label" htmlFor="cl-note">
          {t('Note interne')}
        </label>
        <textarea id="cl-note" name="note" rows={4} className="field" defaultValue={c.note ?? ''} placeholder={t('Condizioni di pagamento, preferenze, accordi')} />
      </div>
      <button className="btn-primary w-full" disabled={busy}>
        {busy ? t('Salvo…') : t('Salva profilo')}
      </button>
    </form>
  );
}

function Contatti({ data, onChanged }: { data: ClienteScheda; onChanged: () => void }) {
  const toast = useToast();
  const id = data.cliente.id;
  return (
    <section className="panel p-4">
      <h2 className="text-[16px] font-bold">{t('Contatti')} <Aiuto su={t('Contatti')}>{t('Una mail da uno di questi indirizzi, o dallo stesso dominio aziendale, viene riconosciuta come di questo cliente.')}</Aiuto></h2>
      <p className="mt-1 text-[13px] text-muted">{t('Le mail da questi indirizzi, e dallo stesso dominio aziendale, finiscono qui.')}</p>
      <ul className="mt-3 divide-y divide-rule">
        {data.contatti.map((k) => (
          <li key={k.id} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              {k.nome && <div className="text-[14px] font-semibold">{k.nome}</div>}
              <a href={`mailto:${k.email}`} className="block truncate text-[13px] text-pine hover:underline">
                {k.email}
              </a>
            </div>
            <button
              aria-label={t('Togli {0}', k.email)}
              className="p-1 text-stone-400 hover:text-red-700"
              onClick={async () => {
                if (!ask(t('Togliere {0} dai contatti? Lo storico resta.', k.email))) return;
                await api.deleteContatto(id, k.id).catch((e) => toast((e as Error).message, 'error'));
                onChanged();
              }}
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 grid grid-cols-2 gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const fd = new FormData(form);
          try {
            await api.addContatto(id, { nome: String(fd.get('nome') || ''), email: String(fd.get('email')) });
            form.reset();
            onChanged();
          } catch (err) {
            toast((err as Error).message, 'error');
          }
        }}
      >
        <input name="nome" className="field" placeholder={t('Nome')} aria-label={t('Nome del contatto')} />
        <input name="email" type="email" className="field" placeholder="Email" aria-label={t('Email del contatto')} required />
        <button className="btn-ghost col-span-2">
          <Plus size={15} aria-hidden /> {t('Aggiungi contatto')}
        </button>
      </form>
    </section>
  );
}

function Unione({ id, nome, onClose }: { id: string; nome: string; onClose: () => void }) {
  const toast = useToast();
  const nav = useNavigate();
  const lista = useAsync(() => api.clienti());
  const [con, setCon] = useState('');
  const altri = (lista.data?.clienti ?? []).filter((c) => c.id !== id).sort((a, b) => a.nome.localeCompare(b.nome));
  return (
    <Modal title={t('Unisci a un altro cliente')} onClose={onClose}>
      <p className="text-[14px] text-muted">{t('Pratiche, mail e contatti di {0} passano al cliente scelto e questo profilo sparisce. L’operazione non si annulla.', nome)}</p>
      <label className="label mt-4" htmlFor="unisci">
        {t('Cliente da tenere')}
      </label>
      <select id="unisci" className="field" value={con} onChange={(e) => setCon(e.target.value)}>
        <option value="">{t('Scegli')}</option>
        {altri.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
            {c.email ? ` (${c.email})` : ''}
          </option>
        ))}
      </select>
      <button
        className="btn-primary mt-4 w-full"
        disabled={!con}
        onClick={async () => {
          try {
            await api.unisciCliente(id, con);
            toast(t('Clienti uniti'));
            onClose();
            nav(`/clienti/${con}`, { replace: true });
          } catch (e) {
            toast((e as Error).message, 'error');
          }
        }}
      >
        <Merge size={16} aria-hidden /> {t('Unisci')}
      </button>
    </Modal>
  );
}
