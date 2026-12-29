import { LOCALE, t } from '../i18n';
import { Aiuto } from './Aiuto';
import type { Automazione } from '@cargonova/core';
import { CircleAlert, Copy, Mail, Unplug } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, type Settings } from '../api';
import { ask, useToast } from './ui';

const LIVELLI: { id: Automazione; label: string; testo: string }[] = [
  { id: 'offerta', label: t('Pratica, preventivo e offerta'), testo: t('Se i dati bastano prepara anche il prezzo e l’offerta in PDF, da controllare.') },
  { id: 'pratica', label: t('Solo pratica in bozza'), testo: t('Legge la richiesta, compila la scheda e segnala i dati mancanti.') },
  { id: 'proposta', label: t('Solo lettura'), testo: t('Mostra le mail di lavoro nell’Inbox: la pratica la apri tu.') },
];

const ESITI: Record<string, [string, 'ok' | 'error']> = {
  ok: [t('Gmail collegato: le nuove mail arriveranno nell’Inbox'), 'ok'],
  negato: [t('Collegamento annullato: Google non ha ricevuto il consenso'), 'error'],
  permessi: [t('Servono entrambi i permessi: riprova e lascia le spunte nella pagina di Google'), 'error'],
  scaduto: [t('La richiesta è scaduta: premi di nuovo «Collega Gmail»'), 'error'],
  credenziali: [t('Mancano le credenziali Google dell’app'), 'error'],
  errore: [t('Google non ha completato il collegamento: controlla credenziali, indirizzo di ritorno e Gmail API'), 'error'],
};

