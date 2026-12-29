import { t } from '../i18n';
import { Aiuto, Etichetta } from './Aiuto';
import { DEFAULT_AZIENDA, emailOfferta, noteConferma, numeroOfferta } from '@cargonova/core';
import { Bot, Calculator, CheckCircle2, Copy, Download, Eye, FileText, Mail, RefreshCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, type Offerta, type PraticaFull } from '../api';
import { base64, pdfOfferta, scarica, scaricaEml } from '../offerta-pdf';
import { PdfPagine } from './PdfPagine';
import { Modal, Spinner, ask, fmtDate, money, useAsync, useToast } from './ui';

const STATO: Record<Offerta['stato'], { label: string; cls: string }> = {
  generata: { label: t('in attesa del cliente'), cls: 'bg-mint text-pine' },
  accettata: { label: t('accettata'), cls: 'bg-green-100 text-green-800' },
  superata: { label: t('sostituita'), cls: 'bg-stone-100 text-stone-600' },
};

const traGiorni = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE');

export function OffertaPanel({ data, onChanged }: { data: PraticaFull; onChanged: (d: PraticaFull) => void }) {
  const p = data.pratica;
  const toast = useToast();
  const azienda = useAsync(() => api.azienda());
  const [validaFino, setValidaFino] = useState(traGiorni(DEFAULT_AZIENDA.validitaGiorni));
  const [transit, setTransit] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string>();
  const [anteprima, setAnteprima] = useState<Offerta>();
  const [mail, setMail] = useState<Offerta>();

  const ultima = data.offerte[0];
  useEffect(() => {
    if (!azienda.data) return;
    setValidaFino(traGiorni(azienda.data.validitaGiorni));
    // Revisione: si riparte da quanto scritto nell'ultima offerta
    setTransit(ultima?.dati.transitTime ?? (p.modalita === 'air' ? azienda.data.transitAereo : ''));
    setNote(ultima?.dati.note ?? noteConferma(p));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [azienda.data, p.modalita, p.direzione, p.adr]);

  const { costi, margine } = data.pl.preventivo;
  const pct = costi ? Math.round((margine / costi) * 1000) / 10 : 0;
  const daAggiornare = ultima && ultima.stato !== 'superata' && (ultima.totale !== p.totaleOfferta || ultima.valuta !== p.valuta);

  async function run(k: string, fn: () => Promise<void>) {
    setBusy(k);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(undefined);
    }
  }

  const genera = () =>
    run('genera', async () => {
      const r = await api.creaOfferta(p.id, { validaFino, transitTime: transit, note });
      onChanged(r.pratica);
      const nuova = r.pratica.offerte.find((o) => o.id === r.offertaId)!;
      toast(t('Offerta {0} generata', numeroOfferta(nuova)));
      setAnteprima(nuova);
    });

  if (p.totaleOfferta == null)
    return (
      <div className="panel p-5 text-center">
        <p className="mb-4 text-[14px] text-muted">{t('Prima dell’offerta serve il preventivo con costi e margine.')}</p>
        <Link to={`/preventivo?pratica=${p.id}`} className="btn-primary">
          <Calculator size={16} aria-hidden /> {t('Calcola preventivo')}
        </Link>
      </div>
    );

  return (
    <div className="space-y-3">
      <div className="panel p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[12px] font-semibold text-muted">{t('Prezzo al cliente')}</div>
            <div className="num text-[24px] font-semibold leading-tight">{money(p.totaleOfferta, p.valuta)}</div>
            <div className="text-[13px] text-muted">
              {t('costo')} <span className="num">{money(costi, p.valuta)}</span>
            </div>
          </div>
          <div className={`rounded-lg px-3 py-2 text-right ${margine < 0 ? 'bg-red-50 text-red-700' : 'bg-peach text-amber'}`}>
            <div className="text-[12px] font-semibold">{t('Margine')} <Aiuto su={t('Margine')}>{t('Differenza tra prezzo e costi, in percentuale sui costi. Il cliente non la vede mai.')}</Aiuto></div>
            <div className="num text-[20px] font-bold leading-tight">{pct}%</div>
            <div className="num text-[13px]">{money(margine, p.valuta)}</div>
          </div>
        </div>
        <Link to={`/preventivo?pratica=${p.id}`} className="btn-ghost mt-3 w-full">
          <RefreshCcw size={15} aria-hidden /> {t('Riquota')}
        </Link>
      </div>

      {azienda.data && !azienda.data.nome && !azienda.data.sfondo && (
        <p className="rounded-md bg-peach px-3 py-2 text-[13px] text-amber">
          {t('Nella carta intestata mancano i dati dell’azienda:')} <Link to="/impostazioni" className="font-semibold underline">{t('inseriscili')}</Link> {t('prima di inviare l’offerta.')}
        </p>
      )}

      <div className="panel space-y-3 p-4">
        <h3 className="text-[14px] font-bold">{ultima ? t('Nuova revisione') : t('Offerta in PDF su carta intestata')} <Aiuto su={t('Offerta')}>{t('Ogni nuova versione tiene lo stesso numero e aumenta la revisione. Il link di accettazione della versione precedente smette di valere.')}</Aiuto></h3>
        {daAggiornare && <p className="rounded-md bg-peach px-3 py-2 text-[13px] text-amber">{t('Il prezzo è cambiato dopo l’ultima offerta: genera una nuova revisione per il cliente.')}</p>}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Etichetta per="of-val" aiuto={t('Dopo questa data il cliente non può più accettare dal link nel PDF. La durata predefinita è in Impostazioni.')}>
              {t('Valida fino al')}
            </Etichetta>
            <input id="of-val" type="date" className="field" value={validaFino} onChange={(e) => setValidaFino(e.target.value)} />
          </div>
          <div>
            <Etichetta per="of-tt" aiuto={t('Tempo di viaggio indicato al cliente nell’offerta. Per l’aereo è già compilato con il valore delle Impostazioni.')}>
              Transit time
            </Etichetta>
            <input id="of-tt" className="field" value={transit} onChange={(e) => setTransit(e.target.value)} placeholder={t('es. 25/30 giorni')} />
          </div>
        </div>
        <div>
          <Etichetta per="of-note" aiuto={t('Testo stampato nell’offerta: dice al cliente cosa mandarvi per partire. Cambia in base a import o export, modalità e merce pericolosa.')}>
            {t('Note: documenti e contatti necessari')}
          </Etichetta>
          <textarea id="of-note" className="field min-h-44 text-[13px]" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <button className="btn-primary w-full" onClick={genera} disabled={busy === 'genera' || !validaFino || !azienda.data}>
          <FileText size={16} aria-hidden /> {busy === 'genera' ? t('Genero…') : ultima ? t('Genera nuova revisione') : t('Genera offerta')}
        </button>
      </div>

      {data.offerte.length > 0 && (
        <ul className="panel divide-y divide-rule" aria-label={t('Offerte emesse')}>
          {data.offerte.map((o) => (
            <li key={o.id} className={`px-4 py-3 ${o.stato === 'superata' ? 'opacity-70' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="code text-[13px] font-semibold">{numeroOfferta(o)}</span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATO[o.stato].cls}`}>{STATO[o.stato].label}</span>
              </div>
              <div className="text-[13px] text-muted">
                <span className="num font-semibold text-ink">{money(o.totale, o.valuta)}</span> {t('· margine')} <span className="num">{money(o.margine, o.valuta)}</span> · {fmtDate(o.createdAt)}
              </div>
              {o.dati.simulata && <div className="text-[13px] font-semibold text-red-700">{t('Offerta di prova: i noli sono simulati. Non inviarla al cliente.')}</div>}
              {o.stato === 'accettata' ? (
                <div className="text-[13px] text-green-800">
                  {t('Accettata da {0} il {1}', o.accettataDa, fmtDate(o.accettataAt))}
                </div>
              ) : (
                <div className="text-[13px] text-muted">{t('Valida fino al {0}', fmtDate(o.validaFino))}</div>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn-ghost px-2.5 py-1.5 text-[13px]" onClick={() => setAnteprima(o)}>
                  <Eye size={14} aria-hidden /> {t('Apri PDF')}
                </button>
                {o.stato === 'generata' && (
                  <>
                    <button className="btn-primary px-2.5 py-1.5 text-[13px]" onClick={() => setMail(o)}>
                      <Mail size={14} aria-hidden /> {t('Prepara mail')}
                    </button>
                    <button
                      className="btn-ghost px-2.5 py-1.5 text-[13px]"
                      disabled={busy === o.id}
                      onClick={() =>
                        ask(t('Registrare l’offerta come accettata dal cliente?')) &&
                        run(o.id, async () => {
                          onChanged(await api.accettaOfferta(o.id));
                          toast(t('Offerta accettata'));
                        })
                      }
                    >
                      <CheckCircle2 size={14} aria-hidden /> {t('Segna accettata')}
                    </button>
                    <Aiuto su={t('Segna accettata')}>{t('Usalo se il cliente conferma per mail o telefono. Se accetta dal link nel PDF, l’app lo registra da sola.')}</Aiuto>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {anteprima && <AnteprimaPdf offerta={anteprima} onClose={() => setAnteprima(undefined)} onMail={anteprima.stato === 'generata' ? () => (setMail(anteprima), setAnteprima(undefined)) : undefined} />}
      {mail && <MailOfferta offerta={mail} onClose={() => setMail(undefined)} />}
    </div>
  );
}

function usePdf(offerta: Pick<Offerta, 'dati'>) {
  return useAsync(() => pdfOfferta(offerta), [offerta]);
}

export function AnteprimaPdf({ offerta, onClose, onMail }: { offerta: Offerta; onClose: () => void; onMail?: () => void }) {
  const pdf = usePdf(offerta);
  return (
    <Modal title={t('Offerta {0}', numeroOfferta(offerta))} onClose={onClose} wide>
      <div className="mb-3 flex flex-wrap gap-2">
        <button className="btn-ghost" disabled={!pdf.data} onClick={() => scarica(pdf.data!.bytes, pdf.data!.nome, 'application/pdf')}>
          <Download size={15} aria-hidden /> {t('Scarica PDF')}
        </button>
        {onMail && (
          <button className="btn-primary" onClick={onMail}>
            <Mail size={15} aria-hidden /> {t('Prepara mail con allegato')}
          </button>
        )}
      </div>
      {pdf.error ? <p className="text-red-700">{pdf.error}</p> : pdf.data ? <PdfPagine bytes={pdf.data.bytes} label={t('Anteprima PDF')} /> : <Spinner label={t('Impagino il PDF')} />}
    </Modal>
  );
}

function MailOfferta({ offerta, onClose }: { offerta: Offerta; onClose: () => void }) {
  const toast = useToast();
  const pdf = usePdf(offerta);
  const settings = useAsync(() => api.settings());
  const [m, setM] = useState(() => emailOfferta(offerta.dati));
  const [busy, setBusy] = useState<string>();
  const gmail = settings.data?.gmail.configured;

  async function run(k: string, fn: () => Promise<void> | void) {
    setBusy(k);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Modal title={t('Mail al cliente')} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="ml-to">
            {t('A')}
          </label>
          <input id="ml-to" type="email" className="field" value={m.to} onChange={(e) => setM({ ...m, to: e.target.value })} placeholder="cliente@azienda.it" />
        </div>
        <div>
          <label className="label" htmlFor="ml-sub">
            {t('Oggetto')}
          </label>
          <input id="ml-sub" className="field" value={m.subject} onChange={(e) => setM({ ...m, subject: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="ml-body">
            {t('Testo')}
          </label>
          <textarea id="ml-body" className="field min-h-64 text-[14px]" value={m.body} onChange={(e) => setM({ ...m, body: e.target.value })} />
        </div>
        <div className="flex items-center gap-2 rounded-lg bg-mint px-3 py-2 text-[13px] font-semibold">
          <FileText size={16} aria-hidden /> {pdf.data ? t('Allegato: {0}', pdf.data.nome) : (pdf.error ?? t('Preparo l’allegato…'))}
        </div>
        <div className="flex flex-wrap gap-2">
          {gmail && (
            <button
              className="btn-primary"
              disabled={!pdf.data || !m.to || busy === 'gmail'}
              onClick={() =>
                run('gmail', async () => {
                  await api.bozzaGmail(offerta.id, { ...m, pdf: base64(pdf.data!.bytes), nomeFile: pdf.data!.nome });
                  toast(t('Bozza creata in Gmail con il PDF allegato: controllala e premi Invia'));
                  onClose();
                })
              }
            >
              <Mail size={15} aria-hidden /> {busy === 'gmail' ? t('Creo la bozza…') : t('Crea bozza in Gmail')}
            </button>
          )}
          <button className={gmail ? 'btn-ghost' : 'btn-primary'} disabled={!pdf.data} onClick={() => run('eml', () => scaricaEml(m, pdf.data!))}>
            <Download size={15} aria-hidden /> {t('Scarica mail con allegato')}
          </button>
          <button
            className="btn-ghost"
            disabled={busy === 'ai'}
            onClick={() =>
              run('ai', async () => {
                const r = await api.bozza(offerta.praticaId, 'offerta');
                if (r.clientSide || r.provider === 'demo') return toast(t('Per riscrivere il testo serve un modello con chiave attiva in Impostazioni'), 'ai');
                const link = offerta.dati.linkAccettazione;
                setM({ ...m, subject: r.data.subject, body: link && !r.data.body.includes(link) ? `${r.data.body}\n\nPer accettare l'offerta: ${link}` : r.data.body });
              })
            }
          >
            <Bot size={15} className="text-amber" aria-hidden /> {busy === 'ai' ? t('Scrivo…') : t('Riscrivi con AI')}
          </button>
          <button
            className="btn-ghost"
            onClick={() =>
              run('copia', async () => {
                await navigator.clipboard.writeText(m.body);
                toast(t('Testo copiato'));
              })
            }
          >
            <Copy size={15} aria-hidden /> {t('Copia testo')}
          </button>
        </div>
        <p className="text-[12px] text-muted">{gmail ? t('La bozza resta in Gmail finché non la invii tu.') : t('Il file .eml si apre con Outlook, Apple Mail o Thunderbird come mail pronta, con il PDF già allegato.')}</p>
      </div>
    </Modal>
  );
}
