import { t } from '../i18n';
import type { PDFDocumentLoadingTask } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import { Spinner } from './ui';

/**
 * Mostra un PDF disegnandone le pagine. Un iframe dipende dal lettore del browser: dove manca
 * (telefoni Android, browser che scaricano i PDF) il riquadro resta bianco.
 */
export function PdfPagine({ bytes, label }: { bytes: Uint8Array; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [stato, setStato] = useState<'carico' | 'ok' | 'errore'>('carico');

  useEffect(() => {
    let annullato = false;
    let task: PDFDocumentLoadingTask | undefined;
    setStato('carico');
    (async () => {
      const [pdfjs, { default: worker }] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
      if (annullato) return;
      pdfjs.GlobalWorkerOptions.workerSrc = worker;
      task = pdfjs.getDocument({ data: bytes.slice() }); // copia: il worker si prende il buffer
      const doc = await task.promise;
      const pagine: HTMLCanvasElement[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const pagina = await doc.getPage(i);
        const canvas = document.createElement('canvas');
        const viewport = pagina.getViewport({ scale: 2 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.className = 'block w-full bg-white shadow-sm';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', t('{0}, pagina {1} di {2}', label, i, doc.numPages));
        await pagina.render({ canvas, viewport }).promise;
        if (annullato) return;
        pagine.push(canvas);
      }
      box.current?.replaceChildren(...pagine);
      setStato('ok');
    })().catch((e) => {
      if (annullato) return;
      console.error(e);
      setStato('errore');
    });
    return () => {
      annullato = true;
      void task?.destroy();
    };
  }, [bytes, label]);

  return (
    <div className="max-h-[68dvh] overflow-auto rounded-lg border border-rule bg-stone-100 p-2 sm:p-4" tabIndex={0} aria-label={label}>
      {stato === 'carico' && <Spinner label={t('Preparo l’anteprima')} />}
      {stato === 'errore' && <p className="p-4 text-[14px] text-red-700">{t('Non riesco a mostrare l’anteprima. Il PDF è pronto: usa «Scarica PDF» per aprirlo.')}</p>}
      <div ref={box} className="mx-auto max-w-3xl space-y-3" hidden={stato !== 'ok'} />
    </div>
  );
}
