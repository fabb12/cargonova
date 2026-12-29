import { t, ts } from '../i18n';
import { Etichetta } from './Aiuto';
import { coordinate, distanzaKm, macroOf, mezzoDaDocumenti, mezzoDi, nominativoVolo, parseAwb, parseMmsi, parseVolo, statoTracking, trackingAereo, trackingNave, type DatiTracking } from '@cargonova/core';
import { ExternalLink, MapPin, Plane, Ship } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { api, type Pratica, type PraticaFull } from '../api';
import { fmtDate, fmtNum, SimulatoTag, Spinner, useToast } from './ui';

// La mappa si scarica solo quando c'è una posizione da mostrare
const Mappa = lazy(() => import('./MappaTracking'));

const linkEsterni = (p: Pratica) => (macroOf(p.modalita) === 'mare' ? trackingNave(p.nave, p.mmsi) : trackingAereo(p.volo, p.awb));

function LinkEsterni({ p }: { p: Pratica }) {
  return linkEsterni(p).map((l) => (
    <a key={l.label} className="btn-ghost px-2.5 py-1.5 text-[13px]" href={l.url} target="_blank" rel="noreferrer">
      {ts(l.label)} <ExternalLink size={13} aria-hidden />
    </a>
  ));
}

const minutiDa = (iso: string) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 6e4));
const fa = (min: number) => (min < 1 ? t('adesso') : min < 60 ? t('{0} min fa', min) : min < 48 * 60 ? t('{0} ore fa', Math.round(min / 60)) : t('{0} giorni fa', Math.round(min / 1440)));

/** Oltre questi minuti la posizione non è più «in diretta». */
const DIRETTA = { aereo: 10, nave: 60 };
const OGNI = { aereo: 2 * 60_000, nave: 5 * 60_000 };

