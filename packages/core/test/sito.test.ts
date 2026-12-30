import { describe, expect, it } from 'vitest';
import { daApplicare, daCompletare, pagineUtili, sitoAgente, testoPagina, type InfoSito } from '../src';

describe('sito di un agente', () => {
  it('si ricava dal dominio della mail, non dalle caselle pubbliche', () => {
    expect(sitoAgente('rates@delta-freight.example')).toBe('https://delta-freight.example');
    expect(sitoAgente('delta@163.com')).toBeNull();
    expect(sitoAgente('delta@163.com', 'www.delta.example/en/')).toBe('https://www.delta.example/en');
  });
  it('non accetta indirizzi interni, IP o porte', () => {
    for (const x of ['http://127.0.0.1', 'localhost', '10.0.0.1/x', 'https://a.example:8443', 'http://u:p@a.example', 'db.internal', 'file:///etc/passwd', 'http://[::1]/']) expect(sitoAgente('', x)).toBeNull();
  });
  it('sceglie le pagine utili dello stesso sito', () => {
    const html = `<a href="/service/?id=5">Railway</a><a href='http://www.delta.example/contact/'>Contact</a><a href="/news/1">Service news</a>
      <a href="https://altro.example/service">Service</a><a href="mailto:a@delta.example">Contact</a><a href="/">Home</a><a href="/service/?id=5#x">Railway</a>`;
    expect(pagineUtili(html, 'https://delta.example/', 6)).toEqual(['https://delta.example/service/?id=5', 'http://www.delta.example/contact/']);
  });
  it('tiene il testo e toglie codice e marcatori', () => {
    expect(testoPagina('<style>a{}</style><h1>Rail &amp; Sea</h1><script>x("<p>")</script><p>Shenzhen&nbsp;&#8211; HK</p>')).toBe('Rail & Sea\nShenzhen – HK');
  });
  it('propone solo ciò che manca nella scheda', () => {
    const i = { modalita: ['air', 'rail'], paesiSedi: ['CN', 'HK'] } as InfoSito;
    expect(daApplicare({ modalita: ['air'], paesi: ['CN'] }, i)).toEqual({ modalita: ['rail'], paesi: ['HK'] });
    expect(daApplicare({ modalita: [], paesi: [] }, i)).toEqual({ modalita: ['air', 'rail'], paesi: [] });
  });
  it('non ripropone ciò che è stato ignorato', () => {
    const i = { modalita: ['air', 'rail', 'road'], paesiSedi: ['CN', 'HK'], ignorati: ['rail', 'HK'] } as unknown as InfoSito;
    expect(daApplicare({ modalita: ['air'], paesi: ['CN'] }, i)).toEqual({ modalita: ['road'], paesi: [] });
  });
  it('con la sola email compila la scheda, altrimenti non la tocca', () => {
    const i = { ragioneSociale: 'Delta Freight Ltd', modalita: ['rail', 'air'], paesiSedi: ['CN'] } as InfoSito;
    const a = { nome: 'delta.example', email: 'x@delta.example', lingua: 'en' as const, modalita: [], paesi: [] };
    expect(daCompletare(a, i)).toEqual({ nome: 'Delta Freight Ltd', modalita: ['air', 'rail'], paesi: ['CN'] });
    expect(daCompletare({ ...a, paesi: ['HK'] }, i)).toEqual({ nome: 'Delta Freight Ltd', modalita: ['air', 'rail'] });
    expect(daCompletare({ ...a, nome: 'Delta' }, i)).toEqual({});
  });
});
