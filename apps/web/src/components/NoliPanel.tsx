import { t, ts } from '../i18n';
import { MODE_LABELS, conCodice, emailAgente, type TransportMode } from '@cargonova/core';
import { ExternalLink, Mail, RefreshCw, Send, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, type PraticaFull, type RichiestaAgente } from '../api';
import { ErrorNote, Modal, SimulatoTag, Spinner, ask, fmtDate, modeLabel, money, useAsync, useToast } from './ui';

const MODI = Object.keys(MODE_LABELS) as TransportMode[];
const traGiorni = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE');
export const STATO_RICHIESTA: Record<RichiestaAgente['stato'], string> = {
  in_invio: t('invio non confermato'),
  errore: t('non inviata'),
  inviata: t('in attesa'),
  risposta: t('ha risposto'),
  scaduta: t('nessuna risposta'),
};
interface Messaggio {
  agenteId: string;
  nome: string;
  to: string;
  codice: string;
  oggetto: string;
  corpo: string;
}

/** Step 2: mail agli agenti e confronto delle loro risposte con le tariffe dei vettori. */
export function NoliPanel({ data, onChanged }: { data: PraticaFull; onChanged: (d: PraticaFull) => void }) {
  const p = data.pratica;
  const toast = useToast();
  const [mode, setMode] = useState(p.modalita ?? '');
  const q = useAsync(() => api.schedaNoli(p.id, mode), [p.id, mode]);
  const [scelti, setScelti] = useState<string[]>([]);
  const [scadenza, setScadenza] = useState(traGiorni(2));
  const [messaggi, setMessaggi] = useState<Messaggio[]>();
  const [busy, setBusy] = useState<string>();
  const s = q.data;
  const chieste = s?.richieste.filter((r) => r.modalita === mode) ?? [];
  const giaChiesto = (id: string) => chieste.find((r) => r.agenteId === id && r.stato !== 'errore' && r.stato !== 'in_invio');

  // Chi ha già ricevuto la richiesta non viene ripreselezionato
  useEffect(() => {
    if (s) setScelti(s.proposte.filter((x) => x.selezionato && !giaChiesto(x.agente.id)).map((x) => x.agente.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);

  function prepara() {
    setMessaggi(
      s!.proposte
        .filter((x) => scelti.includes(x.agente.id))
        .map(({ agente }) => {
          const m = emailAgente(p, agente, mode as TransportMode, scadenza, s!.firma);
          return { agenteId: agente.id, nome: agente.nome, to: m.to, codice: m.codice, oggetto: m.subject, corpo: m.body };
        }),
    );
  }

  async function invia(via: 'gmail' | 'manuale') {
    setBusy('invia');
    try {
      const r = await api.chiediNoli(p.id, { mode, scadenza, via, messaggi: messaggi!.map(({ agenteId, oggetto, corpo }) => ({ agenteId, oggetto, corpo })) });
      if (r.errori.length) toast(r.errori.map((e) => ts(e)).join(' · '), 'error');
      if (r.inviate) toast(via === 'gmail' ? t('Mail inviate: {0}', r.inviate) : t('Richieste registrate: {0}', r.inviate));
      setMessaggi(undefined);
      await q.reload();
    } catch (e) {
      toast(ts((e as Error).message), 'error');
    } finally {
      setBusy(undefined);
    }
  }

  async function usa(id: string, nome: string, modo: string) {
    if (p.preventivo && !ask(t('Sostituire il preventivo attuale con il prezzo di {0}?', nome))) return;
    setBusy(id);
    try {
      onChanged(await api.usaQuotazione(p.id, { id, mode: modo }));
      if (modo !== mode) setMode(modo);
      toast(t('Preventivo aggiornato con il prezzo di {0}: controllalo e genera l’offerta', nome));
    } catch (e) {
      toast(ts((e as Error).message), 'error');
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="space-y-4">
      <section className="panel space-y-3 p-4">
        <h2 className="text-[16px] font-bold">{t('Chiedi agli agenti')}</h2>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="noli-modo">{t('Modalità')}</label>
            <select id="noli-modo" className="field" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="">{t('Scegli')}</option>
              {MODI.map((m) => (
                <option key={m} value={m}>{ts(MODE_LABELS[m])}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="noli-scadenza">{t('Risposta entro')}</label>
            <input id="noli-scadenza" type="date" className="field" min={traGiorni(0)} value={scadenza} onChange={(e) => setScadenza(e.target.value)} />
          </div>
        </div>
        {!p.modalita && <p className="text-[13px] text-muted">{t('Se la modalità non è decisa puoi chiedere più volte, per esempio in treno e via mare: quella del prezzo che usi viene scritta nella pratica.')}</p>}
        <ErrorNote error={q.error} onRetry={q.reload} />
        {q.loading && !s && <Spinner label={t('Carico')} />}
        {s && mode && s.manca.length > 0 && <p className="rounded-md bg-peach px-3 py-2 text-[13px]">{t('Per scrivere agli agenti mancano: {0}. Completa la scheda Dati.', s.manca.map((x) => ts(x)).join(', '))}</p>}
        {s && mode && s.proposte.length === 0 && (
          <p className="text-[14px] text-muted">
            {t('Nessun agente adatto a questa modalità e tratta.')}{' '}
            <Link to="/agenti" className="font-semibold text-pine underline">{t('Aggiungi agenti in anagrafica')}</Link>
          </p>
        )}
        {s && s.proposte.length > 0 && (
          <>
            <ul className="divide-y divide-rule border-y border-rule">
              {s.proposte.map(({ agente: a, indice, gare }) => {
                const r = chieste.find((x) => x.agenteId === a.id);
                return (
                  <li key={a.id}>
                    <label className="flex items-start gap-2.5 py-2.5">
                      <input type="checkbox" className="mt-1 h-4 w-4 accent-pine" checked={scelti.includes(a.id)} disabled={!scelti.includes(a.id) && scelti.length >= 10} onChange={(e) => setScelti((x) => (e.target.checked ? [...x, a.id] : x.filter((y) => y !== a.id)))} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold">{a.nome}</span>
                        <span className="block text-[13px] text-muted">{indice === null ? t('Nessun confronto passato su questa tratta') : indice < 1.005 ? t('Sempre il più conveniente in {0} confronti', gare) : t('In media +{0}% sul migliore, {1} confronti', Math.round((indice - 1) * 100), gare)}</span>
                        {r && <span className={`block text-[13px] font-semibold ${r.stato === 'errore' ? 'text-red-700' : 'text-amber'}`}>{t('Già chiesto: {0}', STATO_RICHIESTA[r.stato])}</span>}
                        {r?.nota && <span className="block text-[13px] text-muted">{ts(r.nota)}</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <button className="btn-primary w-full" disabled={!scelti.length || !scadenza || s.manca.length > 0} onClick={prepara}>
              <Mail size={16} aria-hidden /> {t('Prepara le mail ({0})', scelti.length)}
            </button>
          </>
        )}
      </section>

      <section className="panel p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-bold">{t('Confronto dei prezzi')}</h2>
          <button className="btn-ghost" onClick={() => q.reload()} disabled={q.loading}>
            <RefreshCw size={15} className={q.loading ? 'animate-spin' : ''} aria-hidden /> {t('Aggiorna')}
          </button>
        </div>
        <p className="text-[13px] text-muted">{t('Costi totali per noi, senza margine. Il migliore è il più basso tra le quotazioni più complete.')}</p>
        {s?.errori.map((e) => <p key={e} className="mt-2 text-[13px] text-red-700">{e}</p>)}
        {!s?.confronto.length ? (
          <p className="mt-3 text-[14px] text-muted">{mode ? t('Nessun prezzo ricevuto. Quando gli agenti rispondono, i prezzi compaiono qui.') : t('Scegli una modalità per vedere i prezzi.')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-rule border-t border-rule">
            {s.confronto.map((r) => (
              <li key={r.id} className={`py-3 ${r.migliore ? '-mx-4 bg-mint/60 px-4' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold">{ts(r.nome)}</div>
                    <div className="text-[13px] text-muted">
                      {[modeLabel(r.mode), ts(r.dettaglio), ts(r.transito), r.validita && t('valido fino al {0}', fmtDate(r.validita))].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className="num shrink-0 text-[16px] font-semibold">{r.costo === null ? '—' : money(r.costo, s.valuta)}</div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
                  {r.migliore && (
                    <span className="inline-flex items-center gap-1 font-semibold text-pine">
                      <Trophy size={14} aria-hidden /> {t('Prezzo migliore')}
                    </span>
                  )}
                  {r.simulato && <SimulatoTag />}
                  {r.avviso && <span className="font-semibold text-amber">{ts(r.avviso)}</span>}
                  {r.mancano.length > 0 && <span className="text-amber">{t('Non comprende: {0}', r.mancano.map((x) => ts(x)).join(', '))}</span>}
                  {r.costo !== null && (
                    <button className={`ml-auto ${r.migliore ? 'btn-primary' : 'btn-ghost'}`} disabled={!!busy} onClick={() => usa(r.id, ts(r.nome), r.mode)}>
                      {t('Usa')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {messaggi && s && (
        <Modal title={t('Mail agli agenti')} onClose={() => setMessaggi(undefined)} wide>
          <p className="mb-4 text-[14px] text-muted">{t('Rileggile prima di inviarle. Non contengono il nome del cliente né i vostri prezzi: controlla la descrizione della merce, che arriva dalla richiesta.')}</p>
          <div className="space-y-6">
            {messaggi.map((m, i) => {
              const cambia = (x: Partial<Messaggio>) => setMessaggi((l) => l!.map((y, j) => (j === i ? { ...y, ...x } : y)));
              return (
                <fieldset key={m.agenteId} className="space-y-2">
                  <legend className="font-bold">{m.nome} <span className="text-[13px] font-normal text-muted">{m.to}</span></legend>
                  <input className="field" aria-label={t('Oggetto')} maxLength={280} value={m.oggetto} onChange={(e) => cambia({ oggetto: e.target.value })} />
                  <textarea className="field min-h-64 text-[14px]" aria-label={t('Testo della mail')} value={m.corpo} onChange={(e) => cambia({ corpo: e.target.value })} />
                  {!s.gmail && (
                    <a className="btn-ghost" href={`mailto:${encodeURIComponent(m.to)}?subject=${encodeURIComponent(conCodice(m.oggetto, m.codice))}&body=${encodeURIComponent(m.corpo.replace(/\n/g, '\r\n'))}`}>
                      <ExternalLink size={15} aria-hidden /> {t('Apri nel programma di posta')}
                    </a>
                  )}
                </fieldset>
              );
            })}
          </div>
          <div className="sticky bottom-0 -mx-5 -mb-5 mt-6 border-t border-rule bg-surface p-4">
            {s.gmail ? (
              <button className="btn-primary w-full" disabled={busy === 'invia'} onClick={() => invia('gmail')}>
                <Send size={16} aria-hidden /> {busy === 'invia' ? t('Invio…') : t('Invia ora con Gmail ({0})', messaggi.length)}
              </button>
            ) : (
              <>
                <p className="mb-2 text-[13px] text-muted">{t('Gmail non è collegato: apri ogni mail nel tuo programma di posta e inviala, poi registra le richieste qui.')}</p>
                <button className="btn-primary w-full" disabled={busy === 'invia'} onClick={() => invia('manuale')}>
                  {t('Le ho inviate: registra')}
                </button>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
