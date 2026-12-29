import { t } from '../i18n';
import { Aiuto } from './Aiuto';
import { Check, Plug } from 'lucide-react';
import { useState } from 'react';
import { api, type Settings } from '../api';
import { CredenzialiCargoWise, CredenzialiVettori } from './CredenzialiApi';
import { useToast } from './ui';

type Modo = 'simulato' | 'off';

/** Servizi esterni: finché le API non ci sono si sceglie se lavorare con dati finti. */
export function Connettori({ iniziali, isAdmin }: { iniziali: Settings['connettori']; isAdmin: boolean }) {
  const toast = useToast();
  const [v, setV] = useState({ noli: iniziali.noli, cargowise: iniziali.cargowise });
  const collegati = iniziali.vettori;
  const [cred, setCred] = useState(iniziali.credenziali);

  async function cambia(k: 'noli' | 'cargowise', modo: Modo) {
    const prima = v;
    const dopo = { ...v, [k]: modo };
    setV(dopo);
    try {
      await api.saveSetting('connettori', dopo);
      toast(modo === 'simulato' ? t('Dati simulati attivi') : t('Simulazione spenta'));
    } catch (e) {
      setV(prima);
      toast((e as Error).message, 'error');
    }
  }

  const schede = [
    { k: 'noli' as const, titolo: t('Noli dei vettori'), testo: t('Tariffe per il preventivo (step 2). I prezzi finti marcano l’offerta in PDF come «di prova».'), stato: collegati.length ? t('Collegati: {0}', collegati.map((x) => x.nome).join(', ')) : cred.vettori.length ? t('Credenziali salvate, collegamento da attivare') : t('API da collegare'), bloccato: collegati.length > 0 },
    { k: 'cargowise' as const, titolo: 'CargoWise', testo: t("Conferma d'ordine, booking, documenti e fatture dopo l'accettazione dell'offerta (step 4-14)."), stato: cred.cargowise ? t('Credenziali salvate, collegamento da attivare') : t('API da collegare'), bloccato: false },
  ];
  return (
    <section className="mb-10">
      <h2 className="text-[19px] font-bold">{t('Collegamenti esterni')}</h2>
      <p className="mb-3 text-[14px] text-muted">{t('Finché le API non sono collegate puoi provare tutto l’iter con dati finti, sempre riconoscibili ed eliminabili.')}</p>
      <p className="mb-3 text-[13px] text-muted">
        {t('Qui puoi già salvare le credenziali di CargoWise e dei vettori: da sole non attivano lo scambio dei dati, che parte quando il collegamento è pronto. {0}', cred.cifrate ? t('Password e chiavi sono cifrate e non si possono rileggere.') : t('Password e chiavi non si possono rileggere dall’app, ma nel database non sono ancora cifrate: per cifrarle aggiungi il secret CREDENZIALI_SECRET al Worker e salvale di nuovo.'))}
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {schede.map((s) => (
          <div key={s.k} className="panel flex flex-col p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{s.titolo}</h3>
              <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${s.bloccato ? 'text-pine' : 'text-amber'}`}>
                <Plug size={13} aria-hidden /> {s.stato}
              </span>
            </div>
            <p className="mb-3 mt-1 text-[13px] text-muted">{s.testo}</p>
            {s.k === 'noli' ? <CredenzialiVettori cred={cred} onChanged={setCred} isAdmin={isAdmin} /> : <CredenzialiCargoWise cred={cred} onChanged={setCred} isAdmin={isAdmin} />}
            <label className="mt-auto flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="h-4 w-4 accent-pine" checked={v[s.k] === 'simulato' && !s.bloccato} disabled={!isAdmin || s.bloccato} onChange={(e) => cambia(s.k, e.target.checked ? 'simulato' : 'off')} />
              {t('Usa dati simulati')}
              <Aiuto su={t('Usa dati simulati')}>{s.k === 'noli' ? t('Tariffe inventate per provare il preventivo. Le offerte escono marcate «di prova»: non inviarle a un cliente.') : t('Eventi inventati (booking, documenti, fatture) per provare la pratica fino alla chiusura.')}</Aiuto>
            </label>
          </div>
        ))}
        <ChiaviTracking iniziali={iniziali.tracking} isAdmin={isAdmin} />
      </div>
    </section>
  );
}

const SERVIZI = [
  { k: 'ais' as const, nome: t('Navi · Open Waters'), url: 'https://openwaters.io/ais/pricing/', senza: t('Necessaria per vedere le navi. Per l’uso in azienda serve un piano, da 14 $ al mese con 30 giorni di prova.') },
  { k: 'adsb' as const, nome: t('Aerei · adsb.lol'), url: 'https://www.adsb.lol/docs/open-data/free-adsb-api', senza: t('Consigliata: senza chiave il limite giornaliero è condiviso con altri e può esaurirsi. È gratuita.') },
];

/** Qui i dati sono veri: servono solo le chiavi. */
function ChiaviTracking({ iniziali, isAdmin }: { iniziali: Settings['connettori']['tracking']; isAdmin: boolean }) {
  const toast = useToast();
  const [presenti, setPresenti] = useState(iniziali);
  const [testo, setTesto] = useState({ ais: '', adsb: '' });

  async function salva(k: 'ais' | 'adsb', valore: string) {
    try {
      await api.saveSetting('tracking', { [k]: valore });
      setPresenti((x) => ({ ...x, [k]: !!valore }));
      setTesto((x) => ({ ...x, [k]: '' }));
      toast(valore ? t('Chiave salvata') : t('Chiave tolta'));
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <div className="panel p-4 md:col-span-2">
      <h3 className="font-bold">{t('Tracking in tempo reale')}</h3>
      <p className="mb-3 mt-1 text-[13px] text-muted">{t('Posizione reale di aerei e navi sulla mappa della pratica. Le chiavi restano sul server e non si possono rileggere.')}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {SERVIZI.map((s) => (
          <form
            key={s.k}
            onSubmit={(e) => {
              e.preventDefault();
              if (testo[s.k].trim()) salva(s.k, testo[s.k].trim());
            }}
          >
            <label className="label" htmlFor={`chiave-${s.k}`}>
              {s.nome}
            </label>
            <div className="flex gap-2">
              <input id={`chiave-${s.k}`} type="password" autoComplete="off" className="field" disabled={!isAdmin} value={testo[s.k]} placeholder={presenti[s.k] ? t('Chiave salvata') : t('Incolla la chiave')} onChange={(e) => setTesto((x) => ({ ...x, [s.k]: e.target.value }))} />
              <button className="btn-primary" disabled={!isAdmin || !testo[s.k].trim()}>
                {t('Salva')}
              </button>
            </div>
            <p className="mt-1 text-[13px] text-muted">
              {presenti[s.k] ? (
                <>
                  <Check size={13} className="inline text-pine" aria-hidden /> {t('Collegato.')}
                  {isAdmin && (
                    <button type="button" className="font-semibold text-pine underline" onClick={() => salva(s.k, '')}>
                      {t('Togli la chiave')}
                    </button>
                  )}
                </>
              ) : (
                <>
                  {s.senza}{' '}
                  <a className="font-semibold text-pine underline" href={s.url} target="_blank" rel="noreferrer">
                    {t('Richiedi la chiave')}
                  </a>
                </>
              )}
            </p>
          </form>
        ))}
      </div>
    </div>
  );
}
