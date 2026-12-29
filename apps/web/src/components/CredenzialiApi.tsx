import { t, ts } from '../i18n';
import { Etichetta } from './Aiuto';
import { KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, type Credenziali } from '../api';
import { ask, useToast } from './ui';

interface Props {
  cred: Credenziali;
  onChanged: (c: Credenziali) => void;
  isAdmin: boolean;
}

interface CampoDef {
  k: string;
  l: string;
  v?: string;
  es?: string;
  /** Valore già salvato: si può lasciare vuoto */
  segreto?: 'salvato' | 'nuovo';
  obbligatorio?: boolean;
  largo?: boolean;
  elenco?: string[];
  aiuto?: string;
}

function Campi({ id, campi, disabled }: { id: string; campi: CampoDef[]; disabled: boolean }) {
  return campi.map((c) => (
    <div key={c.k} className={c.largo ? 'col-span-full' : 'min-w-0'}>
      <Etichetta per={`${id}-${c.k}`} aiuto={c.aiuto}>
        {c.l}
      </Etichetta>
      <input
        id={`${id}-${c.k}`}
        name={c.k}
        type={c.segreto ? 'password' : 'text'}
        autoComplete={c.segreto ? 'new-password' : 'off'}
        className="field"
        defaultValue={c.v ?? ''}
        placeholder={c.segreto === 'salvato' ? t('Già salvata') : c.es}
        required={c.obbligatorio && c.segreto !== 'salvato'}
        disabled={disabled}
        list={c.elenco && `${id}-${c.k}-elenco`}
      />
      {c.elenco && (
        <datalist id={`${id}-${c.k}-elenco`}>
          {c.elenco.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      )}
    </div>
  ));
}

/** I segreti lasciati vuoti non si inviano: il server tiene quelli salvati. */
const valori = (form: HTMLFormElement, campi: CampoDef[]) => {
  const fd = new FormData(form);
  return Object.fromEntries(campi.map((c) => [c.k, String(fd.get(c.k) ?? '').trim() || (c.segreto ? undefined : '')]));
};

function useAzione(onChanged: Props['onChanged']) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const esegui = async (fn: () => Promise<Credenziali>, ok: string) => {
    setBusy(true);
    try {
      onChanged(await fn());
      toast(ok);
      return true;
    } catch (e) {
      toast((e as Error).message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, setBusy, esegui };
}

export function CredenzialiCargoWise({ cred, onChanged, isAdmin }: Props) {
  const cw = cred.cargowise;
  const { busy, setBusy, esegui } = useAzione(onChanged);
  const [prova, setProva] = useState<{ ok: boolean; messaggio: string }>();
  const campi: CampoDef[] = [
    { k: 'url', l: t('Indirizzo eAdaptor'), v: cw?.url, es: 'https://…/eAdaptor', aiuto: t('Indirizzo del vostro CargoWise per i collegamenti esterni. Di solito finisce con /eAdaptor.'), obbligatorio: true, largo: true },
    { k: 'utente', l: t('Utente'), v: cw?.utente, obbligatorio: true },
    { k: 'password', l: 'Password', segreto: cw ? 'salvato' : 'nuovo', obbligatorio: true },
    { k: 'enterprise', l: 'Enterprise ID', aiuto: t('Codice breve che identifica la vostra azienda in CargoWise.'), v: cw?.enterprise },
    { k: 'server', l: 'Server ID', aiuto: t('Codice breve dell’ambiente CargoWise, per esempio produzione o prova.'), v: cw?.server },
    { k: 'company', l: t('Codice azienda (Company)'), aiuto: t('Codice della società in CargoWise, se ne gestite più di una.'), v: cw?.company, largo: true },
  ];

  async function salva(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const b = valori(e.currentTarget, campi);
    setProva(undefined);
    await esegui(() => api.salvaCargoWise(b), t('Credenziali CargoWise salvate'));
  }

  async function verifica() {
    setBusy(true);
    try {
      setProva(await api.provaCargoWise());
    } catch (e) {
      setProva({ ok: false, messaggio: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    // La chiave cambia solo a salvataggio riuscito: dopo un errore quanto scritto resta nel modulo
    <form key={JSON.stringify(cw)} onSubmit={salva} className="mb-4 grid grid-cols-2 gap-3">
      <Campi id="cw" campi={campi} disabled={!isAdmin} />
      <p className="col-span-full text-[13px] text-muted">{t('Questi dati li fornisce chi amministra il vostro CargoWise. Il modulo eAdaptor deve essere attivo sul contratto.')}</p>
      {isAdmin && (
        <div className="col-span-full flex flex-wrap items-center gap-2">
          <button className="btn-primary" disabled={busy}>
            <KeyRound size={15} aria-hidden /> {t('Salva credenziali')}
          </button>
          {cw && (
            <>
              <button type="button" className="btn-ghost" disabled={busy} onClick={verifica}>
                {t('Prova collegamento')}
              </button>
              <button
                type="button"
                className="btn-ghost"
                disabled={busy}
                onClick={() => {
                  if (!ask(t('Togliere le credenziali di CargoWise?'))) return;
                  setProva(undefined);
                  esegui(api.togliCargoWise, t('Credenziali CargoWise tolte'));
                }}
              >
                <Trash2 size={15} aria-hidden /> {t('Togli')}
              </button>
            </>
          )}
        </div>
      )}
      {prova && (
        <p role="status" className={`col-span-full text-[13px] font-semibold ${prova.ok ? 'text-pine' : 'text-amber'}`}>
          {ts(prova.messaggio)}
        </p>
      )}
    </form>
  );
}

const VETTORI_NOTI = ['Maersk', 'MSC', 'CMA CGM', 'Hapag-Lloyd', 'ONE', 'Evergreen', 'COSCO', 'Lufthansa Cargo', 'Swiss WorldCargo', 'Cargolux', 'DHL', 'FedEx', 'UPS'];

export function CredenzialiVettori({ cred, onChanged, isAdmin }: Props) {
  const { busy, esegui } = useAzione(onChanged);
  /** Vettore aperto nel modulo; «nuovo» per aggiungerne uno */
  const [aperto, setAperto] = useState<string>();
  const v = cred.vettori.find((x) => x.id === aperto);
  const campi: CampoDef[] = [
    { k: 'nome', l: t('Vettore'), v: v?.nome, es: t('Es. Maersk'), obbligatorio: true, largo: true, elenco: VETTORI_NOTI },
    { k: 'chiave', l: t('Chiave API o Client ID'), segreto: v ? 'salvato' : 'nuovo', obbligatorio: true },
    { k: 'segreto', l: 'Client secret', aiuto: t('Seconda parte della chiave, richiesta solo da alcuni vettori.'), es: t('Se previsto'), segreto: v?.segreto ? 'salvato' : 'nuovo' },
    { k: 'url', l: t('Indirizzo API (facoltativo)'), v: v?.url, es: 'https://…', largo: true },
  ];

  async function salva(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const b = valori(e.currentTarget, campi);
    if (await esegui(() => api.salvaVettore(b, v?.id), t('Credenziali {0} salvate', b.nome))) setAperto(undefined);
  }

  return (
    <div className="mb-4">
      {cred.vettori.length > 0 && (
        <ul className="mb-3 divide-y divide-rule rounded-lg border border-rule">
          {cred.vettori.map((x) => (
            <li key={x.id} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{x.nome}</span>
                <span className="block text-[13px] text-muted">{x.segreto ? t('Chiave e secret salvati') : t('Chiave salvata')}</span>
              </span>
              {isAdmin && (
                <>
                  <button type="button" className="btn-ghost px-2.5" disabled={busy} aria-label={t('Modifica {0}', x.nome)} onClick={() => setAperto(x.id)}>
                    <Pencil size={15} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-2.5"
                    disabled={busy}
                    aria-label={t('Togli {0}', x.nome)}
                    onClick={async () => {
                      if (ask(t('Togliere le credenziali di {0}?', x.nome)) && (await esegui(() => api.togliVettore(x.id), t('Credenziali {0} tolte', x.nome))) && aperto === x.id) setAperto(undefined);
                    }}
                  >
                    <Trash2 size={15} aria-hidden />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {!isAdmin ? null : aperto ? (
        <form key={aperto} onSubmit={salva} className="grid grid-cols-2 gap-3">
          <Campi id="vettore" campi={campi} disabled={false} />
          <p className="col-span-full text-[13px] text-muted">{t('La chiave si richiede sul portale sviluppatori del vettore o al vostro referente commerciale.')}</p>
          <div className="col-span-full flex flex-wrap gap-2">
            <button className="btn-primary" disabled={busy}>
              <KeyRound size={15} aria-hidden /> {t('Salva credenziali')}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setAperto(undefined)}>
              {t('Annulla')}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn-ghost" onClick={() => setAperto('nuovo')}>
          <Plus size={15} aria-hidden /> {t('Aggiungi vettore')}
        </button>
      )}
    </div>
  );
}