/** Mappa in testa alla pratica: compare quando c'è un volo o una nave da seguire. */
export function TrackingMappa({ pratica: p }: { pratica: Pratica }) {
  const [dati, setDati] = useState<DatiTracking>();
  const [errore, setErrore] = useState<string>();
  const [cerca, setCerca] = useState(false);
  const mezzo = mezzoDi(p);
  const stato = statoTracking(p);
  const chiave = [p.id, mezzo?.id, stato].join('|');

  useEffect(() => {
    if (!mezzo) return;
    let attivo = true;
    let ultimo = 0;
    let inCorso = false;
    setDati(undefined);
    setErrore(undefined);
    const leggi = async (aggiorna: boolean) => {
      if (inCorso) return;
      inCorso = true;
      if (aggiorna) {
        ultimo = Date.now();
        setCerca(true);
      }
      try {
        const d = await api.tracking(p.id, aggiorna);
        if (attivo) {
          setDati(d);
          setErrore(undefined);
        }
      } catch (e) {
        if (attivo) setErrore((e as Error).message);
      } finally {
        inCorso = false;
        if (attivo && aggiorna) setCerca(false);
      }
    };
    // A scheda nascosta non si consumano richieste
    const giro = () => {
      if (stato === 'in_viaggio' && document.visibilityState === 'visible' && Date.now() - ultimo >= OGNI[mezzo.tipo] - 1000) leggi(true);
    };
    leggi(false).then(() => attivo && giro());
    const timer = setInterval(giro, 30_000);
    document.addEventListener('visibilitychange', giro);
    return () => {
      attivo = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', giro);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chiave]);

  if (!mezzo) return null;
  const ultima = dati?.posizioni.at(-1);
  if (!ultima && (stato === 'arrivata' || stato === 'scaduta')) return null;

  const Icona = mezzo.tipo === 'aereo' ? Plane : Ship;
  const min = ultima ? minutiDa(ultima.rilevataAt) : 0;
  const diretta = stato === 'in_viaggio' && !!ultima && min <= DIRETTA[mezzo.tipo];
  const destino = coordinate(p.destinazione?.unlocode);
  const partenza = p.atd ?? p.etd;
  const titolo = !ultima ? `${mezzo.nome}` : stato === 'arrivata' ? t('{0}: percorso fino all’arrivo', mezzo.nome) : diretta ? t('{0} in diretta', mezzo.nome) : t('{0}: ultima posizione nota', mezzo.nome);
  const messaggio =
    errore ??
    (stato === 'non_partita'
      ? t('Partenza il {0}: la posizione compare qui quando il viaggio comincia.', fmtDate(partenza))
      : stato === 'scaduta'
        ? t('L’arrivo previsto è passato: registra la data di arrivo reale o aggiorna l’ETA.')
        : (ts(dati?.avviso) ?? (ultima ? '' : cerca || !dati ? null : t('Nessuna posizione ricevuta finora: la ricerca riparte da sola.'))));

  return (
    <section className="panel mb-8 overflow-hidden" aria-label={t('Tracking in tempo reale')}>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-[16px] font-bold">
            <Icona size={18} className="text-pine" aria-hidden /> {titolo}
            {diretta && <span className="h-2 w-2 rounded-full bg-ember motion-safe:animate-pulse" aria-hidden />}
            {dati?.simulato && <SimulatoTag />}
          </h2>
          {ultima && (
            <p className="num text-[13px] text-muted">
              {[
                t('Rilevata {0}', fa(min)),
                ultima.quotaFt === 0 ? t('a terra') : ultima.quotaFt !== null && t('{0} m di quota', fmtNum(ultima.quotaFt * 0.3048, 0)),
                ultima.velocitaKn !== null && (mezzo.tipo === 'aereo' ? t('{0} km/h', fmtNum(ultima.velocitaKn * 1.852, 0)) : t('{0} nodi', fmtNum(ultima.velocitaKn, 1))),
                mezzo.tipo === 'aereo' && stato === 'in_viaggio' && destino && t('{0} km da {1}', fmtNum(distanzaKm([ultima.lat, ultima.lon], destino), 0), p.destinazione?.city ?? t('destino')),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {messaggio && <p className="text-[13px] text-muted">{messaggio}</p>}
          {messaggio === null && <Spinner label={t('Cerco la posizione')} />}
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkEsterni p={p} />
        </div>
      </header>
      {ultima && dati && (
        <>
          <Suspense fallback={<div className="flex h-[300px] items-center justify-center bg-mint md:h-[380px]"><Spinner label={t('Carico la mappa')} /></div>}>
            <Mappa dati={dati} pratica={p} />
          </Suspense>
          <p className="px-4 py-2 text-[12px] text-muted">
            {t('Posizioni: {0}{1}.{2}', ultima.fonte, ultima.fonte === 'adsb.lol' && ' (ODbL)', mezzo.tipo === 'aereo' && stato === 'in_viaggio' && t(' Il volo {0} può ripetersi ogni giorno: controlla che la merce sia su quello in aria adesso.', mezzo.nome))}
          </p>
        </>
      )}
    </section>
  );
}

/** Nella scheda Dati: qui si scrive cosa seguire, senza cercare i campi in fondo al modulo. */
export function TrackingDati({ data, onSaved }: { data: PraticaFull; onSaved: (d: PraticaFull) => void }) {
  const p = data.pratica;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const macro = macroOf(p.modalita);
  if (macro !== 'aereo' && macro !== 'mare') return null;
  const aereo = macro === 'aereo';
  const Icona = aereo ? Plane : Ship;
  const letti = mezzoDaDocumenti(data.documenti);
  const awb = parseAwb(p.awb);
  const campi = aereo
    ? [
        { k: 'volo', l: t('Numero di volo'), v: p.volo, letto: letti.volo, es: 'TG970', aiuto: t('Codice della compagnia e numero, es. TG970. È quello che serve per vedere l’aereo sulla mappa.') },
        { k: 'awb', l: 'AWB', v: p.awb, letto: letti.awb, es: '217-12345675', aiuto: t('Lettera di vettura aerea: 3 cifre di prefisso e 8 di numero. Apre il tracking della compagnia, ma da solo non basta per la mappa.') },
      ]
    : [
        { k: 'nave', l: t('Nave'), v: p.nave, letto: letti.nave, es: 'MSC Oscar', aiuto: t('Nome della nave indicato nel booking o nella polizza di carico.') },
        { k: 'mmsi', l: 'MMSI', v: p.mmsi, letto: undefined, es: t('9 cifre'), aiuto: t('Codice radio di 9 cifre che identifica la nave. Si trova cercando il nome della nave su VesselFinder.') },
      ];
  const proposti = campi.filter((c) => !c.v && c.letto);
  const avvisi = [
    p.awb && !awb?.valido && aereo && t('L’AWB {0} non sembra corretto: controlla le cifre (3 di prefisso + 8).', p.awb),
    p.volo && aereo && !parseVolo(p.volo) && t('Il volo {0} non è nel formato della compagnia, es. TG970.', p.volo),
    aereo && parseVolo(p.volo) && !nominativoVolo(p.volo) && t('La compagnia del volo {0} non è tra quelle seguite sulla mappa: usa i collegamenti qui sotto.', p.volo),
    aereo && !p.volo && p.awb && t('Con il solo AWB la mappa non è disponibile: serve anche il numero di volo.'),
    !aereo && p.mmsi && !parseMmsi(p.mmsi) && t('L’MMSI {0} non è corretto: sono 9 cifre.', p.mmsi),
    !aereo && !p.mmsi && t('Per la mappa serve l’MMSI, il codice radio della nave: lo trovi cercando il nome su VesselFinder.'),
  ].filter(Boolean);

  async function salva(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    try {
      onSaved(await api.updatePratica(p.id, Object.fromEntries(campi.map((c) => [c.k, String(fd.get(`tracking-${c.k}`) ?? '').trim() || null]))));
      toast(t('Tracking aggiornato'));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel mb-3 p-4" aria-label={aereo ? t('Tracking aereo') : t('Tracking nave')}>
      <h3 className="flex items-center gap-2 text-[14px] font-bold">
        <Icona size={16} className="text-pine" aria-hidden /> {aereo ? t('Tracking aereo') : t('Tracking nave')}
      </h3>
      <form onSubmit={salva} key={p.updatedAt} className="mt-2 grid grid-cols-2 gap-3">
        {campi.map((c) => (
          <div key={c.k}>
            <Etichetta per={`tracking-${c.k}`} aiuto={c.aiuto}>
              {c.l}
            </Etichetta>
            <input id={`tracking-${c.k}`} name={`tracking-${c.k}`} className="field code" defaultValue={c.v ?? c.letto ?? ''} placeholder={c.es} maxLength={60} />
          </div>
        ))}
        {proposti.length > 0 && <p className="col-span-2 text-[13px] text-amber">{t('{0}: valore letto dai documenti. Controlla e conferma.', proposti.map((c) => c.l).join(t(' e ')))}</p>}
        <button className="btn-primary col-span-2" disabled={busy}>
          <MapPin size={16} aria-hidden /> {busy ? t('Salvo…') : t('Segui sulla mappa')}
        </button>
      </form>
      {avvisi.map((a) => (
        <p key={String(a)} className="mt-2 text-[13px] text-amber">
          {a}
        </p>
      ))}
      {awb?.compagnia && aereo && <p className="mt-2 text-[13px] text-muted">AWB {awb.compagnia}</p>}
      <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
        <LinkEsterni p={p} />
      </div>
    </section>
  );
}
