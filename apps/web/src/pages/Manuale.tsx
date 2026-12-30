import { Printer } from 'lucide-react';
import { marked } from 'marked';
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { SCENE } from '../components/SceneManuale';
import { PageHeader, Spinner } from '../components/ui';
import { lingua, t } from '../i18n';

/** Il testo sta in docs/, una copia per lingua con le stesse sezioni nello stesso ordine. Si scarica solo quando serve. */
const testo = () => (lingua === 'it' ? import('../../../../docs/MANUALE.md?raw') : import('../../../../docs/MANUAL.md?raw'));
const SEZIONI = ['in-breve', 'configurazione', 'mail', 'nuova-richiesta', 'direzione', 'preventivo', 'offerta', 'step', 'tracking', 'fatture', 'clienti', 'agenti', 'impostazioni', 'lingua', 'problemi', 'glossario'];

function impagina(md: string) {
  const [, introduzione, ...parti] = md.split(/^# .+$|^(?=## )/m).filter((x) => x !== undefined).map((x) => x.trim());
  const html = (s: string) => (marked.parse(s, { async: false }) as string).replace(/<table>/g, '<div class="tabella"><table>').replace(/<\/table>/g, '</table></div>');
  return { introduzione: html(introduzione), sezioni: parti.map((p, i) => ({ id: SEZIONI[i], titolo: p.slice(3, p.indexOf('\n')), html: html(p.slice(p.indexOf('\n'))) })) };
}

/** Titolo, animazione se c'è, testo. */
function Sezione({ id, titolo, html }: { id: string; titolo: string; html: string }) {
  const Animazione = SCENE[id];
  return (
    <section id={id} className="scroll-mt-16 md:scroll-mt-6">
      <h2>{titolo}</h2>
      {Animazione && <Animazione />}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </section>
  );
}

export function ManualePage() {
  const { hash } = useLocation();
  const [md, setMd] = useState<string>();
  useEffect(() => {
    testo().then((m) => setMd(m.default));
  }, []);
  const m = useMemo(() => (md ? impagina(md) : undefined), [md]);
  const vai = (id: string) => document.getElementById(id)?.scrollIntoView();
  useEffect(() => {
    if (m && hash) vai(hash.slice(1));
  }, [m, hash]);

  return (
    <>
      <PageHeader
        title={t('Manuale')}
        subtitle={t('Come si usa Cargonova, dalla mail del cliente alla chiusura della pratica.')}
        actions={
          <button className="btn-ghost print:hidden" onClick={() => window.print()} disabled={!m}>
            <Printer size={16} aria-hidden /> {t('Stampa o salva in PDF')}
          </button>
        }
      />
      {!m ? (
        <Spinner label={t('Carico il manuale')} />
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[220px_minmax(0,760px)]">
          <nav aria-label={t('Indice')} className="print:hidden lg:sticky lg:top-6 lg:self-start">
            <ul className="panel grid grid-cols-2 gap-x-3 p-3 text-[14px] lg:block">
              {m.sezioni.map((s) => (
                <li key={s.id}>
                  <button type="button" className="w-full rounded px-2 py-1 text-left font-semibold text-muted hover:bg-mint hover:text-ink" onClick={() => vai(s.id)}>
                    {s.titolo}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <article className="manuale min-w-0">
            <div dangerouslySetInnerHTML={{ __html: m.introduzione }} />
            {m.sezioni.map((s) => (
              <Sezione key={s.id} {...s} />
            ))}
          </article>
        </div>
      )}
    </>
  );
}
