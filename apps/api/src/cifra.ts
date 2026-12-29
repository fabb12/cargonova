/** Cifratura dei segreti salvati nel database: la chiave deriva da un secret del Worker, quindi il solo database non basta a leggerli. */
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function chiaveAes(segreto: string, contesto: string) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(segreto), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: new TextEncoder().encode(`cargonova/${contesto}`) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function cifra(segreto: string, contesto: string, testo: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return `${b64(iv)}.${b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chiaveAes(segreto, contesto), new TextEncoder().encode(testo))))}`;
}

export async function decifra(segreto: string, contesto: string, s: string) {
  const [iv, dati] = s.split('.');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await chiaveAes(segreto, contesto), unb64(dati)));
}