const quando = (iso: string) => new Date(iso).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Account Gmail da cui leggere le richieste e cosa fare quando arrivano. */
export function PostaInArrivo({ gmail, isAdmin, onChanged }: { gmail: Settings['gmail']; isAdmin: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const [scelta, setScelta] = useState({ livello: gmail.automazione, tutti: gmail.valutaTutti });
  const box = useRef<HTMLElement>(null);
  const a = gmail.account;

  const esito = sp.get('gmail');
  useEffect(() => {
    if (!esito) return;
    const [testo, tipo] = ESITI[esito] ?? ESITI.errore;
    toast(testo, tipo);
    box.current?.scrollIntoView({ block: 'center' });
    setSp({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esito]);

  async function cambia(v: Partial<typeof scelta>) {
    const prima = scelta;
    const nuova = { ...prima, ...v };
    setScelta(nuova);
    try {
      await api.saveSetting('automazione', nuova);
      toast(t('Automatismo aggiornato'));
    } catch (e) {
      setScelta(prima);
      toast((e as Error).message, 'error');
    }
  }

  async function scollega() {
    if (!ask(t('Scollegare {0}? Le mail già importate restano nell’Inbox.', a!.email))) return;
    try {
      await api.scollegaGmail();
      toast(t('Gmail scollegato'));
      onChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <section ref={box} className="mb-10" aria-labelledby="posta">
      <h2 id="posta" className="text-[19px] font-bold">
        {t('Posta in arrivo')}
      </h2>
      <p className="mb-3 text-[14px] text-muted">{t('Le richieste dei clienti avviano la pratica da sole. Al cliente non parte nulla senza di te.')}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="panel p-4">
          <h3 className="flex items-center gap-2 font-bold">
            <Mail size={16} aria-hidden /> {t('Account Gmail')}
          </h3>
          {a ? (
            <>
              <p className="mt-2 break-all font-semibold">{a.email}</p>
              <p className="text-[13px] text-muted">
                {t('Collegato il {0}. {1}', quando(a.collegatoAt), a.ultimoControllo ? t('Ultimo controllo: {0}.', quando(a.ultimoControllo)) : t('Primo controllo entro un minuto.'))}
              </p>
              {a.errore && (
                <p className="mt-2 flex items-start gap-1.5 text-[13px] font-semibold text-red-700">
                  <CircleAlert size={15} className="mt-0.5 shrink-0" aria-hidden /> {a.errore}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {a.errore && isAdmin && (
                  <a className="btn-primary" href="/api/gmail/collega">
                    {t('Ricollega')}
                  </a>
                )}
                <button className="btn-ghost" disabled={!isAdmin} onClick={scollega}>
                  <Unplug size={15} aria-hidden /> {t('Scollega')}
                </button>
              </div>
            </>
          ) : gmail.credenziali ? (
            <>
              <p className="mt-2 text-[13px] text-muted">{gmail.configured ? t('Una casella è già collegata tramite i secret del Worker. Puoi sceglierne un’altra da qui.') : t('Si apre la pagina di Google: scegli l’account e accetta i due permessi, lettura e bozze. La password non passa dall’app.')}</p>
              {isAdmin ? (
                <a className="btn-primary mt-3" href="/api/gmail/collega">
                  <Mail size={15} aria-hidden /> {t('Collega Gmail')}
                </a>
              ) : (
                <p className="mt-2 text-[13px]">{t('Può collegarlo un amministratore.')}</p>
              )}
            </>
          ) : (
            <>
              <p className="mt-2 text-[13px] text-muted">
                {t('Prima serve registrare l’app su Google, una sola volta. I passaggi sono nella')} <a className="font-semibold underline" href="https://github.com/fabb12/cargonova/blob/master/docs/SETUP.md#3-gmail-lettura-automatica-delle-richieste" target="_blank" rel="noreferrer">{t('guida, punto 3')}</a>{t('. Quando Google chiede l’URI di reindirizzamento, incolla questo:')}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="code min-w-0 flex-1 break-all rounded bg-mint px-2 py-1.5 text-[12px]">{gmail.ritorno}</code>
                <button className="btn-ghost" aria-label={t('Copia l’indirizzo')} onClick={() => navigator.clipboard.writeText(gmail.ritorno).then(() => toast(t('Indirizzo copiato')))}>
                  <Copy size={15} aria-hidden />
                </button>
              </div>
            </>
          )}
        </div>

        <fieldset className="panel p-4" disabled={!isAdmin}>
          <legend className="sr-only">{t('Quando arriva una richiesta')}</legend>
          <h3 className="mb-2 font-bold">
            {t('Quando arriva una richiesta')} <Aiuto su={t('Quando arriva una richiesta')}>{t('Quanto lavoro fa l’app da sola. In ogni caso al cliente non parte nulla: l’offerta la invii tu.')}</Aiuto>
          </h3>
          {LIVELLI.map((l) => (
            <label key={l.id} className="flex cursor-pointer items-start gap-2 py-1.5">
              <input type="radio" name="automazione" className="mt-1 h-4 w-4 accent-pine" checked={scelta.livello === l.id} onChange={() => cambia({ livello: l.id })} />
              <span>
                <span className="block text-[14px] font-semibold">{l.label}</span>
                <span className="block text-[13px] text-muted">{l.testo}</span>
              </span>
            </label>
          ))}
          {scelta.livello !== 'proposta' && (
            <label className="mt-2 flex cursor-pointer items-start gap-2 border-t border-rule pt-3">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-pine" checked={scelta.tutti} onChange={(e) => cambia({ tutti: e.target.checked })} />
              <span>
                <span className="block text-[14px] font-semibold">{t('Fai valutare all’AI anche i mittenti sconosciuti')}</span>
                <span className="block text-[13px] text-muted">{t('Trova le richieste dei clienti nuovi scritte in modo insolito, ma così il provider AI riceve anche le tue mail personali. Quelle che non sono di lavoro vengono poi cancellate dall’app.')}</span>
              </span>
            </label>
          )}
        </fieldset>
      </div>
      <p className="mt-2 text-[13px] text-muted">
        {t('L’app esamina le mail arrivate dopo il collegamento e salva solo quelle di trasporto e quelle dei clienti in anagrafica: delle altre non conserva il contenuto. L’AI legge le richieste, con i PDF allegati, e valuta le mail dubbie dei clienti in anagrafica. In Gmail non cambia nulla. Se una richiesta non viene riconosciuta, assegnale in Gmail l’etichetta')} <b>cargonova</b>.
      </p>
    </section>
  );
}
