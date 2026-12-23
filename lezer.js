// Leest weekroosters (.xlsx) op het apparaat zelf. Geen bibliotheken, niets gaat het internet op.
// window.Lezer = { leesBestanden, leesBuffer, verplaats, zelfdeNaam, naamSleutel }
(function (g) {
  'use strict';

  const MB = 1024 * 1024;
  const MAX_BESTAND = 40 * MB, MAX_ONDERDEEL = 40 * MB, MAX_ITEMS = 5000, MAX_CELLEN = 300000, MAX_ROOSTERS = 120, MAX_RIJ = 2000;
  const AFDELINGEN = ['MT', 'Balie', 'Kassa', 'HBT', 'Algemeen', 'Montage', 'Overig'];
  const VASTE_RIJ = { MT: 5, Balie: 8, Kassa: 11, HBT: 16, Algemeen: 21, Montage: 34, Overig: 37 };
  const VASTE_KOLOM = [2, 8, 14, 20, 26, 32, 38];
  const KLEUR = { MT: [255, 0, 0], Balie: [0, 176, 80], Kassa: [255, 215, 221], HBT: [0, 112, 192], Algemeen: [166, 166, 166], Montage: [255, 4, 211] };
  const DAGEN = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
  const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

  const TEKST = {
    leeg: 'Dit bestand is leeg. Download het opnieuw en probeer het nog eens.',
    groot: 'Dit bestand is te groot voor een rooster.',
    xls: 'Dit is een oud Excel-bestand (.xls). Open het in Excel, kies "Opslaan als" en dan .xlsx.',
    xlsb: 'Dit soort Excel-bestand kan ik niet lezen. Open het in Excel, kies "Opslaan als" en dan .xlsx.',
    wachtwoord: 'Er zit een wachtwoord op dit bestand. Haal dat er in Excel af en probeer het opnieuw.',
    kapot: 'Dit bestand is beschadigd. Download het opnieuw en probeer het nog eens.',
    geenExcel: 'Dit is geen Excel-bestand. Kies een rooster dat eindigt op .xlsx.',
    nepExcel: 'Er zit geen Excel-rooster in dit bestand. Misschien ging het downloaden mis. Download het opnieuw.',
    zipLeeg: 'In dit zip-bestand zitten geen Excel-roosters.',
    geenRooster: 'Dit Excel-bestand lijkt geen weekrooster te zijn.',
    geenWeek: 'Ik kan niet zien van welke week dit rooster is. Zet het weeknummer in de bestandsnaam, bijvoorbeeld Week51-2026.xlsx.',
    browser: 'Je browser is te oud om Excel-bestanden te openen. Werk je telefoon of browser bij en probeer het opnieuw.',
    lezen: 'Ik kan dit bestand niet openen. Staat het nog in de cloud? Download het dan eerst.',
    anders: 'Ik kan dit bestand niet lezen. Download het opnieuw en probeer het nog eens.'
  };
  class LeesFout extends Error { constructor(code) { super(TEKST[code] || TEKST.anders); this.name = 'LeesFout'; this.code = code; } }
  const stop = (code) => { throw new LeesFout(code); };

  /* ---------- Tekst en namen ---------- */
  const schoon = (s) => String(s == null ? '' : s).normalize('NFC').replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim();
  const kort = (s) => { s = schoon(s); return s.length > 80 ? s.slice(0, 79) + '…' : s; };
  const letters = (s) => (s.match(/\p{L}/gu) || []).length;
  function naamSleutel(naam) { return schoon(naam).toLowerCase().replace(/(\p{L})\1+/gu, '$1'); }
  function zelfdeNaam(a, b) { const x = naamSleutel(a); return x !== '' && x === naamSleutel(b); }

  // Afstand tussen woorden; twee omgewisselde letters tellen als een fout ("decemebr").
  function afstand(a, b) {
    if (Math.abs(a.length - b.length) > 3) return 9;
    const d = [];
    for (let i = 0; i <= a.length; i++) {
      d[i] = [i];
      for (let j = 1; j <= b.length; j++) {
        if (!i) { d[0][j] = j; continue; }
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  // Beste match uit een lijst; -1 als niets lijkt of als er twee even goed lijken.
  function zoekWoord(w, lijst) {
    let best = -1, min = 9, dubbel = false;
    lijst.forEach((x, i) => {
      const a = afstand(w, x);
      if (a < min) { min = a; best = i; dubbel = false; } else if (a === min) dubbel = true;
    });
    const mag = w.length >= 6 ? 2 : w.length >= 4 ? 1 : 0;
    return min <= mag && !dubbel ? best : -1;
  }

  /* ---------- Datums ---------- */
  const DAG = 864e5;
  const isoTekst = (ms) => new Date(ms).toISOString().slice(0, 10);
  const maandagVan = (jaar, week) => { const j4 = Date.UTC(jaar, 0, 4); return j4 - ((new Date(j4).getUTCDay() + 6) % 7) * DAG + (week - 1) * 7 * DAG; };
  function isoWeek(ms) {
    const dag = (new Date(ms).getUTCDay() + 6) % 7, jaar = new Date(ms + (3 - dag) * DAG).getUTCFullYear();
    return { jaar, week: Math.round((ms - dag * DAG - maandagVan(jaar, 1)) / (7 * DAG)) + 1 };
  }
  const bestaatWeek = (jaar, week) => week >= 1 && week <= 53 && isoWeek(maandagVan(jaar, week)).jaar === jaar;

  /* ---------- Zip ---------- */
  let crcTabel = null;
  function crc32(b) {
    if (!crcTabel) {
      crcTabel = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcTabel[n] = c >>> 0; }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = crcTabel[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function openZip(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = bytes.length;
    let e = -1;
    for (let i = n - 22; i >= 0 && i >= n - 22 - 65535; i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) stop('kapot');
    const aantal = dv.getUint16(e + 10, true), lengte = dv.getUint32(e + 12, true), start = dv.getUint32(e + 16, true);
    if (aantal === 0xFFFF || start === 0xFFFFFFFF || aantal > MAX_ITEMS) stop('groot');
    const schuif = e - lengte - start; // bytes die voor de zip geplakt zijn
    if (schuif < 0) stop('kapot');
    const items = new Map(), dec = new TextDecoder('utf-8');
    let p = start + schuif;
    for (let i = 0; i < aantal; i++) {
      if (p + 46 > e || dv.getUint32(p, true) !== 0x02014b50) stop('kapot');
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      if (p + 46 + nl + xl + cl > e) stop('kapot');
      const naam = dec.decode(bytes.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/').replace(/^\/+/, '');
      const t = dv.getUint16(p + 12, true), d = dv.getUint16(p + 14, true);
      items.set(naam.toLowerCase(), {
        naam, vlag: dv.getUint16(p + 8, true), methode: dv.getUint16(p + 10, true), crc: dv.getUint32(p + 16, true),
        klein: dv.getUint32(p + 20, true), groot: dv.getUint32(p + 24, true), plek: dv.getUint32(p + 42, true) + schuif,
        tijd: new Date(1980 + (d >> 9), ((d >> 5) & 15) - 1, d & 31, t >> 11, (t >> 5) & 63, (t & 31) * 2).getTime() || 0
      });
      p += 46 + nl + xl + cl;
    }
    let totaal = 0;
    async function lees(item) {
      if (item.vlag & 1) stop('wachtwoord');
      if (item.groot > MAX_ONDERDEEL || (totaal += item.groot) > 4 * MAX_ONDERDEEL) stop('groot');
      const h = item.plek;
      if (h + 30 > n || dv.getUint32(h, true) !== 0x04034b50) stop('kapot');
      const s = h + 30 + dv.getUint16(h + 26, true) + dv.getUint16(h + 28, true);
      if (s + item.klein > n) stop('kapot');
      const ruw = bytes.subarray(s, s + item.klein);
      let uit;
      if (item.methode === 0) uit = ruw;
      else if (item.methode === 8) uit = await pakUit(ruw, item.groot);
      else stop('kapot');
      if (uit.length !== item.groot || crc32(uit) !== item.crc) stop('kapot');
      return uit;
    }
    return { items, zoek: (naam) => items.get(naam.toLowerCase()), lees };
  }
  async function pakUit(ruw, grootte) {
    let ds;
    try { ds = new DecompressionStream('deflate-raw'); } catch (_) { stop('browser'); }
    const uit = new Uint8Array(grootte), lezer = new Blob([ruw]).stream().pipeThrough(ds).getReader();
    let p = 0;
    try {
      for (;;) {
        const { done, value } = await lezer.read();
        if (done) break;
        if (p + value.length > grootte) { lezer.cancel().catch(() => {}); stop('kapot'); }
        uit.set(value, p); p += value.length;
      }
    } catch (_) { stop('kapot'); }
    if (p !== grootte) stop('kapot');
    return uit;
  }

  /* ---------- XML en werkmap ---------- */
  const alle = (el, naam) => Array.from(el.getElementsByTagNameNS('*', naam));
  const kind = (el, naam) => { for (let k = el && el.firstElementChild; k; k = k.nextElementSibling) if (k.localName === naam) return k; return null; };
  const kinderen = (el, naam) => el ? Array.from(el.children).filter((k) => k.localName === naam) : [];
  const relId = (el) => { for (const a of el.attributes) if (a.localName === 'id' && a.name !== 'id') return a.value; return null; };
  const waar = (v) => v === '1' || v === 'true';
  async function leesXml(zip, pad, verplicht) {
    const item = zip.zoek(pad);
    if (!item) { if (verplicht) stop('kapot'); return null; }
    const b = await zip.lees(item);
    const soort = b[0] === 0xFF && b[1] === 0xFE ? 'utf-16le' : b[0] === 0xFE && b[1] === 0xFF ? 'utf-16be' : 'utf-8';
    const tekst = new TextDecoder(soort).decode(b);
    if (/<!DOCTYPE/i.test(tekst)) stop('kapot');
    const doc = new DOMParser().parseFromString(tekst, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) { if (verplicht) stop('kapot'); return null; }
    return doc;
  }
  function padVan(basis, doel) {
    const delen = doel.startsWith('/') ? [] : basis.split('/').slice(0, -1);
    for (const d of doel.split('/')) { if (d === '..') delen.pop(); else if (d && d !== '.') delen.push(d); }
    return delen.join('/');
  }
  async function leesRels(zip, deel) {
    const i = deel.lastIndexOf('/') + 1, doc = await leesXml(zip, deel.slice(0, i) + '_rels/' + deel.slice(i) + '.rels');
    return doc ? alle(doc, 'Relationship').filter((r) => r.getAttribute('TargetMode') !== 'External')
      .map((r) => ({ id: r.getAttribute('Id'), soort: (r.getAttribute('Type') || '').split('/').pop(), pad: padVan(deel, r.getAttribute('Target') || '') })) : [];
  }
  const ontsnap = (s) => s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  // Tekst uit <si> of <is>: losse <t> en opgemaakte stukjes <r><t>, zonder fonetische hulptekst.
  const rijkeTekst = (el) => el ? ontsnap(Array.from(el.children).map((k) => k.localName === 't' ? k.textContent : k.localName === 'r' ? kinderen(k, 't').map((t) => t.textContent).join('') : '').join('')) : '';

  /* ---------- Kleuren ---------- */
  const hexRgb = (h) => /^[0-9a-f]{6,8}$/i.test(h || '') ? [0, 2, 4].map((i) => parseInt(h.slice(-6).substr(i, 2), 16)) : null;
  function naarHsl([r, gr, b]) {
    r /= 255; gr /= 255; b /= 255;
    const hi = Math.max(r, gr, b), lo = Math.min(r, gr, b), l = (hi + lo) / 2, d = hi - lo;
    if (!d) return [0, 0, l];
    const h = hi === r ? ((gr - b) / d + 6) % 6 : hi === gr ? (b - r) / d + 2 : (r - gr) / d + 4;
    return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
  }
  function naarRgb([h, s, l]) {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    return [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6].map((v) => Math.round((v + m) * 255));
  }
  function metTint(rgb, tint) {
    if (!rgb || !tint) return rgb;
    const k = naarHsl(rgb);
    k[2] = Math.min(1, Math.max(0, tint < 0 ? k[2] * (1 + tint) : k[2] * (1 - tint) + tint));
    return naarRgb(k);
  }
  const OFFICE = ['FFFFFF', '000000', 'E8E8E8', '0E2841', '156082', 'E97132', '196B24', '0F9ED5', 'A02B93', '4EA72E', '467886', '96607D'];
  const PALET = ('000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF ' +
    '000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333').split(' ');
  function leesThema(doc) {
    const schema = doc && alle(doc, 'clrScheme')[0];
    // Excel telt licht/donker omgewisseld ten opzichte van het themabestand.
    const orde = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
    return orde.map((naam, i) => {
      const k = schema && kind(schema, naam), c = k && k.firstElementChild;
      return hexRgb(c && (c.getAttribute('lastClr') || c.getAttribute('val'))) || hexRgb(OFFICE[i]);
    });
  }
  function leesStijlen(doc, thema) {
    if (!doc) return [];
    const eigen = alle(doc, 'indexedColors')[0], palet = eigen ? kinderen(eigen, 'rgbColor').map((c) => c.getAttribute('rgb')) : null;
    const kleur = (c) => {
      if (!c) return null;
      let rgb = null;
      if (c.hasAttribute('rgb')) rgb = hexRgb(c.getAttribute('rgb'));
      else if (c.hasAttribute('theme')) rgb = thema[+c.getAttribute('theme')] || null;
      else if (c.hasAttribute('indexed')) { const i = +c.getAttribute('indexed'); rgb = i < 64 ? hexRgb((palet && palet[i]) || PALET[i < 8 ? i : i - 8]) : null; }
      return metTint(rgb, parseFloat(c.getAttribute('tint')) || 0);
    };
    const root = doc.documentElement;
    const vullingen = kinderen(kind(root, 'fills'), 'fill').map((f) => {
      const p = kind(f, 'patternFill'), v = kind(f, 'gradientFill');
      if (v) return kleur(alle(v, 'color')[0]);
      const soort = p && p.getAttribute('patternType');
      return !soort || soort === 'none' ? null : kleur(kind(p, 'fgColor'));
    }).map((rgb) => rgb && Math.min(...rgb) >= 248 ? null : rgb); // wit telt als geen kleur
    const tijdFormaat = new Set([18, 19, 20, 21, 22, 45, 46, 47]);
    kinderen(kind(root, 'numFmts'), 'numFmt').forEach((f) => {
      if (/h|:mm/i.test((f.getAttribute('formatCode') || '').replace(/\[\$[^\]]*\]|"[^"]*"|\\./g, ''))) tijdFormaat.add(+f.getAttribute('numFmtId'));
    });
    return kinderen(kind(root, 'cellXfs'), 'xf').map((x) => ({ vul: vullingen[+x.getAttribute('fillId')] || null, tijd: tijdFormaat.has(+x.getAttribute('numFmtId')) }));
  }
  function afdelingVanKleur(rgb) {
    if (!rgb) return null;
    for (const naam in KLEUR) if (Math.hypot(...rgb.map((v, i) => v - KLEUR[naam][i])) <= 36) return naam;
    const hi = Math.max(...rgb), lo = Math.min(...rgb);
    return hi - lo <= 8 && lo >= 110 && hi <= 222 ? 'Algemeen' : null;
  }
  function kleurSoort(rgb) {
    if (!rgb) return null;
    const [h, s] = naarHsl(rgb);
    if (s > 0.4 && h >= 47 && h <= 68) return 'geel';
    if (s > 0.2 && h >= 180 && h <= 250) return 'blauw';
    return 'anders';
  }

  /* ---------- Blad ---------- */
  function celPlek(ref) {
    const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/i.exec(ref || '');
    if (!m) return null;
    let k = 0;
    for (const c of m[1].toUpperCase()) k = k * 26 + c.charCodeAt(0) - 64;
    return { r: +m[2], k };
  }
  function leesBlad(doc, teksten, stijlen) {
    const cellen = new Map(), verborgen = new Set(), sl = (r, k) => r * 20000 + k;
    let r = 0, maxRij = 0, maxKol = 0, aantal = 0;
    for (const rij of kinderen(kind(doc.documentElement, 'sheetData'), 'row')) {
      r = +rij.getAttribute('r') || r + 1;
      if (waar(rij.getAttribute('hidden'))) verborgen.add(r);
      let k = 0;
      for (const c of kinderen(rij, 'c')) {
        if (++aantal > MAX_CELLEN) stop('groot');
        const p = celPlek(c.getAttribute('r'));
        k = p ? p.k : k + 1;
        const st = stijlen[+c.getAttribute('s') || 0] || {}, t = c.getAttribute('t') || 'n', v = kind(c, 'v');
        let soort = null, w = null;
        if (t === 'inlineStr') { soort = 's'; w = rijkeTekst(kind(c, 'is')); }
        else if (v) {
          const x = v.textContent;
          if (t === 's') { soort = 's'; w = teksten[+x] || ''; }
          else if (t === 'str') { soort = 's'; w = ontsnap(x); }
          else if (t === 'b') { soort = 'b'; w = waar(x) ? 'WAAR' : 'ONWAAR'; }
          else if (t === 'e') { soort = 'e'; w = x; }
          else if (t === 'd') { soort = 's'; w = x; }
          else if (x.trim() !== '' && isFinite(x)) { soort = 'n'; w = +x; }
        }
        if (soort === 's') { w = schoon(w); if (!w) soort = w = null; }
        if (soort || st.vul) cellen.set(sl(r, k), { soort, w, vul: st.vul || null, tijd: !!st.tijd });
        if (soort) { maxRij = Math.max(maxRij, r); maxKol = Math.max(maxKol, k); }
      }
    }
    maxRij = Math.min(maxRij, MAX_RIJ); // een verdwaalde cel helemaal onderaan mag het lezen niet vertragen
    const samen = [];
    for (const m of alle(doc, 'mergeCell')) {
      const [a, b] = (m.getAttribute('ref') || '').split(':').map(celPlek);
      if (a && b) samen.push({ r1: a.r, k1: a.k, r2: b.r, k2: b.k });
    }
    const LEEG = { soort: null, w: null, vul: null, tijd: false };
    const cel = (rij, kol) => cellen.get(sl(rij, kol)) || LEEG;
    return {
      cel, maxRij, maxKol, verborgen,
      tekst: (rij, kol) => { const c = cel(rij, kol); return c.soort === 's' ? c.w : ''; },
      samengevoegd: (rij, k1, k2) => samen.some((m) => m.r1 <= rij && m.r2 >= rij && m.k1 <= k1 && m.k2 >= k2),
      alleCellen: () => Array.from(cellen, ([s, c]) => ({ r: Math.floor(s / 20000), k: s % 20000, c }))
    };
  }

  /* ---------- Tijden ---------- */
  const klok = (m) => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');
  const maakTijd = (u, m) => u <= 24 && m <= 59 && u * 60 + m <= 1440 ? u * 60 + m : null;
  const KWART = { 0: 0, 15: 15, 25: 15, 30: 30, 45: 45, 50: 30, 75: 45 }; // 9.3 = 9:30, 9,5 = half tien
  function getalTijd(x) {
    if (x < 0) return null;
    if (x <= 1) return Math.round(x * 1440);
    if (x < 25) { const m = KWART[Math.round((x % 1) * 100)]; return m === undefined ? null : maakTijd(Math.floor(x), m); }
    if (Number.isInteger(x) && x >= 100 && x <= 2400) return maakTijd(Math.floor(x / 100), x % 100);
    return x > 30000 && x < 80000 && x % 1 ? Math.round((x % 1) * 1440) : null; // datum met tijd
  }
  function tekstTijd(s) {
    s = s.toLowerCase().replace(/\s*(uur|u|h)\.?$/, '').replace(/^(om|vanaf|van|tot)\s+/, '').trim();
    let m = /^(\d{1,2})(?:\s*[:.,;uh]\s*(\d{2}))?(?::\d{2}(?:\.0+)?)?\s*([ap])?\.?m?\.?$/.exec(s);
    if (m) {
      let u = +m[1];
      if (m[3]) { if (u < 1 || u > 12) return null; u = (u % 12) + (m[3] === 'p' ? 12 : 0); }
      return maakTijd(u, +(m[2] || 0));
    }
    if ((m = /^(\d{1,2})[.,](\d)$/.exec(s))) { const k = KWART[+m[2] * 10]; return k === undefined ? null : maakTijd(+m[1], k); }
    if (/^\d{3,4}$/.test(s)) return maakTijd(Math.floor(+s / 100), +s % 100);
    if (/^[01]?[.,]\d{3,}$/.test(s)) return getalTijd(+s.replace(',', '.'));
    return null;
  }
  function leesTijd(c) { return c.soort === 'n' ? getalTijd(c.w) : c.soort === 's' ? tekstTijd(c.w) : null; }
  function leesBereik(c) { // "9:00-17:00" in een cel
    if (c.soort !== 's') return null;
    const d = c.w.split(/\s*(?:-|–|—|\bt\/m\b|\btot\b)\s*/i);
    if (d.length !== 2) return null;
    const a = tekstTijd(d[0]), b = tekstTijd(d[1]);
    return a === null || b === null ? null : [a, b];
  }

  /* ---------- Titels en kopjes ---------- */
  function leesDagtitel(c, d1904) {
    if (c.soort === 'n') {
      if (c.w < 30000 || c.w > 80000) return null;
      const d = new Date(Date.UTC(1899, 11, 30) + (Math.floor(c.w) + (d1904 ? 1462 : 0)) * DAG);
      return { weekdag: (d.getUTCDay() + 6) % 7, dag: d.getUTCDate(), maand: d.getUTCMonth(), jaar: d.getUTCFullYear() };
    }
    if (c.soort !== 's' || c.w.length > 45) return null;
    const s = c.w.toLowerCase(), uit = { weekdag: -1, dag: 0, maand: -1, jaar: 0 };
    let m = /(?:^|\D)(\d{1,2})[-\/.](\d{1,2})(?:[-\/.](\d{4}|\d{2}))?(?!\d)/.exec(s);
    if (m && +m[2] >= 1 && +m[2] <= 12) { uit.dag = +m[1]; uit.maand = +m[2] - 1; uit.jaar = m[3] ? +m[3] + (m[3].length === 2 ? 2000 : 0) : 0; }
    else if ((m = /(?:^|\D)(\d{1,2})(?!\d)/.exec(s))) uit.dag = +m[1];
    if ((m = /(?:^|\D)(20\d\d)(?!\d)/.exec(s))) uit.jaar = +m[1];
    for (const w of s.match(/\p{L}+/gu) || []) {
      const dag = zoekWoord(w, DAGEN), md = zoekWoord(w, MAANDEN);
      if (uit.weekdag < 0 && dag >= 0) uit.weekdag = dag;
      else if (uit.weekdag < 0 && /^(ma|di|wo|do|vr|za|zo)$/.test(w)) uit.weekdag = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].indexOf(w);
      else if (uit.maand < 0) uit.maand = md >= 0 ? md : /^(jan|feb|mrt|apr|jun|jul|aug|sep|sept|okt|nov|dec)$/.test(w) ? ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'].indexOf(w.slice(0, 3)) : -1;
    }
    if (uit.dag < 1 || uit.dag > 31 || uit.maand < 0) { uit.dag = 0; uit.maand = -1; }
    return uit.weekdag >= 0 || uit.dag ? uit : null;
  }
  function kolomKop(s) {
    s = s.toLowerCase().replace(/[^\p{L}]/gu, '');
    if (/^(begin|start|van)$/.test(s) || afstand(s, 'begintijd') <= 2 || afstand(s, 'starttijd') <= 1) return 'begin';
    if (/^(eind|einde|tot)$/.test(s) || afstand(s, 'eindtijd') <= 2) return 'eind';
    if (/^(naam|namen|medewerkers?)$/.test(s)) return 'naam';
    return null;
  }
  function afdelingVanLabel(s) {
    const w = s.toLowerCase().replace(/\./g, '').match(/\p{L}+/gu);
    if (!w) return null;
    if (/^(mt|management)$/.test(w[0])) return 'MT';
    if (w[0] === 'hbt') return 'HBT';
    if (w[0] === 'overig' || w[0] === 'overige') return 'Overig';
    return ['Balie', 'Kassa', 'Algemeen', 'Montage'].find((a) => afstand(w[0], a.toLowerCase()) <= 1) || null;
  }
  const isOpmerkingKop = (s) => /^opm\p{L}*\s*:?$/iu.test(s);
  const telKop = (s) => { const i = ['ochtend', 'middag', 'avond'].findIndex((x) => afstand(s.toLowerCase().replace(/[^\p{L}]/gu, ''), x) <= 1); return i < 0 ? null : ['ochtend', 'middag', 'avond'][i]; };

  /* ---------- Van blad naar week ---------- */
  function vindIndeling(b, d1904) {
    const top = Math.min(b.maxRij, 20), breed = Math.min(b.maxKol, 200);
    const titelRij = { r: 0, lijst: [] };
    for (let r = 1; r <= top; r++) {
      const lijst = [];
      for (let k = 1; k <= breed; k++) { const t = leesDagtitel(b.cel(r, k), d1904); if (t) lijst.push({ k, t }); }
      if (lijst.length > titelRij.lijst.length) { titelRij.r = r; titelRij.lijst = lijst; }
    }
    let kopRij = 0, koppen = [];
    for (let r = 1; r <= top; r++) {
      const lijst = [];
      for (let k = 1; k <= breed; k++) { const s = kolomKop(b.tekst(r, k)); if (s) lijst.push({ k, s }); }
      if (lijst.length >= 2 && lijst.length > koppen.length) { kopRij = r; koppen = lijst; }
    }
    // Een losse dagnaam in een opmerking is nog geen titelrij.
    if (titelRij.lijst.length === 1 && (koppen.length > 3 || titelRij.r > 2)) titelRij.lijst = [];
    let titels = titelRij.lijst;
    if (titels.length > 7) titels = titels.filter((x) => x.t.weekdag >= 0).slice(0, 7);

    // Begin van elk dagblok: de titel, of anders een kolomkop die bij geen enkele titel hoort.
    const uitKop = [];
    koppen.forEach((h, i) => {
      const vorige = koppen[i - 1], orde = { begin: 0, eind: 1, naam: 2 };
      if (!vorige || orde[h.s] <= orde[vorige.s] || h.k - vorige.k > 3) uitKop.push(h.k - orde[h.s]);
    });
    let starts = titels.map((x) => ({ k: x.k, titel: x.t }));
    for (const k of uitKop) if (!starts.some((s) => Math.abs(s.k - k) <= 3)) starts.push({ k: Math.max(1, k), titel: null });
    starts.sort((x, y) => x.k - y.k);
    let vast = false;
    if (starts.length > 7) starts = starts.slice(0, 7);
    if (!starts.length) { vast = true; starts = VASTE_KOLOM.map((k) => ({ k, titel: null })); }
    if (starts.length === 7) starts.forEach((s, i) => { s.i = i; });
    else {
      const wd = starts.map((s) => s.titel ? s.titel.weekdag : -1);
      const oplopend = wd.every((w, i) => w >= 0 && (!i || w > wd[i - 1]));
      const anker = starts.findIndex((s) => s.titel && s.titel.weekdag >= 0);
      const basis = oplopend || anker < 0 ? VASTE_KOLOM[0] : starts[anker].k - 6 * starts[anker].titel.weekdag;
      starts.forEach((s, i) => { s.i = oplopend ? wd[i] : Math.min(6, Math.max(0, Math.round((s.k - basis) / 6))); });
      starts = starts.filter((s, i) => !i || s.i > starts[i - 1].i);
      // Ontbrekende dagen: reken vanaf de dichtstbijzijnde dag, zes kolommen per dag.
      const gevonden = starts.slice();
      for (let i = 0; i < 7; i++) {
        if (gevonden.some((s) => s.i === i)) continue;
        const buur = gevonden.slice().sort((x, y) => Math.abs(x.i - i) - Math.abs(y.i - i))[0], k = buur.k + (i - buur.i) * 6;
        const past = k >= 1 && gevonden.every((s) => (s.i < i ? k - s.k >= 5 : s.k - k >= 3));
        starts.push({ k: past ? k : 0, titel: null, i, geraden: true });
      }
      starts.sort((x, y) => x.i - y.i);
    }
    const echte = starts.filter((s) => s.k);
    echte.forEach((s, j) => { s.eindKol = j + 1 < echte.length ? echte[j + 1].k - 1 : s.k + 5; });
    return { titelRij: titels.length ? titelRij.r : 0, titelAantal: titels.length, kopRij, kopAantal: koppen.length, blokken: starts, vast };
  }

  function vindKolommen(b, blok, kopRij) {
    const uit = { begin: 0, eind: 0, naam: 0 };
    const rijen = kopRij ? [kopRij, kopRij - 1, kopRij + 1] : [];
    for (const r of rijen) {
      for (let k = blok.k; k <= blok.eindKol; k++) { const s = kolomKop(b.tekst(r, k)); if (s && !uit[s]) uit[s] = k; }
      if (uit.begin || uit.eind || uit.naam) break;
    }
    if (!uit.begin) uit.begin = uit.eind ? Math.max(blok.k, uit.eind - 1) : uit.naam ? Math.max(blok.k, uit.naam - 2) : blok.k;
    if (!uit.eind || uit.eind === uit.begin) uit.eind = uit.begin + 1;
    if (!uit.naam) {
      let best = uit.eind + 1, meest = 0;
      for (let k = uit.eind + 1; k <= blok.eindKol; k++) {
        let n = 0;
        for (let r = (kopRij || 4) + 1; r <= b.maxRij; r++) { const s = b.tekst(r, k); if (letters(s) >= 2 && !telKop(s)) n++; }
        if (n > meest) { meest = n; best = k; }
      }
      uit.naam = best;
    }
    return uit;
  }

  function uitBestandsnaam(naam) {
    const s = naam.split('/').pop().replace(/\.[a-z]+$/i, '');
    let m = /(?:week|wk|(?:^|[^a-z])w)[\s._-]*0?(\d{1,2})(?!\d)/i.exec(s);
    const j = /(?:^|\D)(20\d\d)(?!\d)/.exec(s);
    if (!m) m = /(?:^|[^\d-])0?(\d{1,2})\s*[-_ ]\s*20\d\d(?!\d)/.exec(s);
    const w = m ? +m[1] : 0;
    return { week: w >= 1 && w <= 53 ? w : 0, jaar: j ? +j[1] : 0 };
  }

  function klopt(titel, ms) {
    const d = new Date(ms);
    if (titel.weekdag >= 0 && titel.weekdag !== (d.getUTCDay() + 6) % 7) return false;
    return !titel.dag || (titel.dag === d.getUTCDate() && titel.maand === d.getUTCMonth() && (!titel.jaar || titel.jaar === d.getUTCFullYear()));
  }
  function bepaalWeek(b, ind, bestand, nu, meld) {
    const naam = uitBestandsnaam(bestand), titels = ind.blokken.filter((s) => s.titel && s.titel.dag);
    let bladWeek = 0;
    for (let r = 1; r <= 3 && !bladWeek; r++) for (let k = 1; k <= 3 && !bladWeek; k++) {
      const c = b.cel(r, k), m = c.soort === 's' && /^(?:week|wk|weeknummer)[\s.:_-]*(\d{1,2})(?!\d)/i.exec(c.w);
      const w = m ? +m[1] : r === 1 && k === 1 && c.soort === 'n' && Number.isInteger(c.w) ? c.w : 0;
      if (w >= 1 && w <= 53) bladWeek = w;
    }
    const punten = (jaar, week) => titels.filter((s) => klopt(s.titel, maandagVan(jaar, week) + s.i * DAG)).length;
    const nuMs = nu.getTime(), nuJaar = nu.getFullYear();
    let weken = [naam.week, bladWeek].filter((w, i, l) => w && l.indexOf(w) === i);
    const geenNummer = !weken.length;
    if (geenNummer) weken = Array.from({ length: 53 }, (_, i) => i + 1);
    const zoek = (jaren) => {
      let best = null;
      for (const jaar of jaren) weken.forEach((week, vk) => {
        if (!bestaatWeek(jaar, week)) return;
        const p = punten(jaar, week), ver = Math.abs(maandagVan(jaar, week) + 3 * DAG - nuMs);
        // Meeste kloppende titels wint; dan de bestandsnaam boven het blad; dan het dichtst bij vandaag.
        if (!best || p > best.p || (p === best.p && !geenNummer && vk < best.vk) || (p === best.p && (geenNummer || vk === best.vk) && ver < best.ver)) best = { jaar, week, p, vk, ver };
      });
      return best;
    };
    const jaren = titels.map((s) => s.titel.jaar).filter(Boolean);
    const ruim = [-2, -1, 0, 1, 2].map((x) => nuJaar + x).concat(jaren);
    let keus = naam.jaar ? zoek([naam.jaar]) : null;
    if (!keus) keus = zoek(naam.jaar ? [naam.jaar - 1, naam.jaar, naam.jaar + 1] : ruim);
    // Rond nieuwjaar zet men soms het gewone jaar in de naam: week 1 van 2026 begint op 29 december 2025.
    let rondJaar = false;
    if (keus && naam.jaar && keus.jaar === naam.jaar && keus.p <= 1 && titels.length >= 4) {
      const buur = zoek([naam.jaar - 1, naam.jaar + 1]);
      const raakt = buur && [0, 6].some((i) => new Date(maandagVan(buur.jaar, buur.week) + i * DAG).getUTCFullYear() === naam.jaar);
      // Week 52 van vorig jaar kan ook een oud, niet bijgewerkt blad zijn; dan telt wat het dichtst bij vandaag ligt.
      if (raakt && buur.p >= titels.length - 1 && (buur.jaar > naam.jaar || buur.ver < keus.ver)) { keus = buur; rondJaar = true; }
    }
    if (!keus || (geenNummer && keus.p < Math.min(2, Math.max(1, titels.length)))) stop('geenWeek');
    if (naam.week && bladWeek && naam.week !== bladWeek)
      meld(null, 'De bestandsnaam zegt week ' + naam.week + ', maar in Excel staat week ' + bladWeek + '. Ik gebruik week ' + keus.week + '.');
    // Zegt de bestandsnaam iets anders dan het blad, dan laat de app je kiezen.
    if (naam.week && naam.week !== keus.week && bestaatWeek(naam.jaar || keus.jaar, naam.week)) keus.ander = { jaar: naam.jaar || keus.jaar, week: naam.week };
    if (rondJaar) meld(null, 'In de bestandsnaam staat ' + naam.jaar + ', maar aan de datums te zien is dit week ' + keus.week + ' van ' + keus.jaar + '.');
    else if (naam.jaar && keus.jaar !== naam.jaar) meld(null, 'In ' + naam.jaar + ' bestaat geen week ' + keus.week + '. Ik gebruik week ' + keus.week + ' van ' + keus.jaar + '.');
    return keus;
  }

  function maakWeek(b, ind, bestand, nu) {
    const meldingen = [], meld = (datum, tekst) => { if (!meldingen.some((m) => m.datum === datum && m.tekst === tekst)) meldingen.push({ datum, tekst }); };
    const { jaar, week, ander } = bepaalWeek(b, ind, bestand, nu, meld);
    const maandag = maandagVan(jaar, week), datumVan = (i) => isoTekst(maandag + i * DAG);
    const mooieDatum = (i) => { const d = new Date(maandag + i * DAG); return DAGEN[i] + ' ' + d.getUTCDate() + ' ' + MAANDEN[d.getUTCMonth()]; };
    if (ind.vast) meld(null, 'Ik zie geen dagen boven het rooster. Ik ga ervan uit dat de week gewoon op maandag begint.');

    const fout = ind.blokken.filter((s) => s.titel && !klopt(s.titel, maandag + s.i * DAG));
    if (fout.length >= 4) meld(null, 'De datums in Excel passen niet bij week ' + week + ' van ' + jaar + '. Ik gebruik de datums van week ' + week + '.');
    else fout.forEach((s) => meld(datumVan(s.i), 'In Excel staat hier "' + kort(b.cel(ind.titelRij, s.k).soort === 's' ? b.tekst(ind.titelRij, s.k) : s.titel.dag + ' ' + MAANDEN[s.titel.maand]) + '", maar dit is ' + mooieDatum(s.i) + '.'));

    const blokken = ind.blokken.filter((s) => s.k);
    ind.blokken.filter((s) => !s.k).forEach((s) => meld(datumVan(s.i), 'Deze dag kan ik niet vinden in het Excel-bestand.'));

    // Kolommen, kopjes en telling per dag.
    for (const bl of blokken) {
      bl.kol = vindKolommen(b, bl, ind.kopRij);
      const { begin, eind, naam } = bl.kol;
      bl.eindKol = Math.max(bl.eindKol, naam);
      bl.drie = [begin, eind, naam];
      bl.telRij = 0;
      for (let r = (ind.kopRij || ind.titelRij) + 1; r <= b.maxRij && !bl.telRij; r++) {
        let n = 0;
        for (let k = bl.k; k <= bl.eindKol; k++) if (telKop(b.tekst(r, k))) n++;
        if (n >= 2) bl.telRij = r;
      }
    }
    const meest = (l) => { const t = {}; let best = 0; l.forEach((x) => { t[x] = (t[x] || 0) + 1; if (!best || t[x] > t[best]) best = x; }); return best; };
    const telRij = meest(blokken.map((x) => x.telRij).filter(Boolean));
    blokken.forEach((x) => { x.eindRij = (x.telRij || telRij || b.maxRij + 1) - 1; });

    const bekend = new Set(); // namen die ergens gewoon in de naamkolom staan
    for (const bl of blokken) for (let r = (ind.kopRij || 4) + 1; r <= bl.eindRij; r++) {
      const s = b.tekst(r, bl.kol.naam);
      if (s && !afdelingVanLabel(s)) bekend.add(naamSleutel(s));
    }
    let opmRij = 0; // rij met "Opmerkingen"; de rij eronder is de opmerking zelf
    for (let r = ind.titelRij + 1; r <= ind.titelRij + 6 && !opmRij; r++) if (blokken.some((x) => isOpmerkingKop(b.tekst(r, x.k)))) opmRij = r;
    const eersteRij = ind.kopRij ? ind.kopRij + 1 : opmRij ? opmRij + 2 : ind.titelRij + 1;
    for (const bl of blokken) {
      bl.kopjes = new Map(); bl.twijfel = [];
      const { begin, eind, naam } = bl.kol;
      for (let r = eersteRij; r <= bl.eindRij; r++) {
        const c = bl.drie.map((k) => b.cel(r, k)), samen = b.samengevoegd(r, begin, naam);
        const tekst = c.map((x) => x.soort === 's' ? x.w : '').find(Boolean) || '';
        if (c.some((x) => x.soort && x.soort !== 's')) continue;
        const inNaam = b.tekst(r, naam), label = tekst ? afdelingVanLabel(tekst) : null;
        const vul = samen ? [c[0].vul] : c.map((x) => x.vul), kl = afdelingVanKleur(vul[0]);
        const kleur = kl && vul.every((v) => afdelingVanKleur(v) === kl) ? kl : null;
        if (inNaam && !samen && !(label && kleur)) continue; // gewoon iemand
        if (label) {
          bl.kopjes.set(r, kleur || label);
          if (kleur && kleur !== label) meld(datumVan(bl.i), 'Bij het kopje "' + kort(tekst) + '" hoort de kleur van ' + kleur + '. Ik heb de kleur aangehouden.');
        } else if (kleur && samen && !(tekst && bekend.has(naamSleutel(tekst)))) {
          bl.kopjes.set(r, kleur);
          if (tekst) meld(datumVan(bl.i), 'Het kopje "' + kort(tekst) + '" ken ik niet. Aan de kleur te zien is het ' + kleur + '.');
        } else if (kleur && !tekst) bl.twijfel.push({ r, kleur });
        else if (samen && !vul[0] && !(tekst && bekend.has(naamSleutel(tekst))) && leesBereik(c[0]) === null) {
          if (tekst) { bl.kopjes.set(r, 'Overig'); meld(datumVan(bl.i), 'Het kopje "' + kort(tekst) + '" ken ik niet. De namen eronder staan bij Overig.'); }
          else bl.twijfel.push({ r, kleur: null });
        }
      }
    }
    // Kopjes zonder tekst of kleur: kijk naar dezelfde rij op andere dagen, daarna naar de plek.
    const perRij = new Map();
    for (const bl of blokken) for (const [r, a] of bl.kopjes) { if (!perRij.has(r)) perRij.set(r, []); perRij.get(r).push(a); }
    const verschuiving = ind.kopRij ? ind.kopRij - 4 : ind.titelRij ? ind.titelRij - 1 : 0;
    for (const bl of blokken) {
      const heeft = (a) => Array.from(bl.kopjes.values()).includes(a);
      for (const { r, kleur } of bl.twijfel) {
        const buren = perRij.get(r);
        if (kleur) { if (buren && buren.includes(kleur)) bl.kopjes.set(r, kleur); continue; }
        if (buren) { bl.kopjes.set(r, meest(buren)); continue; }
        const ervoor = Array.from(bl.kopjes).filter(([x]) => x < r).sort((x, y) => y[0] - x[0])[0];
        const erna = Array.from(bl.kopjes).filter(([x]) => x > r).sort((x, y) => x[0] - y[0])[0];
        const i1 = ervoor ? AFDELINGEN.indexOf(ervoor[1]) : -1, i2 = erna ? AFDELINGEN.indexOf(erna[1]) : AFDELINGEN.length;
        const vast = AFDELINGEN.find((a) => VASTE_RIJ[a] + verschuiving === r);
        if (i2 - i1 === 2) bl.kopjes.set(r, AFDELINGEN[i1 + 1]);
        else if (vast && !heeft(vast)) bl.kopjes.set(r, vast);
      }
      for (const [r, l] of perRij) {
        const a = meest(l);
        if (l.length >= 2 && !bl.kopjes.has(r) && !heeft(a) && r <= bl.eindRij) bl.kopjes.set(r, a);
      }
    }
    const geenKopjes = !blokken.some((x) => x.kopjes.size);
    if (geenKopjes) {
      blokken.forEach((bl) => AFDELINGEN.forEach((a) => bl.kopjes.set(VASTE_RIJ[a] + verschuiving, a)));
      meld(null, 'Ik zie geen kopjes van afdelingen. Ik heb de afdelingen gekozen op de plek in het rooster.');
    }
    const eersteKopje = Math.min(...blokken.map((x) => Math.min(...x.kopjes.keys())));

    const dagen = [];
    for (let i = 0; i < 7; i++) {
      const datum = datumVan(i), dag = { datum, opmerking: '', diensten: [], telling: null }, bl = blokken.find((x) => x.i === i);
      dagen.push(dag);
      if (!bl) continue;
      const zeg = (t) => meld(datum, t);
      // Zonder kolomkoppen begint het rooster bij het eerste kopje.
      const bodyStart = ind.kopRij ? ind.kopRij + 1 : Math.max(eersteRij, Math.min(eersteKopje, 5 + verschuiving));
      const opm = [];
      for (let r = ind.titelRij + 1; r < bodyStart; r++) for (let k = bl.k; k <= bl.eindKol; k++) {
        let s = b.tekst(r, k);
        if (!s || isOpmerkingKop(s) || r === ind.kopRij && k <= bl.kol.naam || kolomKop(s)) continue;
        s = s.replace(/^opmerking(en)?\s*:\s*/i, '');
        if (s && !opm.includes(s)) opm.push(s);
      }
      dag.opmerking = opm.join(' · ').slice(0, 500);

      let afdeling = null;
      for (let r = bodyStart; r <= bl.eindRij; r++) {
        if (bl.kopjes.has(r)) {
          afdeling = bl.kopjes.get(r);
          if (!geenKopjes && !b.tekst(r, bl.kol.naam)) { losseTekst(r); continue; }
          if (afdelingVanLabel(b.tekst(r, bl.kol.naam))) continue;
        }
        leesRij(r, afdeling || AFDELINGEN.slice().reverse().find((a) => VASTE_RIJ[a] + verschuiving <= r) || 'Overig');
      }
      // Telling onderaan, en namen die daar nog onder staan.
      const tr = bl.telRij || telRij;
      if (tr) {
        const t = { ochtend: null, middag: null, avond: null };
        ['ochtend', 'middag', 'avond'].forEach((soort, j) => {
          let k = 0;
          for (let x = bl.k; x <= bl.eindKol; x++) if (telKop(b.tekst(tr, x)) === soort) k = x;
          k = k || (bl.telRij ? 0 : bl.k + j);
          for (let r = tr + 1; k && r <= tr + 2 && t[soort] === null; r++) if (b.cel(r, k).soort === 'n') t[soort] = b.cel(r, k).w;
        });
        if (Object.values(t).some((x) => x !== null)) dag.telling = t;
        for (let r = tr; r <= b.maxRij; r++) for (let k = bl.k; k <= bl.eindKol; k++)
          if (letters(b.tekst(r, k)) >= 2 && !telKop(b.tekst(r, k))) zeg('Bij de telling onderaan staat nog "' + kort(b.tekst(r, k)) + '". Dat staat niet in je rooster.');
      }

      function extra(r) {
        const uit = [];
        for (let k = bl.k; k <= bl.eindKol; k++) {
          if (bl.drie.includes(k)) continue;
          const c = b.cel(r, k);
          if (c.soort === 's') uit.push(c.w);
          else if (c.soort === 'n' && c.w !== 0) uit.push(c.tijd && getalTijd(c.w) !== null ? klok(getalTijd(c.w)) : String(Math.round(c.w * 100) / 100).replace('.', ','));
        }
        return uit;
      }
      function losseTekst(r) { const e = b.tekst(r, bl.kol.eind), x = (e && !afdelingVanLabel(e) ? [e] : []).concat(extra(r)); if (x.some((s) => letters(s))) zeg('Er staat een losse tekst zonder naam: "' + kort(x.join(' · ')) + '".'); }

      function leesRij(r, afd) {
        const { begin: kb, eind: ke, naam: kn } = bl.kol, cb = b.cel(r, kb), ce = b.cel(r, ke), cn = b.cel(r, kn);
        const samen = b.samengevoegd(r, kb, kn), notities = extra(r);
        let bt = leesTijd(cb), et = leesTijd(ce);
        const bereik = leesBereik(cb) || (cb.soort ? null : leesBereik(ce));
        if (bereik) [bt, et] = bereik;
        if (bt === 0 && et === 0) bt = et = null; // lege formules geven 0
        if (!ce.soort && et === 0) et = null;
        let naam = cn.soort === 's' ? cn.w : '', naamUit = 0;
        const woorden = [];
        [[cb, bt, kb], [ce, et, ke]].forEach(([c, t, k]) => {
          if (c.soort === 'e') { woorden.push(''); return; }
          if (!c.soort || t !== null || bereik || c.w === 0) return;
          const w = String(c.w);
          if (!naam && c.soort === 's' && letters(w) >= 2 && !/^(vrij|ziek|verlof|vakantie)/i.test(w)) { naam = w; naamUit = k; } else woorden.push(w);
        });
        const tijden = bt !== null && et !== null ? klok(bt) + '–' + klok(et) : bt !== null ? 'vanaf ' + klok(bt) : et !== null ? 'tot ' + klok(et) : '';
        if (letters(naam) < 1) {
          if (cn.soort === 'e') zeg('Bij ' + afd + ' staat een fout in Excel op de plek van een naam' + (tijden ? ' (' + tijden + ')' : '') + '.');
          else if (tijden) zeg('Bij ' + afd + ' staat een dienst zonder duidelijke naam (' + tijden + ')' + (notities.length ? '. Ernaast staat "' + kort(notities.join(' · ')) + '"' : '') + '.');
          else if (cn.soort && cn.w !== 0 && !/^[-–—.\s]*$/.test(String(cn.w))) zeg('Bij ' + afd + ' staat "' + kort(cn.w) + '" op de plek van een naam. Dat begrijp ik niet.');
          else if (notities.length || woorden.some(Boolean)) { const x = woorden.filter(Boolean).concat(notities); if (x.some((s) => letters(s))) zeg('Er staat een losse tekst zonder naam: "' + kort(x.join(' · ')) + '".'); }
          return;
        }
        if (naamUit && !samen) zeg('De naam "' + kort(naam) + '" staat in een andere kolom dan normaal.');
        if (b.verborgen.has(r)) zeg('"' + kort(naam) + '" staat in een verborgen rij in Excel.');

        const vul = samen ? [cb.vul] : [cb.vul, ce.vul, cn.vul], soorten = vul.map(kleurSoort);
        const markering = ['geel', 'blauw', 'anders'].find((s) => soorten.includes(s)) || null;
        let status = 'onbekend', begin = null, eind = null;
        const vrijWoord = woorden.some((w) => /^(vrij|verlof|vakantie)\b/i.test(w));
        if (bt !== null && et !== null) {
          if (et === 0) et = 1440;
          if (et > bt) { status = 'werk'; begin = bt; eind = et; }
          else {
            notities.unshift('In Excel staat ' + tijden);
            zeg('De tijden van ' + kort(naam) + ' kloppen niet (' + tijden + '). Vraag even na wat het moet zijn.');
          }
        } else if (tijden) {
          begin = bt; eind = et;
          const mis = (bt === null ? 'begintijd' : 'eindtijd'), raar = woorden.filter(Boolean).join(' ');
          notities.unshift('Werkt ' + tijden + ', ' + mis + ' onbekend' + (raar ? ' (in Excel staat "' + kort(raar) + '")' : ''));
          zeg('Van ' + kort(naam) + ' kan ik de ' + mis + ' niet lezen' + (raar ? ': "' + kort(raar) + '"' : '') + '.');
        } else {
          if (markering === 'geel' || vrijWoord) status = 'vrij';
          const over = woorden.filter((w) => w && !/^vrij$/i.test(w));
          const onleesbaar = over.some((w) => /\d/.test(w)) || woorden.includes('');
          // "In Excel staat" aan het begin betekent voor de app: wel ingepland, maar de tijd is niet duidelijk.
          if (onleesbaar && status === 'onbekend') notities.unshift('In Excel staat ' + (over.length ? '"' + kort(over.join(' ')) + '"' : 'een fout op de plek van de tijd'));
          else notities.unshift(...over.filter((w, j) => over.indexOf(w) === j));
          if (onleesbaar) zeg('De tijden van ' + kort(naam) + ' kan ik niet lezen' + (over.length ? ': "' + kort(over.join(' ')) + '"' : '') + '.');
        }
        dag.diensten.push({
          afdeling: afd, naam: kort(naam), begin, eind, status, markering,
          afwijkend: status === 'werk' && !samen && (soorten[0] === 'geel' || soorten[1] === 'geel'),
          notitie: notities.join(' · ').slice(0, 300)
        });
      }
      const dubbel = new Set();
      dag.diensten.filter((d) => d.status === 'vrij').forEach((d) => {
        const k = naamSleutel(d.naam); if (dubbel.has(k)) return; dubbel.add(k);
        if (dag.diensten.some((x) => x.status === 'werk' && naamSleutel(x.naam) === k)) zeg(d.naam + ' staat in Excel als vrij, maar ook met een dienst. Vraag even na wat klopt.');
      });
    }

    blokken.filter((x) => x.geraden && !dagen[x.i].diensten.length).forEach((x) => meld(datumVan(x.i), 'Deze dag kan ik niet vinden in het Excel-bestand.'));

    // Tekst naast de dagen (bijvoorbeeld voor maandag of na zondag) niet stil weglaten.
    const eerste = Math.min(...blokken.map((x) => x.k)), laatste = Math.max(...blokken.map((x) => x.eindKol)), los = [];
    for (const { r, k, c } of b.alleCellen()) {
      if (k >= eerste && k <= laatste) continue;
      if (c.soort === 's' && letters(c.w) >= 2 && !/^(week|wk)\b/i.test(c.w) && !isOpmerkingKop(c.w) && !afdelingVanLabel(c.w) && !kolomKop(c.w)) los.push({ r, w: c.w });
    }
    los.sort((x, y) => x.r - y.r).slice(0, 5).forEach((x) => meld(null, 'Naast de dagen staat nog: "' + kort(x.w) + '".'));
    if (los.length > 5) meld(null, 'Naast de dagen staan nog ' + (los.length - 5) + ' andere teksten.');
    if (!dagen.some((d) => d.diensten.length)) meld(null, 'Er staan nog geen namen in dit rooster.');

    const uit = { id: weekId(jaar, week), jaar, week, bestand: bestand.split('/').pop(), ingelezen: nu.toISOString(), dagen, meldingen };
    if (ander) Object.defineProperty(uit, 'ander', { value: ander });
    return uit;
  }
  const weekId = (jaar, week) => jaar + '-W' + String(week).padStart(2, '0');
  // Zelfde rooster, maar dan op de datums van een andere week.
  function verplaats(w, { jaar, week }) {
    const datums = w.dagen.map((d, i) => isoTekst(maandagVan(jaar, week) + i * DAG));
    return Object.assign({}, w, { id: weekId(jaar, week), jaar, week, dagen: w.dagen.map((d, i) => Object.assign({}, d, { datum: datums[i] })),
      meldingen: [{ datum: null, tekst: 'In Excel staat week ' + w.week + '. Jij koos week ' + week + ', zoals in de bestandsnaam.' }]
        .concat(w.meldingen.filter((m) => !/^(De bestandsnaam zegt week|De datums in Excel passen niet)/.test(m.tekst) && !/^In Excel staat hier "/.test(m.tekst))
          .map((m) => ({ datum: m.datum && datums[w.dagen.findIndex((d) => d.datum === m.datum)] || null, tekst: m.tekst }))) });
  }

  // Is dit een weekrooster? Dagtitels of kolomkoppen tellen; anders minstens drie afdelingskopjes op de vaste plek.
  function lijktRooster(b, ind) {
    if (ind.titelAantal >= 3 && (ind.kopAantal >= 2 || afdelingen() >= 2)) return true;
    if (ind.kopAantal >= 6) return true;
    return afdelingen() >= 3 && (ind.titelAantal > 0 || ind.kopAantal > 0 || /^(week|wk)\s*\d/i.test(b.tekst(1, 1)));
    function afdelingen() {
      const s = new Set();
      for (const bl of ind.blokken) for (let r = 2; bl.k && r <= Math.min(b.maxRij + 1, 80); r++) {
        const a = afdelingVanLabel(b.tekst(r, bl.k)) || (b.samengevoegd(r, bl.k, bl.k + 2) && afdelingVanKleur(b.cel(r, bl.k).vul));
        if (a) s.add(a);
      }
      return s.size;
    }
  }

  async function leesWerkmap(zip, bestand, nu) {
    const start = (await leesXml(zip, '_rels/.rels')), rel = start && alle(start, 'Relationship').find((r) => /\/officeDocument$/.test(r.getAttribute('Type') || ''));
    const wbPad = rel ? padVan('', rel.getAttribute('Target') || '') : 'xl/workbook.xml';
    if (/\.bin$/i.test(wbPad)) stop('xlsb');
    const wb = await leesXml(zip, wbPad, true);
    if (wb.documentElement.localName !== 'workbook') stop('geenExcel');
    const rels = await leesRels(zip, wbPad), van = (soort) => (rels.find((r) => r.soort === soort) || {}).pad;
    const map = wbPad.slice(0, wbPad.lastIndexOf('/') + 1);
    const sst = await leesXml(zip, van('sharedStrings') || map + 'sharedStrings.xml');
    const teksten = sst ? kinderen(sst.documentElement, 'si').map(rijkeTekst) : [];
    const stijlen = leesStijlen(await leesXml(zip, van('styles') || map + 'styles.xml'), leesThema(await leesXml(zip, van('theme') || map + 'theme/theme1.xml')));
    const wbPr = alle(wb, 'workbookPr')[0], d1904 = !!wbPr && waar(wbPr.getAttribute('date1904'));
    let week = null, eersteFout = null;
    for (const s of alle(wb, 'sheet')) {
      if (/hidden/i.test(s.getAttribute('state') || '')) continue;
      const r = rels.find((x) => x.id === relId(s));
      if (r && r.soort !== 'worksheet') continue;
      let b, ind;
      try {
        b = leesBlad(await leesXml(zip, r ? r.pad : map + 'worksheets/sheet1.xml', true), teksten, stijlen);
        ind = vindIndeling(b, d1904);
        if (!lijktRooster(b, ind)) continue;
      } catch (e) { if (!week) eersteFout = eersteFout || e; continue; }
      if (week) { week.meldingen.push({ datum: null, tekst: 'In dit bestand staat nog een rooster op het tabblad "' + kort(s.getAttribute('name')) + '". Ik lees alleen het eerste.' }); break; }
      week = maakWeek(b, ind, bestand, nu);
    }
    if (!week) { if (eersteFout) throw eersteFout; stop('geenRooster'); }
    return week;
  }

  /* ---------- Bestanden ---------- */
  function bevat(bytes, tekst) { // tekst als UTF-16LE, zoals in oude Office-bestanden
    const eind = bytes.length - tekst.length * 2;
    zoek: for (let i = 0; i <= eind; i += 2) {
      for (let j = 0; j < tekst.length; j++) if (bytes[i + 2 * j] !== tekst.charCodeAt(j) || bytes[i + 2 * j + 1]) continue zoek;
      return true;
    }
    return false;
  }
  const alsFout = (e, bestand) => {
    if (!(e instanceof LeesFout)) { if (g.console) g.console.warn('Lezer:', e && e.name); return { bestand, tekst: TEKST.anders }; }
    return { bestand, tekst: e.code === 'geenExcel' && /\.xls[xm]$/i.test(bestand) ? TEKST.nepExcel : e.message };
  };

  // Geeft { gevonden: [{ week, tijd }], fouten }. Gooit alleen een LeesFout als het hele bestand niet te lezen is.
  async function leesAlles(buffer, bestand, nu, tijd, inZip) {
    const bytes = new Uint8Array(buffer);
    if (!bytes.length) stop('leeg');
    if (bytes.length > MAX_BESTAND) stop('groot');
    if (bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0) stop(bevat(bytes, 'EncryptedPackage') ? 'wachtwoord' : 'xls');
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4B) stop(/\.(xlsx|xlsm|zip)$/i.test(bestand) && !/^\s*[<\w]/.test(new TextDecoder().decode(bytes.subarray(0, 20))) ? 'kapot' : 'geenExcel');
    const zip = openZip(bytes);
    if (zip.zoek('xl/workbook.bin')) stop('xlsb');
    if (zip.zoek('[Content_Types].xml') || zip.zoek('xl/workbook.xml')) {
      if (!Array.from(zip.items.keys()).some((n) => n.startsWith('xl/') || /workbook[^/]*\.xml$/.test(n))) stop('geenExcel');
      return { gevonden: [{ week: await leesWerkmap(zip, bestand, nu), tijd: tijd || 0 }], fouten: [] };
    }
    if (inZip) stop('geenExcel');
    const uit = { gevonden: [], fouten: [] };
    const lijst = Array.from(zip.items.values()).filter((x) => {
      const n = x.naam.split('/').pop();
      return /\.(xlsx|xlsm|xls)$/i.test(n) && !/^(~\$|\.)/.test(n) && !/(^|\/)__MACOSX\//i.test(x.naam);
    });
    if (!lijst.length) stop('zipLeeg');
    if (lijst.length > MAX_ROOSTERS) stop('groot');
    for (const x of lijst) {
      const naam = x.naam.split('/').pop();
      try {
        const b = await zip.lees(x), deel = await leesAlles(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), naam, nu, x.tijd, true);
        uit.gevonden.push(...deel.gevonden);
      } catch (e) { uit.fouten.push(alsFout(e, naam)); }
    }
    return uit;
  }

  // Dezelfde week twee keer gekozen: het nieuwste bestand telt (bij gelijke tijd het laatste).
  function ordenen(gevonden) {
    const per = new Map();
    for (const x of gevonden) {
      const oud = per.get(x.week.id);
      if (!oud) { per.set(x.week.id, x); continue; }
      const nieuw = x.tijd >= oud.tijd ? x : oud, weg = nieuw === x ? oud : x;
      nieuw.week.meldingen.push({ datum: null, tekst: 'Je koos week ' + nieuw.week.week + ' meer dan een keer. Ik gebruik "' + kort(nieuw.week.bestand) + '" en niet "' + kort(weg.week.bestand) + '".' });
      per.set(x.week.id, nieuw);
    }
    return Array.from(per.values(), (x) => x.week).sort((a, b) => a.id < b.id ? -1 : 1);
  }

  async function leesBuffer(buffer, bestandsnaam, nu) {
    const { gevonden, fouten } = await leesAlles(buffer, String(bestandsnaam || ''), nu ? new Date(nu) : new Date(), 0, false);
    if (!gevonden.length && fouten.length) throw new Error(fouten[0].tekst);
    const weken = ordenen(gevonden);
    Object.defineProperty(weken, 'fouten', { value: fouten }); // fouten van losse bestanden in een zip
    return weken;
  }

  async function leesBestanden(bestanden) {
    const gevonden = [], fouten = [], nu = new Date();
    for (const f of Array.from(bestanden || [])) {
      try {
        if (f.size > MAX_BESTAND) stop('groot');
        let buffer;
        try { buffer = await f.arrayBuffer(); } catch (_) { stop('lezen'); }
        const deel = await leesAlles(buffer, f.name, nu, f.lastModified, false);
        gevonden.push(...deel.gevonden); fouten.push(...deel.fouten);
      } catch (e) { fouten.push(alsFout(e, f.name)); }
    }
    // twijfel: bestanden waarvan de naam een andere week noemt dan het blad
    return { weken: ordenen(gevonden.filter((x) => !x.week.ander)), twijfel: gevonden.filter((x) => x.week.ander).map((x) => x.week), fouten };
  }

  g.Lezer = { leesBestanden, leesBuffer, verplaats, zelfdeNaam, naamSleutel };
})(window);
