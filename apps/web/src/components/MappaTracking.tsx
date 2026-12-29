import { t } from '../i18n';
import { arco, coordinate, srotola, type DatiTracking, type Punto } from '@cargonova/core';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { Pratica } from '../api';

const SAGOMA = {
  aereo: 'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z',
  nave: 'M12 1.5 17.5 9v12.5h-11V9z',
};
/** Percorso e luoghi prendono il colore dal tema, in index.css */
const MEZZO = '#c2410c';

/** Mappa con percorso registrato, posizione del mezzo e, per gli aerei, la rotta più breve verso destino. */
export default function MappaTracking({ dati, pratica: p }: { dati: DatiTracking; pratica: Pratica }) {
  const div = useRef<HTMLDivElement>(null);
  const mappa = useRef<{ map: L.Map; strato: L.LayerGroup; vista?: string }>(undefined);

  useEffect(() => {
    // Con la rotella si scorre la pagina, non la mappa
    const map = L.map(div.current!, { scrollWheelZoom: false, minZoom: 1, worldCopyJump: false }).setView([30, 20], 2);
    map.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>' }).addTo(map);
    mappa.current = { map, strato: L.layerGroup().addTo(map) };
    const misura = new ResizeObserver(() => map.invalidateSize());
    misura.observe(div.current!);
    return () => {
      misura.disconnect();
      map.remove();
      mappa.current = undefined;
    };
  }, []);

  useEffect(() => {
    const m = mappa.current;
    const ultima = dati.posizioni.at(-1);
    if (!m || !ultima || !dati.mezzo) return;
    m.strato.clearLayers();

    const percorso = srotola(dati.posizioni.map((x): Punto => [x.lat, x.lon]));
    const qui = percorso.at(-1)!;
    const luogo = (x: Pratica['origine'], etichetta: string): Punto | null => {
      const c = coordinate(x?.unlocode);
      if (!c) return null;
      const [punto] = srotola([c], qui[1]);
      // Testo e non HTML: il nome della città viene da mail e documenti
      const nome = document.createElement('span');
      nome.textContent = `${etichetta}: ${x?.city ?? x?.unlocode ?? ''}`;
      L.circleMarker(punto, { radius: 6, className: 'mappa-luogo', weight: 2, fillOpacity: 1 }).bindTooltip(nome).addTo(m.strato);
      return punto;
    };
    const da = luogo(p.origine, t('Origine'));
    const a = luogo(p.destinazione, t('Destino'));
    if (percorso.length > 1) L.polyline(percorso, { className: 'mappa-percorso', weight: 3 }).addTo(m.strato);
    // Per mare la linea retta passerebbe sulla terraferma
    if (a && dati.mezzo.tipo === 'aereo' && dati.stato === 'in_viaggio') L.polyline(srotola(arco(qui, a), qui[1]), { className: 'mappa-percorso', weight: 2, dashArray: '4 7', opacity: 0.7 }).addTo(m.strato);
    L.marker(qui, {
      icon: L.divIcon({
        className: '',
        iconSize: [34, 34],
        html: `<svg viewBox="0 0 24 24" width="34" height="34" style="transform:rotate(${Math.round(ultima.rotta ?? 0)}deg);filter:drop-shadow(0 1px 2px rgba(11,37,69,.5))"><path d="${SAGOMA[dati.mezzo.tipo]}" fill="${MEZZO}" stroke="#fff" stroke-width="1.2"/></svg>`,
      }),
      title: dati.mezzo.nome,
      alt: t('Posizione di {0}', dati.mezzo.nome),
      zIndexOffset: 1000,
    }).addTo(m.strato);

    // Si inquadra una volta sola: gli aggiornamenti non spostano la vista scelta dall'operatore
    const vista = `${p.id}:${dati.mezzo.id}:${p.origine?.unlocode}:${p.destinazione?.unlocode}`;
    if (m.vista !== vista) {
      m.vista = vista;
      m.map.fitBounds(L.latLngBounds([...percorso, ...(da ? [da] : []), ...(a ? [a] : [])]), { padding: [36, 36], maxZoom: 7 });
    }
  }, [dati, p]);

  // isolate: i livelli interni di Leaflet restano sotto finestre e avvisi
  return <div ref={div} className="isolate h-[300px] w-full bg-mint md:h-[380px]" role="region" aria-label={t('Mappa con la posizione di {0}', dati.mezzo?.nome ?? t('trasporto'))} />;
}
