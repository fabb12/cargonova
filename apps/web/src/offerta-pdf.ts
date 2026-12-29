/** Genera nel browser il PDF dell'offerta su carta intestata. La libreria PDF si scarica solo quando serve. */
import { creaMime, nomeFileOfferta } from '@cargonova/core';
import { api, type Offerta } from './api';

export async function pdfOfferta(o: Pick<Offerta, 'dati'>): Promise<{ bytes: Uint8Array<ArrayBuffer>; nome: string }> {
  const [{ offertaPdf }, carta] = await Promise.all([import('@cargonova/core/pdf'), api.azienda()]);
  return { bytes: (await offertaPdf(o.dati, carta)) as Uint8Array<ArrayBuffer>, nome: nomeFileOfferta(o.dati) };
}

export function base64(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function scarica(dati: BlobPart, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([dati], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** File .eml: aperto con Outlook, Apple Mail o Thunderbird è una mail pronta con il PDF allegato. */
export function scaricaEml(m: { to: string; subject: string; body: string }, pdf: { bytes: Uint8Array; nome: string }) {
  scarica(creaMime({ ...m, allegato: { nome: pdf.nome, base64: base64(pdf.bytes) }, bozza: true }), pdf.nome.replace(/\.pdf$/, '.eml'), 'message/rfc822');
}
