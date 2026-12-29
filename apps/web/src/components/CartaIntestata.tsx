import { t } from '../i18n';
import { Etichetta } from './Aiuto';
import { DEFAULT_AZIENDA, creaOffertaDati, logoEffettivo, priceQuote, type Azienda } from '@cargonova/core';
import { Download, Eye, Save, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { pdfOfferta, scarica } from '../offerta-pdf';
import { PdfPagine } from './PdfPagine';
import { ErrorNote, Modal, Spinner, useAsync, useToast } from './ui';

const KB = 1024;

/** Dati, logo e carta intestata usati nelle offerte in PDF. */
export function CartaIntestata({ isAdmin }: { isAdmin: boolean }) {
  const toast = useToast();
  const q = useAsync(() => api.azienda());
  const [a, setA] = useState<Azienda>(DEFAULT_AZIENDA);
  const [prova, setProva] = useState<{ bytes: Uint8Array<ArrayBuffer>; nome: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) setA(q.data);
  }, [q.data]);
  if (!q.data) return q.error ? <ErrorNote error={q.error} onRetry={q.reload} /> : <Spinner label={t('Carico i dati aziendali')} />;

  const set = (patch: Partial<Azienda>) => setA((x) => ({ ...x, ...patch }));
  const testo = (k: 'nome' | 'indirizzo' | 'localita' | 'paese' | 'piva' | 'telefono' | 'email' | 'web' | 'transitAereo', label: string, cls = '', aiuto?: string) => (
    <div className={cls}>
      <Etichetta per={`az-${k}`} aiuto={aiuto}>
        {label}
      </Etichetta>
      <input id={`az-${k}`} className={`field ${k === 'paese' ? 'uppercase' : ''}`} maxLength={k === 'paese' ? 2 : undefined} value={a[k]} onChange={(e) => set({ [k]: k === 'paese' ? e.target.value.toUpperCase() : e.target.value })} />
    </div>
  );
  const numero = (k: 'validitaGiorni' | 'margineAltoMm' | 'margineBassoMm', label: string, aiuto?: string) => (
    <div>
      <Etichetta per={`az-${k}`} aiuto={aiuto}>
        {label}
      </Etichetta>
      <input id={`az-${k}`} type="number" className="field num" value={a[k]} onChange={(e) => set({ [k]: Number(e.target.value) })} />
    </div>
  );

  function file(k: 'logo' | 'sfondo', f: File | undefined, max: number) {
    if (!f) return;
    if (f.size > max) return toast(t('File troppo grande: massimo {0} KB', Math.round(max / KB)), 'error');
    const r = new FileReader();
    r.onload = () => set({ [k]: String(r.result) });
    r.readAsDataURL(f);
  }

  async function salva() {
    setBusy(true);
    try {
      setA(await api.salvaAzienda(a));
      toast(t('Carta intestata salvata'));
      return true;
    } catch (e) {
      toast((e as Error).message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function anteprima() {
    if (isAdmin && !(await salva())) return;
    try {
      const input = { mode: 'air' as const, grossKg: 250, cbm: 1.2, quoteCurrency: 'CHF', fx: {}, marginPct: 0, lines: [{ code: 'A', label: '', category: 'freight' as const, basis: 'flat' as const, rate: 900, currency: 'CHF', source: 'manuale' as const }, { code: 'B', label: '', category: 'destination' as const, basis: 'flat' as const, rate: 120, currency: 'CHF', source: 'manuale' as const }, { code: 'C', label: '', category: 'transport' as const, basis: 'flat' as const, rate: 90, currency: 'CHF', source: 'manuale' as const }] };
      const oggi = new Date().toISOString().slice(0, 10);
      const dati = creaOffertaDati(
        { clienteAzienda: 'Cliente di prova Srl', clienteNome: 'Mario Rossi', clienteEmail: null, modalita: 'air', direzione: 'import', incoterm: 'EXW', origine: { city: 'Shanghai', country: 'CN' }, destinazione: { city: 'Zurigo', country: 'CH' }, merce: { description: 'Merce di esempio' }, adr: false },
        input, priceQuote(input), a, { numero: 'PROVA', revisione: 1, data: oggi, validaFino: oggi, transitTime: a.transitAereo, linkAccettazione: `${location.origin}/` },
      );
      setProva(await pdfOfferta({ dati }));
    } catch (e) {
      toast(t('Anteprima non riuscita: {0}', (e as Error).message), 'error');
    }
  }

  return (
    <section className="mb-10">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-bold">{t('Carta intestata e offerte')}</h2>
          <p className="text-[14px] text-muted">{t('Intestazione, condizioni e valori predefiniti delle offerte in PDF.')}</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={anteprima} disabled={busy}>
            <Eye size={16} aria-hidden /> {t('Anteprima')}
          </button>
          <button className="btn-primary" disabled={!isAdmin || busy} onClick={salva}>
            <Save size={16} aria-hidden /> {t('Salva')}
          </button>
        </div>
      </div>
      <fieldset disabled={!isAdmin} className="panel grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
        {testo('nome', t('Ragione sociale'), 'col-span-2')}
        {testo('indirizzo', t('Indirizzo'), 'col-span-2')}
        {testo('localita', t('CAP e località'))}
        {testo('paese', t('Paese (CH, IT…)'), '', t('Il paese della vostra sede, due lettere. Serve per capire se una spedizione è import o export. Vale per le pratiche nuove.'))}
        {testo('piva', t('P. IVA / UID'))}
        {testo('telefono', t('Telefono'))}
        {testo('email', 'Email', 'col-span-2')}
        {testo('web', t('Sito web'))}
        {testo('transitAereo', t('Transit time via aerea'), '', t('Testo proposto in ogni nuova offerta aerea.'))}
        {numero('validitaGiorni', t('Validità offerta, giorni'), t('Dopo quanti giorni scade una nuova offerta. Si può cambiare su ogni offerta.'))}
        <div className="col-span-2 md:col-span-4">
          <label className="label" htmlFor="az-cond">
            {t('Condizioni in calce all’offerta')}
          </label>
          <textarea id="az-cond" className="field" rows={3} value={a.condizioni} onChange={(e) => set({ condizioni: e.target.value })} />
        </div>
        <div className="col-span-2 md:col-span-4">
          <label className="label" htmlFor="az-piede">
            {t('Piè di pagina')}
          </label>
          <input id="az-piede" className="field" value={a.piede} onChange={(e) => set({ piede: e.target.value })} placeholder={t('es. dati societari, coordinate bancarie')} />
        </div>
        <FilePick label="Logo" hint={t('PNG o JPG, fino a 300 KB')} value={logoEffettivo(a.logo)} accept="image/png,image/jpeg" onPick={(f) => file('logo', f, 300 * KB)} onClear={() => set({ logo: '' })} onReset={a.logo === null ? undefined : () => set({ logo: null })} />
        <FilePick label={t('Carta intestata completa')} hint={t('PDF, PNG o JPG in A4, fino a 1 MB. Se presente sostituisce logo e dati in testa.')} value={a.sfondo} accept="application/pdf,image/png,image/jpeg" onPick={(f) => file('sfondo', f, 1000 * KB)} onClear={() => set({ sfondo: null })} />
        {a.sfondo && numero('margineAltoMm', t('Spazio in alto, mm'), t('Quanto spazio lasciare libero per l’intestazione della vostra carta.'))}
        {a.sfondo && numero('margineBassoMm', t('Spazio in basso, mm'))}
      </fieldset>
      {prova && (
        <Modal title={t('Anteprima carta intestata')} wide onClose={() => setProva(undefined)}>
          <button className="btn-ghost mb-3" onClick={() => scarica(prova.bytes, prova.nome, 'application/pdf')}>
            <Download size={15} aria-hidden /> {t('Scarica PDF')}
          </button>
          <PdfPagine bytes={prova.bytes} label={t('Anteprima carta intestata')} />
        </Modal>
      )}
    </section>
  );
}

function FilePick({ label, hint, value, accept, onPick, onClear, onReset }: { label: string; hint: string; value: string | null; accept: string; onPick: (f?: File) => void; onClear: () => void; /** Torna al file predefinito */ onReset?: () => void }) {
  return (
    <div className="col-span-2">
      <div className="label">{label}</div>
      <div className="flex flex-wrap items-center gap-3">
        {value?.startsWith('data:image') && <img src={value} alt="" className="h-12 max-w-32 rounded border border-rule bg-white object-contain" />}
        <label className="btn-ghost cursor-pointer">
          <Upload size={15} aria-hidden /> {value ? t('Sostituisci') : t('Scegli file')}
          <input
            type="file"
            className="sr-only"
            accept={accept}
            aria-label={label}
            onChange={(e) => {
              onPick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {value && (
          <button type="button" className="text-[13px] font-semibold text-muted underline" onClick={onClear}>
            {t('Togli')}
          </button>
        )}
        {onReset && (
          <button type="button" className="text-[13px] font-semibold text-muted underline" onClick={onReset}>
            {t('Usa il predefinito')}
          </button>
        )}
      </div>
      <p className="mt-1 text-[12px] text-muted">{hint}</p>
    </div>
  );
}
