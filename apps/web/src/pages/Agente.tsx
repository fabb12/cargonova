import { LOCALE, t, ts } from '../i18n';
import { demoExtractCarrierQuote, daApplicare, MODE_LABELS } from '@cargonova/core';
import { ArrowLeft, Check, ExternalLink, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, type AgenteScheda } from '../api';
import { useAuth } from '../auth';
import { STATO_RICHIESTA } from '../components/NoliPanel';
import { ErrorNote, Spinner, fmtDate, modeLabel, money, useAsync, useToast } from '../components/ui';
import { copertura } from './Agenti';

/** Scheda di un agente: dati, prezzi dati finora e mail ricevute. */
export function AgentePage() {
  const { id = '' } = useParams();
  const q = useAsync(() => api.agente(id), [id]);
  const [aperta, setAperta] = useState<string>();
  if (q.loading && !q.data) return <Spinner label={t('Carico')} />;
  if (!q.data) return <ErrorNote error={q.error ?? t('Agente non trovato')} onRetry={q.reload} />;
  const { agente: a, richieste, mail } = q.data;
  return (
    <>
      <Link to="/agenti" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft size={16} aria-hidden /> {t('Agenti')}
      </Link>
      <header className="mb-6">
        <h1 className="break-words text-[28px] font-extrabold leading-tight tracking-tight md:text-[32px]">{a.nome}</h1>
        <p className="mt-1 text-muted">
          <a href={`mailto:${a.email}`} className="text-pine hover:underline">{a.email}</a>
          {a.altreEmail?.map((e) => <span key={e}>, {e}</span>)} · {a.lingua === 'it' ? 'Italiano' : 'English'} · {copertura(a)}
          {!a.attivo && ` · ${t('disattivato')}`}
        </p>
        {a.note && <p className="mt-3 max-w-2xl whitespace-pre-wrap text-[14px]">{a.note}</p>}
      </header>
      <Informazioni key={a.id} data={q.data} onChanged={q.reload} />
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <section className="min-w-0">
          <h2 className="mb-3 text-[19px] font-bold">{t('Richieste e prezzi')}</h2>
          <ul className="panel divide-y divide-rule">
            {!richieste.length && <li className="px-4 py-8 text-center text-muted">{t('Nessuna richiesta')}</li>}
            {richieste.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <Link to={`/pratiche/${r.praticaId}?tab=noli`} className="font-semibold hover:text-pine hover:underline">
                    {r.origine?.city ?? '?'} → {r.destinazione?.city ?? '?'}
                  </Link>
                  <div className="text-[13px] text-muted">{[modeLabel(r.modalita), r.numeroFile, fmtDate(r.createdAt), STATO_RICHIESTA[r.stato]].filter(Boolean).join(' · ')}</div>
                </div>
                <div className="num shrink-0 font-semibold">{r.costo && r.valuta ? money(r.costo, r.valuta) : '—'}</div>
              </li>
            ))}
          </ul>
        </section>
        <section className="min-w-0">
          <h2 className="mb-3 text-[19px] font-bold">{t('Mail {0}', mail.length)}</h2>
          <ul className="panel divide-y divide-rule">
            {!mail.length && <li className="px-4 py-8 text-center text-muted">{t('Nessuna mail da questo agente.')}</li>}
            {mail.map((m) => (
              <li key={m.id}>
                <button className="block w-full px-4 py-3 text-left hover:bg-mint/40" aria-expanded={aperta === m.id} onClick={() => setAperta(aperta === m.id ? undefined : m.id)}>
                  <span className="block font-semibold">{m.oggetto || t('(senza oggetto)')}</span>
                  <span className="block text-[13px] text-muted">{[fmtDate(m.ricevutaAt), ts(m.esito)].filter(Boolean).join(' · ')}</span>
                </button>
                {aperta === m.id && <pre className="code mx-4 mb-4 max-h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-md bg-mint/50 p-4 text-[13px] leading-6">{m.corpo}</pre>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

/** Tratte che l'agente ha davvero quotato: dalle nostre richieste e dalle sue mail. */
function tratteQuotate({ richieste, mail }: AgenteScheda) {
  const v = richieste.filter((r) => r.quotazione).map((r) => `${r.origine?.city ?? '?'} → ${r.destinazione?.city ?? '?'} (${modeLabel(r.modalita)})`);
  for (const m of mail) {
    if (m.classificazione !== 'quotazione_agente' || !m.corpo) continue;
    const x = demoExtractCarrierQuote(m.corpo);
    if (x.origin && x.destination) v.push(`${x.origin} → ${x.destination} (${modeLabel(x.mode)})`);
  }
  return [...new Set(v)].slice(0, 12);
}

/** Cosa dice il sito dell'agente. Si cerca da sola la prima volta; le modifiche alla scheda le conferma l'operatore. */
function Informazioni({ data, onChanged }: { data: AgenteScheda; onChanged: () => void }) {
  const { agente: a, info } = data;
  const isAdmin = useAuth().utente.ruolo === 'admin';
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [sito, setSito] = useState(info?.sito ?? '');
  const avviata = useRef(false);

  async function cerca(scritto?: string) {
    setBusy(true);
    try {
      const r = await api.cercaInfoAgente(a.id, scritto);
      setSito(r.sito ?? '');
      onChanged();
    } catch (e) {
      toast(ts((e as Error).message), 'error');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (info || !isAdmin || avviata.current) return;
    avviata.current = true;
    cerca();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const d = info?.dati;
  const nuovi = d && daApplicare(a, d);
  const quotate = tratteQuotate(data);
  async function rispondi(azione: () => Promise<unknown>, fatto: string) {
    setBusy(true);
    try {
      await azione();
      toast(fatto);
      onChanged();
    } catch (e) {
      toast(ts((e as Error).message), 'error');
    } finally {
      setBusy(false);
    }
  }
  const aggiungi = (x: Partial<Pick<typeof a, 'modalita' | 'paesi'>>) =>
    rispondi(
      () => api.salvaAgente({ nome: a.nome, email: a.email, altreEmail: a.altreEmail, lingua: a.lingua, attivo: a.attivo, note: a.note, modalita: a.modalita, paesi: a.paesi, ...x }, a.id),
      t('Agente salvato'),
    );
  const nomiPaesi = new Intl.DisplayNames(LOCALE, { type: 'region' });
  const modi = nuovi?.modalita.map((m) => ts(MODE_LABELS[m])).join(', ') ?? '';
  const proposte = nuovi
    ? [
        {
          voci: nuovi.modalita as string[],
          testo: a.modalita.length
            ? t('Il sito dice che fa anche: {0}. Vuoi chiedergli prezzi anche per questi?', modi)
            : t('Ora gli chiedi prezzi per ogni modalità, ma il sito parla solo di: {0}. Vuoi chiedergli solo questi?', modi),
          si: a.modalita.length ? t('Sì, aggiungi') : t('Sì, solo questi'),
          applica: () => aggiungi({ modalita: [...a.modalita, ...nuovi.modalita] }),
        },
        {
          voci: nuovi.paesi,
          testo: t('Il sito dice che ha sedi anche in: {0}. Vuoi chiedergli prezzi anche per questi Paesi?', nuovi.paesi.map((p) => nomiPaesi.of(p) ?? p).join(', ')),
          si: t('Sì, aggiungi'),
          applica: () => aggiungi({ paesi: [...a.paesi, ...nuovi.paesi] }),
        },
      ].filter((p) => p.voci.length)
    : [];
  const righe: [string, string[]][] = [
    [t('Tratte quotate a voi'), quotate],
    [t('Tratte indicate nel sito'), d?.tratte ?? []],
    [t('Modalità'), d?.modalita.map((m) => ts(MODE_LABELS[m])) ?? []],
    [t('Sedi'), d?.sedi ?? []],
    [t('Servizi'), d?.servizi ?? []],
    [t('Reti e certificazioni'), d?.reti ?? []],
    [t('Ragione sociale'), d?.ragioneSociale ? [d.ragioneSociale] : []],
    [t('Telefono'), d?.telefono ? [d.telefono] : []],
    [t('Indirizzo'), d?.indirizzo ? [d.indirizzo] : []],
  ];
  return (
    <section className="panel mb-8 p-5">
      <h2 className="text-[19px] font-bold">{t('Informazioni')}</h2>
      {d?.descrizione && <p className="mt-1 max-w-3xl text-[14px]">{d.descrizione}</p>}
      {busy && <div className="mt-3"><Spinner label={t('Leggo il sito dell’agente')} /></div>}
      {!busy && info?.errore && <p className="mt-2 text-[14px] text-amber">{ts(info.errore)}</p>}
      {!busy && !info && !isAdmin && <p className="mt-2 text-[14px] text-muted">{t('Il sito dell’agente non è ancora stato letto.')}</p>}
      <dl className="mt-4 grid gap-x-8 gap-y-3 md:grid-cols-2">
        {righe.filter(([, v]) => v.length).map(([l, v]) => (
          <div key={l} className="min-w-0">
            <dt className="text-[13px] font-semibold text-muted">{l}</dt>
            <dd className="break-words text-[14px]">{v.join(' · ')}</dd>
          </div>
        ))}
      </dl>
      {isAdmin &&
        proposte.map((p) => (
          <div key={p.testo} className="mt-4 flex flex-wrap items-center gap-3 rounded-md bg-mint px-4 py-3 text-[14px]">
            <p className="min-w-[220px] flex-1">{p.testo}</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" disabled={busy} onClick={p.applica}>
                <Check size={16} aria-hidden /> {p.si}
              </button>
              <button className="btn-ghost" disabled={busy} onClick={() => rispondi(() => api.ignoraProposte(a.id, p.voci), t('Non te lo propongo più'))}>
                {t('Ignora')}
              </button>
            </div>
          </div>
        ))}
      {!!info?.fonti.length && (
        <p className="mt-4 break-words text-[13px] text-muted">
          {t('Letto il {0} da:', fmtDate(info.aggiornatoAt))}{' '}
          {info.fonti.map((u) => (
            <a key={u} href={u} target="_blank" rel="noreferrer" className="mr-3 inline-flex items-center gap-1 text-pine hover:underline">
              {u.replace(/^https?:\/\/(www\.)?/, '')} <ExternalLink size={12} aria-hidden />
            </a>
          ))}
          {t('Sono dichiarazioni dell’agente: verificale.')}
        </p>
      )}
      {isAdmin && (
        <form
          className="mt-4 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            cerca(sito);
          }}
        >
          <input className="field max-w-xs" aria-label={t('Sito dell’agente')} placeholder={t('Sito dell’agente')} value={sito} onChange={(e) => setSito(e.target.value)} />
          <button className="btn-ghost" disabled={busy}>
            <RefreshCw size={15} aria-hidden /> {t('Cerca informazioni')}
          </button>
        </form>
      )}
    </section>
  );
}
