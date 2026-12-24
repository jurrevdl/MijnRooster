// MijnRooster: schermen, bewaren en beweging. Het lezen van Excel zit in lezer.js, het rekenen in slim.js, het ruilen in ruilen.js.
// Alle tekst uit bestanden gaat via textContent de pagina in, nooit als HTML.
(function () {
'use strict';

/* ---------- Kleine hulpjes ---------- */
const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const DAG = ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'], KORT = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
const MND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const AFD = ['MT', 'Balie', 'Kassa', 'HBT', 'Algemeen', 'Montage', 'Overig'];
const rust = matchMedia('(prefers-reduced-motion: reduce)'), breed = matchMedia('(min-width:1040px)');
// Heel smal (sterk ingezoomd) en heel laag (telefoon op zijn kant); dezelfde grenzen staan in stijl.css.
const smal = matchMedia('(max-width:299px)'), krap = matchMedia('(max-width:389px)'), laag = matchMedia('(max-height:480px) and (max-width:1039px)');

// Maakt een element: h('p.klas', {eigenschappen}, kinderen...)
function h(soort, eig, ...kids) {
  const [tag, ...klas] = soort.split('.'), e = document.createElement(tag);
  if (klas.length) e.className = klas.join(' ');
  if (tag === 'button') e.type = 'button';
  for (const k in eig || {}) {
    const v = eig[k];
    if (v === false || v == null) continue;
    if (k === 'klas') e.classList.add(...v.split(' ').filter(Boolean));
    else if (k === 'stijl') for (const s in v) e.style.setProperty(s, v[s]);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false && x !== ''));
  return e;
}
function icoon(naam, klas) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  s.setAttribute('aria-hidden', 'true'); if (klas) s.setAttribute('class', klas);
  u.setAttribute('href', '#i-' + naam); s.append(u); return s;
}
const p2 = (n) => String(n).padStart(2, '0');
const tijd = (m) => p2(Math.floor(m / 60)) + ':' + p2(m % 60);
const van = (d) => h('span.van', null, tijd(d.begin), h('b', null, '–'), tijd(d.eind));
const uren = (m) => String(Math.round(m / 60 * 100) / 100).replace('.', ',');
const nr = (s) => +s.slice(8), mnd = (s) => MND[+s.slice(5, 7) - 1], mndKort = (s) => mnd(s) === 'maart' ? 'mrt' : mnd(s).slice(0, 3);
const dagVan = (s) => (new Date(s + 'T12:00:00').getDay() + 6) % 7;
const vandaag = () => { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const nuKlok = () => { const d = new Date(); return { datum: vandaag(), minuut: d.getHours() * 60 + d.getMinutes() }; };
const lijstje = (l) => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' en ' + l[l.length - 1];
function bereik(w, metJaar) {
  const a = w.dagen[0].datum, b = w.dagen[6].datum, zelfde = mnd(a) === mnd(b);
  return nr(a) + (zelfde ? '' : ' ' + mnd(a)) + ' t/m ' + nr(b) + ' ' + mnd(b) + (metJaar ? ' ' + b.slice(0, 4) : '');
}
const kortBereik = (w, metJaar) => { const a = w.dagen[0].datum, b = w.dagen[6].datum; return nr(a) + (mnd(a) === mnd(b) ? '' : ' ' + mndKort(a)) + ' t/m ' + nr(b) + ' ' + mndKort(b) + (metJaar ? ' ' + w.dagen[6].datum.slice(0, 4) : ''); };
const kopDatum = (w) => breed.matches || krap.matches || st.zicht === 'team' ? kortBereik(w) : bereik(w);
// "28 december", of kort: "ma 28 dec"
const datumTekst = (s, kort) => kort ? `${KORT[dagVan(s)]} ${nr(s)} ${mndKort(s)}` : `${nr(s)} ${mnd(s)}`;
// "Maandag 28 december", van een dag uit het rooster of van een datum
const dagTitel = (dag) => { const s = typeof dag === 'string' ? dag : dag.datum; return `${DAG[dagVan(s)]} ${datumTekst(s)}`; };
const merk = (a) => h('i.mk', { 'data-afd': a, 'aria-hidden': 'true' });
const afdLabel = (a) => h('span.af', null, merk(a), a);
const sr = (t) => h('span.sr', null, t);

/* ---------- Bewaren ---------- */
const SLEUTEL = 'mijnrooster.v1';
// weken = precies wat er in Excel staat. wissels = ruilen die de chef goedkeurde. eerder = hoe een week was voordat hij vernieuwd werd.
const st = { weken: [], ik: null, pauze: true, voorbeeld: false, wissels: [], eerder: {},   // wordt bewaard
  week: null, zicht: 'mijn', modus: 'dag', dag: null, open: null, scherm: '' }; // alleen nu

const tekst = (x, max) => typeof x === 'string' ? x.slice(0, max || 300) : '';
const minuut = (x) => Number.isInteger(x) && x >= 0 && x <= 1440 ? x : null;
// Controleert een bewaarde week; geeft null als er iets niet klopt.
function keurWeek(w) {
  if (!w || !/^\d{4}-W\d{2}$/.test(w.id) || !Array.isArray(w.dagen) || w.dagen.length !== 7) return null;
  const dagen = w.dagen.map((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d.datum) && Array.isArray(d.diensten) && {
    datum: d.datum, opmerking: tekst(d.opmerking, 2000), telling: null,
    diensten: d.diensten.filter((x) => x && typeof x.naam === 'string' && x.naam).map((x) => {
      const begin = minuut(x.begin), eind = minuut(x.eind);
      return { afdeling: AFD.includes(x.afdeling) ? x.afdeling : 'Overig', naam: tekst(x.naam, 80), begin, eind,
        status: x.status === 'werk' && begin !== null && eind > begin ? 'werk' : x.status === 'vrij' ? 'vrij' : 'onbekend',
        markering: tekst(x.markering, 10) || null, afwijkend: x.afwijkend === true, notitie: tekst(x.notitie) };
    })
  });
  if (!dagen.every(Boolean)) return null;
  return { id: w.id, jaar: +w.id.slice(0, 4), week: +w.id.slice(6), bestand: tekst(w.bestand), ingelezen: tekst(w.ingelezen, 40), bron: tekst(w.bron, 40), ontvangen: tekst(w.ontvangen, 40), dagen,
    meldingen: (Array.isArray(w.meldingen) ? w.meldingen : []).filter((m) => m && typeof m.tekst === 'string').map((m) => ({ datum: tekst(m.datum, 10) || null, tekst: tekst(m.tekst, 500) })) };
}
// Goedgekeurde ruilen, zoals het hulpje ze geeft. Wat niet klopt, telt niet mee.
const keurWissels = (l) => (Array.isArray(l) ? l : []).slice(0, 500).filter((w) => w && typeof w.id === 'string' && Array.isArray(w.stappen)).map((w) => ({ id: tekst(w.id, 60),
  stappen: w.stappen.filter((s) => s && typeof s.van === 'string' && s.van && typeof s.naar === 'string' && s.naar && /^\d{4}-\d{2}-\d{2}$/.test(s.datum) && minuut(s.begin) !== null && minuut(s.eind) > s.begin)
    .map((s) => ({ van: tekst(s.van, 80), naar: tekst(s.naar, 80), datum: s.datum, begin: s.begin, eind: s.eind })), n: w.stappen.length })).filter((w) => w.n && w.stappen.length === w.n).map(({ id, stappen }) => ({ id, stappen }));
const opId = (a, b) => a.id < b.id ? -1 : 1;
function laad() {
  let ruw = null, klacht = '';
  try { ruw = localStorage.getItem(SLEUTEL); } catch (_) { return ''; }
  Object.assign(st, { weken: [], ik: null, pauze: true, voorbeeld: false, wissels: [], eerder: {} });
  if (ruw) {
    try {
      const d = JSON.parse(ruw), keur = (w) => { try { return keurWeek(w); } catch (_) { return null; } };
      if (!d || typeof d !== 'object') throw 0;
      const lijst = Array.isArray(d.weken) ? d.weken : [], goed = lijst.map(keur).filter(Boolean);
      if (goed.length < lijst.length || !Array.isArray(d.weken)) {
        const nrs = lijst.map((w) => /^\d{4}-W(\d{2})$/.exec(w && w.id)).filter((m) => m && !goed.some((g) => g.id === m[0])).map((m) => +m[1]);
        klacht = nrs.length && nrs.length === lijst.length - goed.length ? `Week ${lijstje(nrs)} was beschadigd. Voeg ${nrs.length > 1 ? 'die roosters' : 'dat rooster'} opnieuw toe.`
          : 'Een deel van je bewaarde roosters was beschadigd. Kijk welke week mist en voeg die opnieuw toe.';
      }
      st.voorbeeld = d.voorbeeld === true;
      st.weken = st.voorbeeld ? maakVoorbeeld().map(keurWeek) : goed.sort(opId);
      st.ik = tekst(d.ik, 80) || null; st.pauze = d.pauze !== false;
      if (!st.voorbeeld) {
        st.wissels = keurWissels(d.wissels);
        for (const id in d.eerder || {}) { const w = keur(d.eerder[id]); if (w && w.id === id && st.weken.some((x) => x.id === id)) st.eerder[id] = w; }
      }
    } catch (_) { klacht = 'Je bewaarde roosters waren beschadigd. Kies je bestanden opnieuw.'; }
  }
  namenBij(); laadMail();
  if (klacht && mail) { // wat stuk was, komt gewoon opnieuw uit de mail
    mail.versie = null; for (const k in mail.gezien) if (!st.weken.some((w) => w.id === mail.gezien[k].replace('?', ''))) delete mail.gezien[k];
    bewaarMail(); klacht = '';
  }
  return klacht;
}
// Geeft false als het apparaat het niet kan bewaren.
function bewaar() {
  if (st.scherm === 'chef') return true; // op de telefoon van de chef blijft alles zoals het was
  const { ik, pauze, voorbeeld } = st;
  try {
    localStorage.setItem(SLEUTEL, JSON.stringify(Object.assign({ versie: 1, ik, pauze, voorbeeld }, voorbeeld ? { weken: [] } : { weken: st.weken, wissels: st.wissels, eerder: st.eerder })));
    return true;
  } catch (_) { return false; }
}
const NIET_BEWAARD = 'Dit kan ik niet bewaren: de opslag is vol of staat uit. Als je de app sluit, is deze wijziging weg.';

/* ---------- Doorgeven aan ruilen.js ---------- */
const luisteraars = {}, laatst = {}, EENMALIG = ['ruil', 'wis', 'klok', 'dag', 'weer', 'inlog', 'uitlog'];
// Wie later luistert, krijgt de laatste stand alsnog. Een klik of het wissen niet.
function op(wat, f) { (luisteraars[wat] = luisteraars[wat] || []).push(f); if (wat in laatst) roep(f, laatst[wat]); }
function meld(wat, x) { if (!EENMALIG.includes(wat)) laatst[wat] = x; (luisteraars[wat] || []).forEach((f) => roep(f, x)); return !!luisteraars[wat]; }
function roep(f, x) { try { f(x); } catch (e) { console.error(e); } } // een fout bij het ruilen mag het rooster nooit stukmaken

// Wie ben je en mag je ruilen? Alleen doorgeven als het echt anders is.
function doorgeven() { const k = magRuilen(); if (laatst.kan !== k) meld('kan', k); if (laatst.ik !== st.ik) meld('ik', st.ik); }

/* ---------- Namen en diensten ---------- */
const sleutels = new Map();
const sleutel = (n) => { let s = sleutels.get(n); if (s === undefined) sleutels.set(n, s = Lezer.naamSleutel(n)); return s; };
// W = het rooster zoals het echt is: Excel met de goedgekeurde ruilen erin. Zelfde volgorde als st.weken. Alles op het scherm komt hieruit.
let W = [], losse = [], proefWissels = [], mensen = new Map(), A = 480, B = 1200;
const wissels = () => st.voorbeeld ? proefWissels : st.wissels;
function namenBij() {
  const r = wissels().length ? Slim.wissel(st.weken, wissels(), sleutel) : { weken: st.weken, los: [] }; W = r.weken; losse = r.los;
  mensen = new Map(); A = 480; B = 1200;
  W.forEach((w) => w.dagen.forEach((dag) => dag.diensten.forEach((d) => {
    const k = sleutel(d.naam); let p = mensen.get(k);
    if (!p) mensen.set(k, p = { spelling: new Map() });
    p.spelling.set(d.naam, (p.spelling.get(d.naam) || 0) + 1);
    if (d.status === 'werk') { A = Math.min(A, Math.floor(d.begin / 60) * 60); B = Math.max(B, Math.ceil(d.eind / 60) * 60); }
  })));
  mensen.forEach((p) => { p.naam = [...p.spelling].reduce((a, b) => b[1] > a[1] ? b : a)[0]; });
  const v = vandaag(); // een oude versie van een week is alleen nog nodig zolang er iets voor jou veranderd is
  for (const id in st.eerder) { const w = st.weken.find((x) => x.id === id); if (!w || w.dagen[6].datum < v || (st.ik && !veranderd(id).length)) delete st.eerder[id]; }
  meld('weken');
}
const toonNaam = (n) => (mensen.get(sleutel(n)) || { naam: n }).naam;
const ikNaam = () => toonNaam(st.ik || '');
const isIk = (n) => !!st.ik && sleutel(n) === sleutel(st.ik);
const mijn = (dag) => dag.diensten.filter((d) => isIk(d.naam)).sort((a, b) => (a.begin === null ? 9999 : a.begin) - (b.begin === null ? 9999 : b.begin));
const werkt = (l) => l.filter((d) => d.status === 'werk');
const aantal = (l) => new Set(l.map((d) => sleutel(d.naam))).size;
// Diensten die elkaar overlappen (dubbel ingevuld) tellen maar een keer mee. Sluiten ze op elkaar aan, dan is het een lange dienst.
function blokken(ds) {
  const uit = [];
  werkt(ds).map((d) => [d.begin, d.eind]).sort((a, b) => a[0] - b[0]).forEach(([a, b]) => {
    const v = uit[uit.length - 1];
    if (v && a <= v[1]) v[1] = Math.max(v[1], b); else uit.push([a, b]);
  });
  return uit;
}
const metPauze = (m) => st.pauze && m > 330;
const minuten = (ds) => blokken(ds).reduce((s, [a, b]) => s + (b - a) - (metPauze(b - a) ? 30 : 0), 0);
const weekMinuten = (w) => w.dagen.reduce((s, d) => s + minuten(mijn(d)), 0);
function zonderTijd(d) {
  if (d.begin !== null) return 'Vanaf ' + tijd(d.begin);
  if (d.eind !== null) return 'Tot ' + tijd(d.eind);
  return /^In Excel staat/.test(d.notitie) ? 'Tijd onbekend' : 'Niet ingepland';
}
// Staat wel op het rooster, maar de tijd in Excel is niet compleet of klopt niet.
const vaag = (d) => d.status === 'onbekend' && zonderTijd(d) !== 'Niet ingepland';
const VRIJ = (d) => d.status === 'vrij', VAAG = 'Tijd niet duidelijk', NIET = 'Niet ingepland', niet = (d) => d.status === 'onbekend' && !vaag(d);
const ookVrij = (ds) => werkt(ds).length > 0 && ds.some(VRIJ);
// Wie van een dag bij s hoort. Kreeg een vrij iemand die dag een dienst door een ruil, dan staat hij niet ook nog bij Vrij.
const pak = (dag, s) => dag.diensten.filter((d) => s(d) && !(s === VRIJ && dag.diensten.some((x) => x.geruild && sleutel(x.naam) === sleutel(d.naam))));
const noten = (ds) => [...new Set(ds.map((d) => d.notitie).filter(Boolean))].concat(ookVrij(ds) ? 'Staat in Excel ook als vrij' : []);
// Klein stipje in een vak: er staat een notitie bij, te lezen in de dag zelf.
const stipje = (n) => n.length > 0 && [h('i.hk', { 'aria-hidden': 'true' }), sr('. ' + n.join('. '))];

// Wat er voor jou anders is sinds je het voor het laatst gezien hebt. Goedgekeurde ruilen tellen aan beide kanten mee, dus die zijn geen verandering.
function veranderd(alleen) {
  if (!st.ik || st.voorbeeld || !Object.keys(st.eerder).length) return [];
  const toen = Slim.wissel(st.weken.map((w) => st.eerder[w.id] || w), wissels(), sleutel).weken, v = vandaag();
  return st.weken.flatMap((w, i) => st.eerder[w.id] && (!alleen || alleen === w.id) ? Slim.verschil(toen[i], W[i], st.ik, sleutel).filter((x) => x.datum >= v) : []);
}
const houdEerder = (oud) => { if (oud && st.ik && !st.eerder[oud.id]) st.eerder[oud.id] = oud; };

/* ---------- Weken ---------- */
const plek = () => Math.max(0, st.weken.findIndex((w) => w.id === st.week));
const nuWeek = () => W.find((w) => w.dagen.some((d) => d.datum === vandaag()));
// Deze week, anders de eerstvolgende, anders de laatste.
const beginWeek = () => { const v = vandaag(); return nuWeek() || W.find((w) => w.dagen[0].datum > v) || W[W.length - 1]; };
const dagNu = (w) => w.dagen.findIndex((d) => d.datum === vandaag());
function eersteDag(w) { const n = dagNu(w); if (n >= 0) return n; const k = w.dagen.findIndex((d) => werkt(mijn(d)).length); return Math.max(0, k); }
// Zonder deze seintjes zie je oude tijden zo voor die van nu aan.
const tip = (w) => {
  if (nuWeek()) return null;
  const goed = mail && !mail.stuk, kapot = goed && mail.fouten.length > 0;
  return h('div.tip.kaart', null, h('p', null, `Week ${w.week} ${w.dagen[6].datum < vandaag() ? 'is al voorbij' : 'moet nog komen'}. Het rooster van deze week staat er nog niet in.${kapot ? ' Er is wel een bestand gemaild dat ik niet kan lezen.' : goed ? ' Zodra het gemaild is, zie je het hier.' : ''}`),
    kapot ? h('button.tekstknop', { 'data-doe': 'meldingen' }, 'Bekijk het') : mail ? goed && h('button.tekstknop', { 'data-doe': 'nukijk' }, 'Nu kijken') : metMail ? h('button.tekstknop', { 'data-doe': 'code' }, 'Vul de app-code in') : h('button.tekstknop', { 'data-doe': 'kies' }, 'Rooster toevoegen'));
};
// Verandert er iets aan het ophalen, dan verandert alleen dit seintje mee. De rest blijft op zijn plek.
function tipBij() {
  const t = blad && st.scherm === 'rooster' && W.length && $('.tip', blad), n = t && tip(W[plek()]); if (!n || n.textContent === t.textContent) return;
  const f = t.contains(document.activeElement), hoog = t.offsetHeight; t.replaceWith(n);
  if (scrollY > 0) scrollBy(0, n.offsetHeight - hoog);
  if (f) ($('button', n) || $('#wk')).focus({ preventScroll: true });
}

/* ---------- Tijdbalkjes ---------- */
const pos = (m) => Math.max(0, Math.min(100, (m - A) / (B - A) * 100));
function baan(ds, metNu) {
  const n = nuKlok().minuut;
  return h('span.baan', { 'aria-hidden': 'true' }, werkt(ds).map((d) => h('i', { stijl: { left: pos(d.begin).toFixed(2) + '%', width: (pos(d.eind) - pos(d.begin)).toFixed(2) + '%' } })),
    metNu && n > A && n < B && h('i.nu', { stijl: { left: pos(n) + '%' } }));
}

/* ---------- Rooster ---------- */
const duur = (m) => m < 60 ? `${m} ${m === 1 ? 'minuut' : 'minuten'}` : `${uren(Math.round(m / 30) * 30)} uur`;
const geruild = (ds) => ds.some((d) => d.geruild) && h('span.pil', null, icoon('ruil'), 'geruild');
// Het ene grote blok bovenaan: waar je nu mee bezig bent, of je eerstvolgende dienst.
function volgendeKaart() {
  const nu = nuKlok(), v = Slim.volgende(W, st.ik, nu, sleutel); if (!v) return null;
  const d = v.dienst, bij = Slim.samen(v.dag, st.ik, sleutel).filter((x) => x.begin < d.eind && x.eind > d.begin).map((x) => toonNaam(x.naam)), n = bij.length > 4 ? 3 : bij.length;
  const over = v.begonnen ? 'nog ' + duur(v.minutenTot) : v.dagenTot === 0 ? 'over ' + duur(v.minutenTot) : v.dagenTot === 1 ? 'morgen' : `over ${v.dagenTot} dagen`;
  return h('button.held', { 'data-naar': v.dag.datum, klas: v.begonnen ? 'bezig-nu' : '' },
    h('span.h1', null, v.begonnen ? 'Je werkt nu' : 'Volgende dienst', h('span.over', null, over)),
    h('span.h2', null, v.dagenTot === 0 ? 'Vandaag, ' + datumTekst(v.dag.datum) : dagTitel(v.dag)),
    h('span.h3', null, tijd(d.begin), sr(' tot '), h('span.lijn', { 'aria-hidden': 'true' }, v.begonnen && h('i', { stijl: { width: Math.round((nu.minuut - d.begin) / (d.eind - d.begin) * 100) + '%' } }), !v.begonnen && h('small', null, uren(minuten(d.diensten)) + ' uur')), tijd(d.eind), sr(`, ${uren(minuten(d.diensten))} uur. `)),
    h('span.h4', null, [...new Set(d.diensten.map((x) => x.afdeling))].map(afdLabel), geruild(d.diensten),
      bij.length > 0 && h('span.met', null, `Met ${lijstje(bij.slice(0, n).concat(bij.length > n ? `${bij.length - n} anderen` : []))}`)),
    v.vaag.length > 0 && h('span.h5', null, `Op ${lijstje(v.vaag.map((x) => datumTekst(x)))} sta je er ook op, maar je tijd is niet duidelijk.`));
}
// "Dinsdag 29 december: 12:00 tot 20:00, was 13:00 tot 20:00"
function andersKaart(w) {
  const alles = veranderd(), l = w === beginWeek() ? alles : alles.filter((x) => w.dagen.some((d) => d.datum === x.datum)); if (!l.length) return null;
  const t = (b) => b.vaag ? 'tijd niet duidelijk' : van(b), was = (b) => [' was ', h('del', null, t(b))];
  const WAT = {
    tijd: (x) => [t(x.nieuw), was(x.oud)], afdeling: (x) => [x.nieuw.afdeling, [' was ', h('del', null, x.oud.afdeling)]],
    nieuw: (x) => [t(x.nieuw), x.wasVrij ? 'Je stond eerst vrij' : 'Nieuwe dienst'], weg: (x) => ['Geen dienst meer', was(x.oud)],
    vrij: (x) => ['Vrij', x.oud ? was(x.oud) : 'Stond er eerst niet'], nietvrij: () => ['Niet meer vrij', 'Je hebt ook geen dienst']
  };
  return h('section.anders.kaart', { 'data-k': 'anders' }, h('div', null, h('h2', null, 'Veranderd voor jou'), h('button.knop.licht', { 'data-doe': 'gezien' }, 'Gezien')),
    h('ul', null, l.map((x) => { const [a, b] = WAT[x.soort](x); return h('li', null, h('button', { 'data-naar': x.datum }, h('span', null, dagTitel(x.datum)), h('b', null, a), h('small', null, b))); })));
}
function rij(dag, i) {
  const ds = mijn(dag), werk = werkt(ds), los = ds.find(vaag), open = st.open === i, nu = dag.datum === vandaag();
  const soort = werk.length || los ? 'werk' : ds.some(VRIJ) ? 'vrij' : 'niet', meer = new Set(werk.map((d) => d.afdeling)).size > 1, uur = werk.length > 0 && h('span.uur', null, uren(minuten(ds)) + ' uur');
  const onder = (...x) => { const l = x.flat().filter(Boolean); return l.length > 0 && h('span.onder', null, l); };
  const wat = meer ? werk.map((d) => [h('span.tijden', null, van(d)), onder(afdLabel(d.afdeling), geruild([d]))])
    : werk.length ? [werk.map((d) => h('span.tijden', null, van(d))), onder(afdLabel(werk[0].afdeling), geruild(ds))]
    : [h('span.tijden', null, los ? los.begin === null && los.eind === null ? VAAG : zonderTijd(los) : soort === 'vrij' ? 'Vrij' : nu ? 'Vandaag niet ingepland' : NIET), los && onder(afdLabel(los.afdeling))];
  return h('div.dagblok', { klas: soort + (nu ? ' nu' : '') + (dag.datum < vandaag() ? ' voorbij' : '') + (open ? ' open' : ''), 'data-k': 'd' + i },
    h('h2', null, h('button.rij', { 'data-i': i, 'aria-expanded': String(open), 'aria-controls': breed.matches ? 'paneel' : null },
      h('span.dt', null, h('span', { 'aria-hidden': 'true' }, KORT[i]), sr((nu ? 'Vandaag, ' : '') + DAG[i]), h('b', null, nr(dag.datum))),
      h('span', null, wat, dag.opmerking && h('span.nota', null, dag.opmerking), noten(ds).map((x) => h('span.onder', null, x))),
      h('span.rand', null, uur, icoon('neer', 'pijltje')))),
    !breed.matches && open && uitklap(dag));
}
// Hoe je uren zijn opgebouwd. Staat onder de tijd, dus alleen als er iets uit te leggen valt.
function uitleg(dag) {
  const ds = mijn(dag), bl = blokken(ds), bruto = bl.reduce((s, [a, b]) => s + b - a, 0), p = bl.filter(([a, b]) => metPauze(b - a)).length;
  const l = [p > 0 && `${uren(bruto)} uur min ${p === 1 ? 'een half uur' : p === 2 ? 'twee keer een half uur' : uren(p * 30) + ' uur'} pauze`, bl.length > 0 && ds.some((d) => d.afwijkend) && 'Je tijd is geel gemaakt in Excel',
    !bl.length && ds.some(vaag) && 'Je staat op het rooster, maar je tijden zijn niet compleet'].filter(Boolean);
  return l.length > 0 && h('div.uitleg.stil', null, l.map((x) => h('p', null, x)));
}
// "Jij werkt van 13:00 tot 20:00, 6,5 uur." (laptop, naast de week)
function zin(dag) {
  const ds = mijn(dag), bl = blokken(ds);
  return h('p.zin', null, bl.length ? `Jij werkt ${lijstje(bl.map(([a, b]) => `van ${tijd(a)} tot ${tijd(b)}`))}, ${uren(minuten(ds))} uur.` : ds.some(vaag) ? 'Jij staat op het rooster.' : ds.some(VRIJ) ? 'Jij bent vrij.' : 'Jij bent niet ingepland.');
}
const magRuilen = () => st.voorbeeld ? 'voorbeeld' : !metMail ? 'bestanden' : !mail || mail.stuk ? 'code' : mail.kan ? 'aan' : 'uit';
// Alleen diensten die nog moeten beginnen kun je ruilen.
function ruilKnoppen(dag) {
  if (!['voorbeeld', 'aan'].includes(magRuilen())) return null;
  const nu = nuKlok(), ds = mijn(dag), l = blokken(ds).filter(([a]) => dag.datum > nu.datum || (dag.datum === nu.datum && a > nu.minuut));
  const uit = h('div.ruilvak', null, l.map(([a, b]) => h('button.knop.licht', { 'data-ruil': `${dag.datum}|${a}|${b}|${werkt(ds).find((d) => d.begin >= a && d.eind <= b).afdeling}` }, icoon('ruil'), l.length > 1 ? `Ruil ${tijd(a)} – ${tijd(b)}` : 'Ruil deze dienst')));
  if (l.length) meld('dag', { el: uit, datum: dag.datum, diensten: l.map(([begin, eind]) => ({ datum: dag.datum, begin, eind })) });
  return l.length > 0 && uit;
}
function telling(dag) {
  const w = aantal(werkt(dag.diensten)), v = aantal(pak(dag, VRIJ));
  return h('p.telling', null, `${w || 'Niemand'} aan het werk${v ? `, ${v} vrij` : ''}`);
}

/* ---------- Wie er werkt ---------- */
// Een regel: naam, daarnaast een tijdbalkje of de afdeling, en de tijd.
function persoon(d, midden) {
  const ik = isIk(d.naam), noot = d.notitie || (vaag(d) && zonderTijd(d));
  return h('li', { klas: ik ? 'om' : '', 'data-k': sleutel(d.naam) }, h('span.n', null, toonNaam(d.naam), ik && h('span.jij', null, 'jij'), d.geruild && h('small', null, 'geruild'), noot && h('small', null, noot)),
    midden === 'afd' ? afdLabel(d.afdeling) : baan([d], midden === 'nu'), d.status === 'werk' || (d.begin !== null && d.eind !== null) ? van(d) : h('span'));
}
const groep = (kop, l, midden, klas) => h('section.groep', { klas }, h('h3', null, kop), h('ul.lijst', null, l.map((d) => persoon(d, midden))));
// Vrije mensen, en wie er niet ingepland is: alleen namen, dus kleine blokjes.
const chips = (l) => { const had = new Set(); return h('ul.chips', null, l.filter((d) => !had.has(sleutel(d.naam)) && had.add(sleutel(d.naam))).map((d) => h('li', { klas: isIk(d.naam) ? 'om' : '', 'data-k': sleutel(d.naam) }, toonNaam(d.naam), d.notitie && h('small', null, d.notitie)))); };
const vrijVak = (dag, klas) => { const l = pak(dag, VRIJ); return l.length > 0 && h('section.groep.geel', { klas }, h('h3', null, 'Vrij'), chips(l)); };
const nietVak = (dag, klas) => { const l = dag.diensten.filter(niet); return l.length > 0 && h('details.meer', { klas }, h('summary', null, `Niet ingepland: ${aantal(l)}`, icoon('neer', 'pijltje')), chips(l)); };
const vaagVak = (dag, klas) => { const l = dag.diensten.filter(vaag); return l.length > 0 && groep(VAAG, l, 'afd', klas); };
// In een opengeklapte dag: eerst wie er tegelijk met jou werkt, dan de rest. Werk je niet, dan gewoon per afdeling.
function ploeg(dag) {
  const bij = Slim.samen(dag, st.ik, sleutel), namen = new Set(bij.map((x) => sleutel(x.naam))), rest = werkt(dag.diensten).filter((d) => !isIk(d.naam) && !namen.has(sleutel(d.naam))).sort((a, b) => a.begin - b.begin);
  const ik = werkt(mijn(dag)).length > 0, regel = (x) => Object.assign({ status: 'werk', notitie: '' }, dag.diensten.find((d) => d.naam === x.naam && d.begin >= x.begin && d.eind <= x.eind), x);
  return [ik ? [bij.length > 0 && groep('Tegelijk met jou', bij.map(regel), 'afd'), rest.length > 0 && groep(bij.length ? 'Op een ander moment' : 'Ook deze dag', rest, 'afd')]
    : AFD.map((a) => { const l = werkt(dag.diensten).filter((d) => d.afdeling === a); return l.length > 0 && groep([merk(a), a], l, 'baan'); }),
  vaagVak(dag), vrijVak(dag), nietVak(dag), !dag.diensten.length && h('p.stil.uitleg', null, 'Er staat niemand op het rooster.')].flat();
}
const uitklap = (dag) => h('div.uitklap', null, uitleg(dag), ruilKnoppen(dag), ploeg(dag));
const paneel = (dag) => [h('h2', null, dagTitel(dag)), telling(dag), dag.opmerking && h('p.nota', null, dag.opmerking), zin(dag), uitleg(dag), ruilKnoppen(dag), ploeg(dag)].flat(2).filter(Boolean);
function mijnBlad(w) {
  const n = w.dagen.reduce((s, d) => s + werkt(mijn(d)).length, 0), mee = w.dagen.some((d) => mijn(d).length), m = w.meldingen.length, held = w === beginWeek() && volgendeKaart();
  if (breed.matches && st.open === null) st.open = eersteDag(w);
  const week = [andersKaart(w), !mee && h('p.nota.geenik', null, `Je naam (${ikNaam()}) staat niet in dit rooster.`), h('div.dagen', null, w.dagen.map(rij)),
    (n > 0 || m > 0) && h('div.voet', null, n > 0 && h('span', null, `${n} ${n === 1 ? 'dienst' : 'diensten'}, ${st.pauze ? 'pauze is eraf' : 'pauze is niet eraf'}`),
      m > 0 && h('button.tekstknop', { 'data-doe': 'meldingen' }, m === 1 ? '1 ding om te checken' : m + ' dingen om te checken'))];
  return breed.matches ? h('div.duo', null, h('div', null, week), h('div.rechts', null, held || h('span'), h('aside.paneel.kaart', { id: 'paneel', 'aria-label': 'Wie werkt er' }, paneel(w.dagen[st.open])))) : h('div', null, held, week);
}

/* ---------- Team ---------- */
// De rij met zeven dagen in de kop. Blijft staan terwijl je van dag wisselt; alleen het blokje schuift.
function strookBij(w, dag) {
  const s = $('#strook'), aan = st.zicht === 'team' && st.modus === 'dag'; s.hidden = !aan; if (!aan) return;
  if (!s.firstChild) s.append(h('i'), ...KORT.map((k, i) => h('button', { 'data-dag': i }, h('span', { 'aria-hidden': 'true' }, k), h('b', { 'aria-hidden': 'true' }), h('em'), h('span.sr'))));
  s.style.setProperty('--k', dag);
  $$('button', s).forEach((b, i) => {
    const d = w.dagen[i], ds = mijn(d), wat = werkt(ds).length ? 'werk' : ds.some(VRIJ) ? 'vrij' : ''; b.className = wat + (d.datum === vandaag() ? ' nu' : '');
    b.children[1].textContent = nr(d.datum); b.children[3].textContent = dagTitel(d) + (d.datum === vandaag() ? ', vandaag' : '') + (wat === 'werk' ? ', jij werkt' : wat ? ', jij bent vrij' : '');
    b.setAttribute('aria-pressed', String(i === dag));
  });
}
function teamDag(w, i) {
  const d = w.dagen[i], nu = d.datum === vandaag(), l = AFD.map((a) => { const m = werkt(d.diensten).filter((x) => x.afdeling === a); return m.length > 0 && [groep([merk(a), a], m, nu ? 'nu' : 'baan', 'kaart'), m.length + 1.2]; }).filter(Boolean);
  const v = d.diensten.filter(vaag).length; if (v) l.push([vaagVak(d, 'kaart'), v + 1.2]);
  let kaarten = l.map((x) => x[0]);
  if (breed.matches && l.length > 1) { // twee kolommen die ongeveer even lang zijn, in dezelfde volgorde
    const half = l.reduce((s, x) => s + x[1], 0) / 2; let som = 0; const k = Math.max(1, l.findIndex((x) => (som += x[1]) - x[1] / 2 > half));
    kaarten = [l.slice(0, k), l.slice(k)].map((x) => h('div.kolom', null, x.map((y) => y[0])));
  }
  return h('div.dagvak', null, h('div.daghoofd', null, h('h2', null, dagTitel(d)), telling(d)), d.opmerking && h('p.nota', null, d.opmerking), kaarten,
    vrijVak(d, 'kaart'), nietVak(d, 'los'), !d.diensten.length && h('p.leeg.ruim', null, 'Er staat niemand op het rooster.'));
}
// Per afdeling een lijst mensen met zeven dagen.
function perAfdeling(w) {
  const m = {};
  w.dagen.forEach((dag, i) => dag.diensten.forEach((d) => {
    const a = m[d.afdeling] = m[d.afdeling] || new Map(), k = sleutel(d.naam);
    if (!a.has(k)) a.set(k, { naam: d.naam, dagen: DAG.map(() => []) });
    a.get(k).dagen[i].push(d);
  }));
  return m;
}
function vak(ds, i, ik, nu) {
  const wk = werkt(ds), v = ds.some(VRIJ), half = ds.find(vaag), hk = stipje(noten(ds).concat(ds.some((d) => d.geruild) ? 'Geruild' : [])), klas = nu ? 'nu' : '';
  if (wk.length) return h('li', { klas }, sr(DAG[i] + ': '), h('span.blok', { klas: ik ? 'om' : '' }, wk.map((d) => [h('span', null, tijd(d.begin)), h('span', null, tijd(d.eind))]), hk));
  if (v) return h('li', { klas }, sr(DAG[i] + ': '), h('span.blok.vrij', null, 'vrij', hk));
  if (half) return h('li', { klas }, sr(DAG[i] + ': '), h('span.blok', null, half.begin === null && half.eind === null ? h('span', null, 'tijd?') : [half.begin, half.eind].map((t) => h('span', null, t === null ? '?' : tijd(t)))));
  return h('li', { klas }, sr(DAG[i] + ': niet ingepland'), hk);
}
// Notitie onder een naam. Bij een onduidelijke tijd staat vooraan wat er wel bekend is.
function kleinNoot(d) {
  const n = vaag(d) && (d.begin !== null || d.eind !== null) ? [zonderTijd(d)].concat(d.notitie.split(' · ').slice(1)).join(' · ') : d.notitie || (vaag(d) ? zonderTijd(d) : d.geruild ? 'geruild' : '');
  return n && h('small', null, n);
}
function teamWeek(w) {
  const nu = dagNu(w), m = perAfdeling(w), opm = w.dagen.filter((d) => d.opmerking);
  return h('div.weekvak', null,
    h('div.kolommen.kaart', null, h('span'), w.dagen.map((d, i) => h('button', { klas: i === nu ? 'om' : '', 'data-dag': i, 'aria-label': dagTitel(d) + ', bekijk deze dag' }, KORT[i], h('b', null, nr(d.datum))))),
    opm.length > 0 && h('p.nota', null, opm.map((d, k) => [k > 0 && '\n', h('strong', null, DAG[dagVan(d.datum)] + ': '), d.opmerking])),
    AFD.filter((a) => m[a] && [...m[a].values()].some((p) => p.dagen.some((ds) => ds.length))).map((a) => h('section.groep.kaart', null, h('h3', null, merk(a), a),
      [...m[a].values()].map((p) => { const ik = isIk(p.naam); return h('div.ps', { klas: ik ? 'ik' : '', 'data-k': a + sleutel(p.naam) }, h('p.n', null, h('span.nm', null, toonNaam(p.naam)), ik && h('span.jij', null, 'jij')), h('ul', null, p.dagen.map((ds, i) => vak(ds, i, ik, i === nu)))); }))),
    [[vaag, VAAG], [niet, NIET]].map(([s, t]) => { // wie vrij is, staat al geel in de tabel
      const v = w.dagen.map((d, i) => [i, pak(d, s)]).filter((x) => x[1].length);
      return v.length > 0 && h('section.groep.perdag.kaart', null, h('h3', null, t), h('ul', null, v.map(([i, l]) => h('li', null, h('span', null, DAG[i]), h('div.chips', null, l.map((x) => h('span', { klas: isIk(x.naam) ? 'om' : '' }, toonNaam(x.naam), kleinNoot(x))))))));
    }),
    !Object.keys(m).length && h('p.leeg.ruim', null, 'Er staan nog geen namen in dit rooster.'));
}
function teamTabel(w) {
  const o = (d) => d.datum === vandaag() ? 'nu' : '', heeft = AFD.filter((a) => w.dagen.some((d) => d.diensten.some((x) => x.afdeling === a && x.status === 'werk')));
  const lijf = h('tbody'), regel = (klas, kop, cel) => lijf.append(h('tr', { klas, 'data-k': klas + cel.k }, h('th', { scope: 'row' }, h('span', null, kop)), w.dagen.map((d, i) => h('td', { klas: o(d) }, cel(d, i)))));
  heeft.forEach((a) => regel('', [merk(a), a], Object.assign((d) => d.diensten.filter((x) => x.afdeling === a && x.status === 'werk').map((x) =>
    h('p', { klas: isIk(x.naam) ? 'om' : '' }, h('span.nm', null, toonNaam(x.naam)), van(x), kleinNoot(x))), { k: a })));
  const los = (kop, keus, klas) => w.dagen.some((d) => pak(d, keus).length) && regel('vr', kop, Object.assign((d) => pak(d, keus).map((x) =>
    h('p', { klas: klas + (isIk(x.naam) ? ' om' : '') }, h('span.nm', null, toonNaam(x.naam)), kleinNoot(x))), { k: kop }));
  los(VAAG, vaag, ''); los('Vrij', VRIJ, 'v'); los(NIET, niet, '');
  if (w.dagen.some((d) => d.opmerking)) regel('rem', 'Opmerking', Object.assign((d) => d.opmerking && h('p', null, d.opmerking), { k: 'rem' }));
  return h('div.breedvak.kaart', null, h('table.breed', null, h('caption.sr', null, 'Hele team per dag en afdeling'),
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, sr('Afdeling')), w.dagen.map((d, i) => h('th', { scope: 'col' },
      h('button', { klas: o(d) ? 'om' : '', 'data-dag': i, 'aria-label': dagTitel(d) + ', bekijk deze dag' }, h('b', null, nr(d.datum)), DAG[i]))))), lijf));
}

/* ---------- Tekenen ---------- */
const bladVoor = (w) => h('div.blad', null, tip(w), st.zicht === 'mijn' ? mijnBlad(w) : st.modus === 'dag' ? teamDag(w, st.dag) : breed.matches ? teamTabel(w) : teamWeek(w));
const vlak = $('#vlak');
let blad = null;
// De laptoptabel heeft een vorm voor iedereen: passen alle namen naast de tijd, of anders staat overal de tijd eronder.
function tabelVorm() {
  const t = blad && $('.breed', blad); if (!t) return;
  t.classList.remove('hoog', 'vhoog');
  t.classList.toggle('hoog', $$('tr:not(.vr) .nm', t).some((e) => e.scrollWidth > e.clientWidth));
}
// Bij opnieuw tekenen blijft de focus op dezelfde dag staan.
function houdFocus() {
  const f = document.activeElement; if (!f || !vlak.contains(f)) return () => {};
  const k = ['i', 'dag', 'naar', 'doe', 'ruil'].find((x) => f.dataset[x] !== undefined), s = k && `[data-${k}="${CSS.escape(f.dataset[k])}"]`;
  return () => ((s && $(s, blad)) || $('#wk')).focus({ preventScroll: true });
}
function kopBij() {
  const focus = document.activeElement, w = W[plek()], nu = nuWeek(), team = st.zicht === 'team', dagen = team && st.modus === 'dag', elders = nu && (nu !== w || (dagen && st.dag !== dagNu(w)));
  const wnr = $('#wnr').lastElementChild; if (wnr && wnr.textContent !== String(w.week)) cijfer(0);
  $('#data').textContent = kopDatum(w);
  $('#totaal').textContent = w.dagen.some((d) => mijn(d).some((x) => x.status === 'werk' || vaag(x))) ? uren(weekMinuten(w)) + ' uur' : 'Geen diensten';
  $('#totaal').hidden = team; $('#weekdag').hidden = !team;
  $$('#weekdag button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modus === st.modus)));
  // aria-disabled in plaats van disabled: zo blijft de focus op de pijl staan bij de laatste week.
  $('#vorige').setAttribute('aria-disabled', String(plek() === 0)); $('#volgende').setAttribute('aria-disabled', String(plek() === W.length - 1));
  $('#vandaag').hidden = !elders; if (!elders && focus === $('#vandaag')) $('#wk').focus({ preventScroll: true });
  strookBij(w, st.dag); balkBij(); kopMaat(); stapBij();
}
function teken() {
  stopSleep(); const focus = houdFocus(), w = W[plek()]; st.week = w.id;
  if (st.zicht === 'team' && st.modus === 'dag' && st.dag === null) st.dag = eersteDag(w);
  kopBij(); vlak.replaceChildren(blad = bladVoor(w)); tabelVorm(); focus();
}

/* ---------- Beweging ---------- */
const EASE = 'cubic-bezier(.22,.8,.2,1)', veer = getComputedStyle(document.documentElement).getPropertyValue('--veer').trim(), VEER = veer && CSS.supports('transition-timing-function', veer) ? veer : EASE;
// Speelt een animatie af; altijd met de juiste eindstand, ook als het scherm weg is.
function an(el, kf, ms, wacht, o) {
  if (rust.matches || document.hidden || !el) return null;
  const a = el.animate(kf, Object.assign({ duration: ms, delay: wacht || 0, easing: EASE, fill: 'backwards' }, o));
  setTimeout(() => { try { a.finish(); } catch (_) { /* al klaar */ } }, ms + (wacht || 0) + 150);
  return a;
}
const klaar = (a, f) => { if (a) a.finished.then(f, f); else f(); };
const NIKS = { opacity: 1, transform: 'none' };
function trekBalken(r, basis) { $$('.baan i:not(.nu)', r).forEach((e, k) => an(e, [{ transform: 'scaleX(0)' }, { transform: 'none' }], 520, (basis || 0) + Math.min(k, 14) * 16)); }
// Kaarten schuiven kort na elkaar op hun plek: van opzij bij een andere week of dag, anders van onderen.
function binnen(dir, r) {
  const DEEL = '.held,.kaart,.mat,.dagblok,.daghoofd,.voet,p.nota,.meer.los,.intro>*,.zoek,.onderkop,.uitweg,.code', y = dir ? `translateX(${dir * 26}px)` : 'translateY(14px)', alle = $$(DEEL, r || blad);
  alle.filter((e) => !e.parentElement.closest('.kaart,.mat,.dagblok') && !e.matches('.kolommen')).slice(0, 16).forEach((e, k) => an(e, [{ opacity: 0, transform: y }, NIKS], 420, k * 22));
}
function cijfer(dir) { // weeknummer rolt door
  const box = $('#wnr'), oud = box.lastElementChild, n = String(W[plek()].week);
  if (oud && oud.textContent === n) return;
  const s = h('span', null, n); box.append(s);
  $$('span', box).slice(0, -2).forEach((x) => x.remove());
  if (!oud) return;
  oud.setAttribute('aria-hidden', 'true');
  klaar(dir ? an(oud, [{ transform: 'none' }, { transform: `translateY(${-dir * 115}%)` }], 420, 0, { fill: 'both' }) : null, () => oud.remove());
  if (dir) an(s, [{ transform: `translateY(${dir * 115}%)` }, { transform: 'none' }], 420);
}
const kopH = () => laag.matches ? 0 : ($('main>section:not([hidden])>.kop') || { offsetHeight: 0 }).offsetHeight; // op een heel laag scherm schuift de kop mee weg
const balkTop = () => breed.matches || $('#balk').hidden ? innerHeight : $('#balk').getBoundingClientRect().top;
function naarWeek(id, dag) {
  const k = W.findIndex((w) => w.id === id), oud = plek(); if (k < 0 || k === oud) return;
  const dir = Math.sign(k - oud);
  st.week = id; st.open = null; if (st.zicht === 'team') st.dag = dag === undefined ? eersteDag(W[k]) : dag;
  const top = Math.min(scrollY, 1); cijfer(dir); teken(); scrollTo(0, top); binnen(dir); trekBalken(blad, 90);
}
const buurWeek = (r) => { const w = W[plek() + r]; if (w) naarWeek(w.id); };
// Pijltjestoetsen: een week verder, of in de dagweergave een dag.
function stapje(r) { const d = buurDoel(r); if (!d) return; if (d.week !== st.week) naarWeek(d.week, d.dag === null ? undefined : d.dag); else zetModus('dag', d.dag); }
function zetModus(m, dag) {
  if (m === st.modus && (m === 'week' || dag === undefined || dag === st.dag)) return;
  const oud = st.modus === 'dag' ? st.dag : null;
  st.modus = m; if (m === 'dag' && dag !== undefined) st.dag = dag; if (m === 'week') st.dag = null;
  teken(); scrollTo(0, 0); binnen(oud !== null && st.dag !== null ? Math.sign(st.dag - oud) : 0); trekBalken(blad, 90);
}

// Een dag openen of dichtdoen. De kaarten schuiven van hun oude naar hun nieuwe plek.
function openDag(i, stil) {
  const w = W[plek()], deel = $$('.dagblok,.voet', blad), zet = () => deel.forEach((e, k) => { const r = $('.rij', e); if (r) { e.classList.toggle('open', k === st.open); r.setAttribute('aria-expanded', String(k === st.open)); } });
  if (breed.matches) {
    if (i === st.open) return;
    const neer = i > st.open ? 1 : -1, p = $('.paneel', blad); st.open = i; zet();
    p.replaceChildren(...paneel(w.dagen[i])); p.scrollTop = 0;
    [...p.children].forEach((e, k) => an(e, [{ opacity: 0, transform: `translateY(${neer * 12}px)` }, NIKS], 340, k * 22)); trekBalken(p, 40); return;
  }
  const top0 = deel.map((e) => e.getBoundingClientRect().top), oud = st.open;
  deel.forEach((e) => e.getAnimations().forEach((a) => a.cancel()));
  $$('.uitklap.weg', blad).forEach((x) => x.remove());
  st.open = oud === i ? null : i;
  if (oud !== null) { // de oude inhoud rolt op achter de kaart
    const p = $('.uitklap', deel[oud]); p.classList.add('weg'); p.inert = true;
    klaar(an(p, [{ clipPath: 'inset(0 0 0 0 round 22px)', opacity: 1 }, { clipPath: 'inset(0 0 100% 0 round 22px)', opacity: 0 }], 300, 0, { fill: 'both' }), () => p.remove());
  }
  zet(); let nieuw = null; const hoog = deel[i].offsetHeight;
  if (st.open !== null) deel[i].append(nieuw = uitklap(w.dagen[i]));
  // Houd de aangetikte dag op zijn plek, of schuif hem omhoog als hij anders niet past.
  const r = deel[i].getBoundingClientRect(), onder = balkTop() - 10; let y = top0[i];
  if (nieuw && y + r.height > onder) y = Math.max(kopH() + 8, onder - r.height);
  if (!stil) scrollBy(0, r.top - Math.max(y, kopH() + 8));
  deel.forEach((e, k) => { const d = top0[k] - e.getBoundingClientRect().top; if (Math.abs(d) > 1 && Math.abs(d) < innerHeight * 1.5) an(e, [{ transform: `translateY(${d}px)` }, { transform: 'none' }], 520, 0, { easing: VEER }); });
  if (nieuw) { an(deel[i], [{ clipPath: `inset(0 0 ${r.height - hoog}px 0 round 22px)` }, { clipPath: 'inset(0 0 0 0 round 22px)' }], 420); [...nieuw.children].forEach((e, k) => an(e, [{ opacity: 0, transform: 'translateY(-8px)' }, NIKS], 320, 50 + Math.min(k, 6) * 30)); trekBalken(nieuw, 140); }
}
// Vanaf de kaart "volgende dienst" of "veranderd": naar die dag in de week.
function naarDag(datum) {
  const w = W.find((x) => x.dagen.some((d) => d.datum === datum)); if (!w) return;
  const i = w.dagen.findIndex((d) => d.datum === datum);
  if (tab() !== 'mijn') naar('mijn');
  naarWeek(w.id); if (st.open !== i) openDag(i, true);
  const r = $(`.rij[data-i="${i}"]`, blad); r.focus({ preventScroll: true });
  if (!breed.matches) scrollTo({ top: r.getBoundingClientRect().top + scrollY - kopH() - 10, behavior: rust.matches ? 'auto' : 'smooth' });
}

/* ---------- Vegen: het blad volgt je vinger ---------- */
let sleep = null, negeerTik = 0;
// Een losgelaten veeg telt. Rond hem af voordat een tik of toets iets anders doet, anders lopen week en kop uit elkaar.
const rondAf = (e) => { if (sleep && sleep.los && !(e.type === 'click' && performance.now() < negeerTik && vlak.contains(e.target))) sleep.los(); };
addEventListener('click', rondAf, true); addEventListener('keydown', rondAf, true);
// Ingezoomd met twee vingers schuift een veeg over de pagina in plaats van naar een andere week.
const zicht = window.visualViewport, ingezoomd = () => !!zicht && zicht.scale > 1.05;
if (zicht) zicht.addEventListener('resize', () => vlak.classList.toggle('zoom', ingezoomd()));
function stopSleep() { if (!sleep) return; const s = sleep; sleep = null; if (s.klok) clearTimeout(s.klok); if (s.buur) s.buur.remove(); if (blad) blad.style.transform = ''; vlak.classList.remove('sleept'); }
// Waar ga je heen als je verder veegt: een week, of in de dagweergave een dag.
function buurDoel(r) {
  const dagen = st.zicht === 'team' && st.modus === 'dag';
  if (dagen && st.dag + r >= 0 && st.dag + r <= 6) return { week: st.week, dag: st.dag + r };
  const w = W[plek() + r]; return w ? { week: w.id, dag: dagen ? (r > 0 ? 0 : 6) : null } : null;
}
function maakBuur(r, doel) {
  const nu = { week: st.week, dag: st.dag, open: st.open };
  Object.assign(st, { week: doel.week, dag: doel.dag, open: null });
  const b = bladVoor(W[plek()]); Object.assign(st, nu);
  b.classList.add('buur'); b.inert = true; b.style.left = `calc(${r * 100}% + ${r * 20}px)`; vlak.append(b); return b;
}
vlak.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || breed.matches || smal.matches || ingezoomd() || !e.isPrimary) { if (!e.isPrimary && sleep && !sleep.los) stopSleep(); return; }
  if (sleep) { if (sleep.los) sleep.los(); else stopSleep(); }
  sleep = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, v: 0, vast: false, r: 0, buur: null, doel: null };
});
addEventListener('pointermove', (e) => {
  const s = sleep; if (!s || s.id !== e.pointerId || s.los) return;
  const dx = e.clientX - s.x, dy = e.clientY - s.y;
  if (!s.vast) {
    if (Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx)) { sleep = null; return; }
    if (Math.abs(dx) < 10) return;
    s.vast = true; s.x += Math.sign(dx) * 10; vlak.classList.add('sleept');
  }
  const d = e.clientX - s.x, r = d < 0 ? 1 : -1;
  if (r !== s.r) { if (s.buur) s.buur.remove(); s.r = r; s.doel = buurDoel(r); s.buur = s.doel ? maakBuur(r, s.doel) : null; }
  const dt = Math.max(1, e.timeStamp - s.t); s.v = s.v * .4 + (d - s.d0 || 0) / dt * .6; s.d0 = d; s.t = e.timeStamp;
  s.dx = s.doel ? d : Math.sign(d) * 70 * (1 - Math.exp(-Math.abs(d) / 160)); // weerstand aan het eind
  blad.style.transform = `translateX(${s.dx}px)`; if (s.buur) s.buur.style.transform = blad.style.transform;
});
function laatLos(e) {
  const s = sleep; if (!s || s.id !== e.pointerId || s.los) return;
  if (!s.vast) { sleep = null; return; }
  negeerTik = performance.now() + 350;
  const b = vlak.clientWidth + 20, door = e.type === 'pointerup' && s.doel && (Math.abs(s.dx) > b * .32 || (s.v * -s.r > .35 && Math.abs(s.dx) > 24));
  const eind = door ? -s.r * b : 0, ms = Math.round(Math.max(200, Math.min(360, Math.abs(eind - s.dx) * 1.1)));
  const rond = () => {
    if (sleep !== s) return; const buur = s.buur; stopSleep();
    if (!door) return;
    const top = scrollY; Object.assign(st, { week: s.doel.week, dag: s.doel.dag, open: null });
    buur.classList.remove('buur'); buur.inert = false; buur.removeAttribute('style');
    const focus = houdFocus(); vlak.replaceChildren(blad = buur); kopBij(); scrollTo(0, st.zicht === 'team' && st.modus === 'dag' ? 0 : top); focus();
  };
  s.los = rond;
  if (door) { // de kop loopt meteen mee
    const w = W.find((x) => x.id === s.doel.week); strookBij(w, s.doel.dag);
    if (w.id !== st.week) { const oud = st.week; st.week = w.id; cijfer(s.r); $('#data').textContent = kopDatum(w); st.week = oud; }
  }
  if (rust.matches || document.hidden) { rond(); return; }
  [blad, s.buur].forEach((x) => { if (x) { x.style.transform = `translateX(${eind}px)`; an(x, [{ transform: `translateX(${s.dx}px)` }, { transform: `translateX(${eind}px)` }], ms, 0, { easing: 'cubic-bezier(.2,.8,.3,1)' }); } });
  s.klok = setTimeout(rond, ms);
}
addEventListener('pointerup', laatLos); addEventListener('pointercancel', laatLos);

/* ---------- Schermen ---------- */
const PLEK = { mijn: 0, team: 1, ruilen: 2, inst: 3 };
// Welke knop in de balk hoort bij dit scherm? null op de schermen zonder balk.
const tab = () => st.scherm === 'rooster' ? st.zicht : st.scherm === 'ruilen' || st.scherm === 'inst' ? st.scherm : null;
let vandaan = 'mijn'; // waar je was voordat je je naam of code ging wijzigen
function toon(naam) {
  const anderScherm = st.scherm !== naam; if (tab()) vandaan = tab(); st.scherm = naam;
  [['welkom'], ['wie'], ['code', 'codescherm'], ['rooster'], ['ruilen'], ['inst', 'instellingen'], ['chef']].forEach(([n, id]) => { $('#' + (id || n)).hidden = n !== naam; });
  document.body.dataset.scherm = naam; $('#balk').hidden = !tab();
  stripBij(); balkBij(); doorgeven();
  if (anderScherm) { lagen.length = 0; scrollTo(0, 0); plakBij(); meld('scherm', naam); }
}
function balkBij() {
  const t = tab(), b = $('#balk'), bel = $('.bel'); if (!t) return;
  const was = b.style.getPropertyValue('--k'), k = String(PLEK[t]);
  $$('button', b).forEach((x) => x.dataset.v === t ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  if (was === k) return;
  b.style.setProperty('--k', k); // onderweg rekt de druppel even uit
  if (was !== '') an(bel, [{ scale: '1 1' }, { scale: `${1 + .1 * Math.min(3, Math.abs(k - was))} .9`, offset: .3 }, { scale: '1 1' }], 480, 0, { easing: 'ease-out' });
}
// Gaat naar een van de vier hoofdschermen: 'mijn' (of 'rooster'), 'team', 'ruilen', 'inst'.
function naar(v) {
  if (v === 'rooster') v = 'mijn';
  if (v === 'wie') { toonWie(); return; } if (v === 'code') { toonCode(); return; }
  const oud = tab(); if (!(v in PLEK) || (!st.weken.length && !st.voorbeeld)) return;
  if (v === oud) { meld('weer', v); scrollTo({ top: 0, behavior: rust.matches ? 'auto' : 'smooth' }); return; }
  if (v === 'mijn' || v === 'team') {
    st.zicht = v; st.open = null; st.dag = null; if (!W.some((w) => w.id === st.week)) st.week = beginWeek().id;
    toon('rooster'); teken(); cijfer(0); trekBalken(blad, 110);
  } else { if (v === 'inst') instellingen(); toon(v); stapBij(); }
  scrollTo(0, 0); binnen(oud ? Math.sign(PLEK[v] - PLEK[oud]) : 0, $('main>section:not([hidden])'));
}
// Op iPhone wist Safari bewaarde roosters soms zelf, en een app op het beginscherm heeft een eigen opslag.
const appel = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
function toonWelkom() {
  toon('welkom'); stapBij(); $('#ios').hidden = !appel || navigator.standalone === true; if (metMail) welkomMail();
  // Drie kaarten uit een rooster, neergelegd als een hand kaarten.
  $('#motief').replaceChildren(h('div.kaart.geel.a', null, h('p', null, 'zaterdag'), h('strong', null, 'Vrij')), h('div.kaart.b', null, h('p', null, 'maandag'), h('strong', null, '09:00 – 17:30')), h('div.c', null, h('p', null, 'morgen'), h('strong', null, '13:00 – 20:00')));
  $$('#motief>*').forEach((e, k) => an(e, [{ opacity: 0, transform: 'translateY(70px) rotate(10deg)' }, NIKS], 700, 80 + k * 110, { easing: VEER }));
  $$('.intro>*').forEach((e, k) => an(e, [{ opacity: 0, transform: 'translateY(14px)' }, NIKS], 420, 120 + k * 35));
}
const plat = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function toonWie() {
  toon('wie'); $('#wieterug').hidden = !st.ik; $('#zoek').value = ''; vulNamen(); stapBij();
  binnen(0, $('#wie')); $('#wie h1').focus({ preventScroll: true });
}
// Een lijst op alfabet. Iedereen is gelijk, dus zonder afdelingen.
function vulNamen() {
  $('#zoekvak').hidden = mensen.size <= 8; $('#namen').hidden = !mensen.size;
  const lijst = [...mensen.values()].sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  $('#namen').replaceChildren(...lijst.map((p) => { const ik = isIk(p.naam); return h('li', null, h('button', { 'data-naam': p.naam, 'data-zoek': plat([...p.spelling.keys()].join(' ')), klas: ik ? 'om' : '', 'aria-current': ik ? 'true' : null }, h('span', null, p.naam), ik && h('small', null, 'jij'))); }));
  $('#geennaam').textContent = mensen.size ? '' : 'Er staan geen namen in dit rooster.';
  $('#wieuitleg').hidden = $('#uitwegtekst').hidden = !mensen.size; $('#opnieuw').hidden = !!st.ik; $('.uitweg [data-doe=kies]').hidden = st.voorbeeld || metMail;
  $('#uitwegtekst').textContent = metMail && !st.voorbeeld ? 'Staat je naam er niet bij? Dan sta je nog niet op een rooster dat gemaild is.' : 'Staat je naam er niet bij?';
  zoekNaam();
}
function zoekNaam() {
  const q = plat($('#zoek').value.trim()); let n = 0;
  $$('#namen button').forEach((b) => { const past = b.dataset.zoek.includes(q); b.parentElement.hidden = !past; if (past) n++; });
  if (mensen.size) { $('#namen').hidden = !n; $('#geennaam').textContent = n ? '' : 'Die naam staat niet in het rooster. Probeer een paar letters.'; }
}
$('#zoek').addEventListener('input', zoekNaam);
$('#zoek').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const z = $$('#namen button').filter((b) => b.offsetParent); if (z.length === 1) z[0].click(); } });
function toonRooster() {
  if (!W.some((w) => w.id === st.week)) st.week = beginWeek().id;
  st.open = null; toon('rooster'); teken(); cijfer(0); binnen(0); trekBalken(blad, 110);
}
// Kiest zelf het juiste scherm.
let straks = null; // een link uit een mail (#ruilen) wacht tot het rooster er is
let naamVast = ''; // ben je ingelogd met je eigen code, dan ligt je naam vast
function start() {
  if (naamVast && !st.ik && !st.voorbeeld) st.ik = toonNaam(naamVast); // ingelogd om te ruilen: dan weten we wie je bent
  if (!st.weken.length) { st.week = null; toonWelkom(); return; }
  if (!st.ik || (!mensen.has(sleutel(st.ik)) && st.voorbeeld)) { toonWie(); return; }
  toonRooster(); if (straks) { const s = straks; straks = null; naar(s); }
}

/* ---------- Rooster uit de mail ---------- */
// Het adres van het hulpje staat in verbinding.js. Zonder adres werkt de app met bestanden, precies zoals eerst.
const HULP = String((window.VERBINDING && window.VERBINDING.url) || ''), metMail = HULP !== '';
const MAIL = 'mijnrooster.mail', WACHT = 25000, KORT_GELEDEN = 5 * 60000;
// mail = null zonder code, anders { code, versie, gekeken, gezien: { bestand: week }, fouten, stuk, kan: ruilen staat aan }
let mail = null, vraag = null, nietVast = false, geprobeerd = 0, melding = '', volRoep = false, wachtSein = 0;
let vraagTel = 0, ruilTel = 0; // elke vraag krijgt een nummer; ruilTel = de nieuwste waarvan de ruilen zijn overgenomen

const mailNu = () => { try { const d = JSON.parse(localStorage.getItem(MAIL)); return d && typeof d === 'object' && typeof d.code === 'string' && d.code ? d : null; } catch (_) { return null; } };
const codeNu = () => (mailNu() || { code: '' }).code;
function laadMail() {
  const d = metMail ? mailNu() : null, gezien = {};
  if (d) for (const k in d.gezien || {}) if (typeof d.gezien[k] === 'string') gezien[k] = d.gezien[k];
  mail = d && { code: tekst(d.code, 40), versie: tekst(d.versie, 200) || null, gekeken: +d.gekeken || 0, stuk: d.stuk === true, kan: d.kan === true, gezien,
    fouten: (Array.isArray(d.fouten) ? d.fouten : []).filter((f) => f && typeof f.tekst === 'string').map((f) => ({ bestand: tekst(f.bestand), tekst: tekst(f.tekst, 500) })) };
}
// De versie gaat pas mee als de weken zelf ook bewaard zijn. Anders zou een vernieuwde week nooit meer komen.
function bewaarMail() {
  if (!mail) return true;
  try { localStorage.setItem(MAIL, JSON.stringify(Object.assign({}, mail, nietVast ? { versie: null, gezien: (mailNu() || {}).gezien || {} } : null))); return true; } catch (_) { return false; }
}
function stopVraag(houdSein) { if (!vraag) return; const v = vraag; vraag = null; clearTimeout(v.klok); clearTimeout(v.traag); v.af.abort(); if (!houdSein) wachtWeg(); bezigBij(); }
// Het bericht "Even kijken..." gaat weg zodra de vraag klaar is of stopt.
function wachtWeg() { if (wachtSein && wachtSein === seinNr) seinWeg(); wachtSein = 0; }
function vergeetMail() { stopVraag(); mail = null; nietVast = false; melding = ''; geprobeerd = 0; }

const MAILFOUT = {
  code: 'Deze code klopt niet. Kijk hem nog eens goed na.',
  offline: 'Je hebt geen internet. Probeer het straks nog eens.',
  later: 'Het ophalen lukt nu niet. Probeer het over een paar minuten nog eens.',
  instellen: 'Het ophalen is nog niet klaargezet. Vraag het aan degene van wie je de code kreeg.'
};
// Stuurt een vraag naar het hulpje. Alles wat geen antwoord van het hulpje is (ook een foutpagina van Google) wordt "later".
async function stuur(wat, af) {
  const nr = ++vraagTel;
  try {
    const r = await fetch(HULP, { method: 'POST', body: JSON.stringify(Object.assign({ v: 1 }, wat)), headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow', credentials: 'omit', cache: 'no-store', signal: af.signal });
    const d = JSON.parse(await r.text());
    return d && typeof d === 'object' && (d.ok === true || typeof d.fout === 'string') ? Object.assign(d, { nr }) : { ok: false, fout: 'later' };
  } catch (_) { return { ok: false, fout: navigator.onLine === false ? 'offline' : 'later' }; }
}
async function haalOp(code, versie, af) {
  const d = await stuur({ code, versie }, af);
  if (d.ok === true && typeof d.versie === 'string' && ((d.gelijk === true && versie) || Array.isArray(d.bestanden))) return d;
  return { fout: ['code', 'instellen', 'offline'].includes(d.fout) ? d.fout : 'later' };
}
// Voor ruilen.js. Geeft altijd een antwoord: { ok: true, ... } of { ok: false, fout }. Zelf bedachte fouten naast die van het hulpje:
// 'offline', 'later', 'oud' (een hulpje dat nog niet kan ruilen), 'gestopt' (intussen gewist of een andere code), 'geen' (voorbeeld of geen hulpje).
async function roepHulp(actie, gegevens) {
  const chef = actie === 'chefzien' || actie === 'chefkeus'; // de chef heeft geen code nodig
  if (!metMail || (st.voorbeeld && !chef)) return { ok: false, fout: 'geen' };
  if (!chef && (!mail || mail.stuk)) return { ok: false, fout: 'code' };
  const af = new AbortController(), klok = setTimeout(() => af.abort(), WACHT), basis = codeNu();
  const d = await stuur(Object.assign({}, gegevens, chef ? { actie } : { actie, code: mail.code }), af); clearTimeout(klok);
  if (chef) return d;
  if (codeNu() !== basis || !mail || st.voorbeeld) return { ok: false, fout: 'gestopt' };
  if (d.fout === 'code') { mail.stuk = true; bewaarMail(); stripBij(); bezigBij(); return d; }
  if (d.ok && !d.kan && (d.gelijk || d.bestanden)) { neemRuil({ kan: [] }); return { ok: false, fout: 'oud' }; } // een oud hulpje kent geen acties en stuurt gewoon de roosters
  if (neemRuil(d)) { bewaar(); stilBij(true); }
  return d;
}
// Uit elk antwoord: staat ruilen aan, en welke ruilen zijn goedgekeurd? Geeft true als het rooster daardoor anders is.
// Een antwoord op een oudere vraag dat te laat binnenkomt, telt niet. Anders verdwijnt een net goedgekeurde ruil weer even.
function neemRuil(d) {
  if (d.nr < ruilTel) return false; ruilTel = d.nr || ruilTel;
  const kan = Array.isArray(d.kan) ? d.kan.includes('ruil') : !!mail.kan, om = kan !== !!mail.kan; // aan of uit: dan komt of gaat ook de knop "Ruil deze dienst"
  if (om) { mail.kan = kan; bewaarMail(); doorgeven(); }
  if (!Array.isArray(d.wissels)) return om;
  const l = keurWissels(d.wissels); if (JSON.stringify(l) === JSON.stringify(st.wissels)) return om;
  st.wissels = l; namenBij(); return true;
}
// Kort kenmerk van een bestand, om te zien of het veranderd is.
function kenmerk(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
// Leest de bestanden een voor een met lezer.js. Een kapot bestand houdt de rest niet tegen.
async function leesMail(bestanden, gezien, door) {
  const items = [], fouten = [];
  for (const f of bestanden) {
    if (!door()) return null;
    const naam = tekst(f && f.naam, 200) || 'Bestand uit de mail';
    try {
      const op = Date.parse(f.ontvangen) || 0, k = kenmerk(naam + '\n' + f.inhoud), al = gezien[k];
      if (al) { items.push({ k, naam, op, id: al.replace('?', ''), los: al[0] === '?' }); continue; }
      const ruw = atob(f.inhoud), bytes = new Uint8Array(ruw.length); for (let i = 0; i < ruw.length; i++) bytes[i] = ruw.charCodeAt(i);
      const uit = await Lezer.leesBestanden([new File([bytes], naam, { lastModified: op })]), week = uit.weken[0] || uit.twijfel[0], w = week && keurWeek(week);
      if (!w) { fouten.push({ bestand: naam, tekst: uit.fouten.length ? uit.fouten[0].tekst.split('. ')[0].replace(/\.?$/, '.') : 'Hier vond ik geen rooster in.' }); continue; } // zonder tips over zelf een bestand kiezen
      w.bron = k; w.ontvangen = op ? new Date(op).toISOString() : '';
      items.push({ k, naam, op, id: w.id, los: !uit.weken.length, w }); // los: de bestandsnaam noemt een andere week dan het blad
    } catch (_) { fouten.push({ bestand: naam, tekst: 'Dit bestand is niet goed aangekomen.' }); }
  }
  return { items: items.sort((a, b) => a.op - b.op), fouten };
}
const OOK = 'In de mail zat ook "';
// Voegt de weken samen met wat er al staat. Weken die niet meer in de mailbox zitten, blijven gewoon staan.
function mengMail({ items, fouten }, versie) {
  const per = new Map(), over = [], gezien = {}, nieuw = [], anders = []; let stil = false;
  items.filter((x) => !x.los).forEach((x) => per.set(x.id, x)); // het nieuwste mailtje telt
  items.filter((x) => x.los).forEach((x) => {
    const p = per.get(x.id), s = st.weken.find((w) => w.id === x.id);
    if (p ? p.los && p.naam === x.naam : !s || s.bron === x.k || (s.bron && s.bestand === x.naam)) per.set(x.id, x); else over.push(x);
  });
  items.forEach((x) => { if (!over.includes(x)) gezien[x.k] = (x.los ? '?' : '') + x.id; });
  per.forEach((x) => {
    if (!x.w) return;
    const s = st.weken.find((w) => w.id === x.id);
    const sLos = s && String(mail.gezien[s.bron] || '')[0] === '?' && !x.los; // die kwam uit een bestand met een verkeerde weeknaam
    if (s && s.bron && !sLos && s.ontvangen > x.w.ontvangen) return; // je hebt al een nieuwer mailtje gehad
    if (!s) nieuw.push(x.w.week); else if (JSON.stringify(s.dagen) !== JSON.stringify(x.w.dagen)) { anders.push(x.w.week); houdEerder(s); }
    st.weken = st.weken.filter((w) => w !== s).concat(x.w); stil = true;
  });
  st.weken.sort(opId).forEach((w) => {
    const m = w.meldingen.filter((y) => !y.tekst.startsWith(OOK)).concat(over.filter((x) => x.id === w.id && x.k !== w.bron).map((x) => ({ datum: null, tekst: `${OOK}${x.naam}", maar in dat bestand staat ook week ${w.week}. Dat bestand is overgeslagen.` })));
    if (JSON.stringify(m) !== JSON.stringify(w.meldingen)) { w.meldingen = m; stil = true; }
  });
  Object.assign(mail, { versie, gezien, fouten });
  return { nieuw: nieuw.sort((a, b) => a - b), anders: anders.sort((a, b) => a - b), stil };
}
const nieuws = ({ nieuw, anders }) => [nieuw.length && `Week ${lijstje(nieuw)} ${nieuw.length > 1 ? 'zijn' : 'is'} nieuw.`, anders.length && `Week ${lijstje(anders)} ${anders.length > 1 ? 'zijn' : 'is'} vernieuwd.`].filter(Boolean).join(' ');

// Kijkt bij het hulpje. Gewoon is stil op de achtergrond; hard: jij vroeg erom en krijgt altijd antwoord; code: een nieuwe code proberen.
async function kijk({ hard, code, alles, weer } = {}) {
  if (!metMail || st.scherm === 'chef' || (!code && (!mail || st.voorbeeld))) return;
  if (st.scherm === 'welkom') {
    if (!code && mail.stuk) return; // daar vul je net een nieuwe code in; met de oude kijken heeft geen zin
    hard = true; // hier is niets anders te zien, dus dan zeg ik altijd wat er gebeurt
  }
  if (vraag && !code) {
    if (hard) vraag.hard = true;
    if (vraag.code || Math.abs(Date.now() - vraag.start) < WACHT) { if (hard) bezigBij(); return; }
    hard = vraag.hard; alles = alles || vraag.alles; // die vraag is blijven hangen toen het toestel sliep: opnieuw
  }
  stopVraag(hard);
  const v = vraag = { af: new AbortController(), hard: !!hard, code, alles, start: Date.now(), basis: codeNu() }, telt = () => vraag === v && codeNu() === v.basis;
  v.klok = setTimeout(() => v.af.abort(), WACHT); v.traag = setTimeout(() => { v.lang = true; bezigBij(); }, 6000);
  geprobeerd = Date.now(); melding = ''; bezigBij();
  const vers = code || alles || !st.weken.length || (hard && mail.fouten.length), a = await haalOp(code || mail.code, vers ? null : mail.versie, v.af);
  clearTimeout(v.klok);
  const gelezen = telt() && a.bestanden ? await leesMail(a.bestanden, code || alles ? {} : mail.gezien, telt) : null;
  // Intussen gewist, een andere code of het voorbeeld geopend: dan telt dit antwoord niet meer.
  if (!telt()) { if (vraag === v) stopVraag(); return; }
  clearTimeout(v.traag); vraag = null;
  // Was je tussendoor weg, dan is de verbinding vaak gewoon verbroken. Dan meteen nog een keer.
  if ((a.fout === 'later' || a.fout === 'offline') && !code && !weer && !document.hidden && (v.weg || Date.now() - v.start > WACHT + 5000)) { kijk({ hard: v.hard, alles, weer: true }); return; }
  wachtWeg();
  if (a.fout) { mislukt(v, a.fout); return; }
  const eerste = !st.weken.length || st.voorbeeld, was = mail; let uit = { nieuw: [], anders: [], stil: false };
  if (code) {
    mail = { code, versie: null, gekeken: 0, gezien: {}, fouten: [], stuk: false, kan: false }; ruilTel = 0;
    if (st.voorbeeld) Object.assign(st, LEEG());
  }
  if (gelezen) uit = mengMail(gelezen, a.versie);
  if (neemRuil(Object.assign({ kan: [] }, a))) uit.stil = true;
  const wasStuk = !!was && was.stuk; mail.gekeken = Date.now(); mail.stuk = false;
  if (uit.stil && st.scherm === 'wie' && !st.ik && st.weken.length) st.week = beginWeek().id; // nog geen week gekozen: straks gewoon op deze week beginnen
  if (uit.stil || eerste) { namenBij(); nietVast = !bewaar(); } else if (nietVast) nietVast = !bewaar();
  const vast = bewaarMail() && !nietVast, zegt = nieuws(uit) + (uit.anders.length && veranderd().length ? ' Voor jou is er iets veranderd.' : '');
  if (st.weken.length && vast && (code || eerste) && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (!code && st.scherm === 'welkom' && !st.weken.length) { // nog steeds niets: het scherm blijft rustig staan
    const f = document.activeElement === $('#ophaal'); melding = weggehaald() ? '' : 'Net gekeken. Er is nog niets nieuws.'; welkomMail(); if (f) $('#ophaal').focus({ preventScroll: true }); return;
  }
  if (code || (eerste && st.scherm === 'welkom')) {
    if (st.weken.length && !st.weken.some((w) => w.id === st.week)) st.week = beginWeek().id;
    // Zat je eigen code in hetzelfde bericht? Dan ben je meteen ingelogd en hoef je je naam niet meer te kiezen.
    const ook = code && mail.kan ? eigenMee : '', wasVast = naamVast; eigenMee = '';
    if (ook) { await new Promise((door) => { if (!meld('inlog', { code: ook, door })) door(); }); if (codeNu() !== code) return; }
    start(); $(`#${st.scherm === 'rooster' ? 'wk' : st.scherm + ' h1'}`).focus({ preventScroll: true });
    if (!vast) waarschuw(NIET_BEWAARD); else if (st.scherm === 'rooster' && naamVast === wasVast) sein(zegt || 'Gelukt. Je rooster komt nu uit de mail.');
    return;
  }
  if (uit.stil) stilBij(true); else if (wasStuk) stilBij(false);
  melding = zegt || (v.hard ? 'Net gekeken. Er is niets nieuws.' : ''); bezigBij();
  if (!vast && uit.stil) { if (v.hard || !volRoep) waarschuw(NIET_BEWAARD); volRoep = true; }
  else if (v.hard ? st.scherm !== 'inst' && st.scherm !== 'welkom' : zegt) (v.hard ? sein : seinStil)(melding);
}
function mislukt(v, fout) {
  if (v.code) { bezigBij(); codeFout(fout === 'code' && /^\D{9}-\d{4}$/.test(v.code) ? 'Deze code klopt niet. Is dit je eigen code? Hier hoort de app-code.' : MAILFOUT[fout], fout === 'code'); return; } // een naam van 8 letters met 4 cijfers lijkt precies op een app-code
  const net = fout === 'code' && !mail.stuk;
  if (document.hidden) geprobeerd = 0; // als je terugkomt meteen opnieuw
  if (fout === 'code') { mail.stuk = true; bewaarMail(); stripBij(); }
  melding = v.hard && fout !== 'code' ? MAILFOUT[fout] : ''; bezigBij();
  if (st.scherm === 'welkom') { if (fout === 'code') toonWelkom(); return; }
  if (st.scherm === 'inst') return; // daar staat het al
  if (fout !== 'code') { if (v.hard) sein(melding); } else if ((net || v.hard) && ($('#proef').hidden || scrollY > 40)) (v.hard ? sein : seinStil)(CODE_OM, 'Vul in', toonCode); // staat het al in de strook, dan niet nog een keer
}
const CODE_OM = 'De app-code is veranderd.';
// Bij openen, en als je terugkomt en het langer dan vijf minuten geleden is.
const kijkWeer = () => { if (!document.hidden && Math.abs(Date.now() - geprobeerd) > KORT_GELEDEN) kijk(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (vraag) vraag.weg = true; stripBij(); } else kijkWeer(); });
addEventListener('online', () => { if (mail && geprobeerd > mail.gekeken) kijk(); });
// Een stil bericht wacht tot je kijkt, en duwt nooit een ander bericht weg (zoals "Zet terug").
function seinStil(...wat) {
  const c = codeNu(), probeer = () => { if (!mail || codeNu() !== c || st.voorbeeld) return; if (document.hidden || !$('#seintje').hidden || !tab() || st.scherm === 'inst') setTimeout(probeer, 700); else sein(...wat); };
  probeer();
}
// Tekent opnieuw zonder beweging: week, dag, weergave en plek op het scherm blijven zoals ze waren.
function stilBij(weken) {
  if (sleep) { setTimeout(() => stilBij(weken), 250); return; } // je veegt net
  if (st.scherm === 'rooster' && st.weken.length) {
    if (weken) {
      if (!st.weken.some((w) => w.id === st.week)) { st.week = beginWeek().id; st.open = null; if (st.modus === 'dag') st.dag = eersteDag(st.weken[plek()]); }
      const boven = kopH(), eerst = scrollY > 0 && $$('[data-k]', blad).find((e) => e.getBoundingClientRect().top >= boven - 1), sl = eerst && eerst.dataset.k, y = eerst && eerst.getBoundingClientRect().top;
      const top = scrollY, p = $('.paneel', blad), pt = p ? p.scrollTop : 0;
      teken(); scrollTo(0, top); if (p && $('.paneel', blad)) $('.paneel', blad).scrollTop = pt;
      const zelfde = eerst && $(`[data-k="${CSS.escape(sl)}"]`, blad); if (zelfde) scrollBy(0, zelfde.getBoundingClientRect().top - y);
    }
  } else if (st.scherm === 'wie' && weken) {
    const f = document.activeElement, n = f && f.dataset ? f.dataset.naam : null; vulNamen(); zoekNaam();
    const b = n && $$('#namen button').find((x) => x.dataset.naam === n); if (b) b.focus({ preventScroll: true });
  } else if (st.scherm === 'welkom' && st.weken.length) start();
  if (weken && $('#kies').open && st.weken.length) { const f = document.activeElement.dataset.week; vulKiezer(); const b = f && $(`#klijst [data-week="${f}"]`); if (b) b.focus({ preventScroll: true }); }
  bezigBij(weken);
}

// Knoppen en teksten rond het ophalen, waar je ook bent.
function bezigBij(weken) {
  const bezigMet = vraag && (vraag.code || vraag.hard), wacht = vraag && vraag.lang ? 'Nog even geduld...' : 'Even ophalen...', k = $('#ophaal');
  if (k) { k.setAttribute('aria-busy', String(!!bezigMet)); k.parentElement.classList.toggle('bezig', !!bezigMet); $('span', k).textContent = bezigMet ? wacht : k.dataset.tekst; }
  const s = $('#wachtmelding'); if (s) s.textContent = bezigMet ? '' : melding;
  tipBij();
  const m = $('#mailvak');
  if (m) { const f = m.contains(document.activeElement) && document.activeElement.dataset.doe; m.replaceChildren(...mailVak()); if (f) ($(`[data-doe="${f}"]`, m) || $('button', m)).focus({ preventScroll: true }); }
  const u = $('#wekenvak');
  if (weken && u) {
    const open = $$('details[open]', u).map((d) => d.dataset.week), f = u.contains(document.activeElement) && document.activeElement.dataset.wegweek;
    $('#wekenvak').replaceChildren(...wekenVak(open)); if (f) ($(`[data-wegweek="${f}"]`) || $('#instellingen h1')).focus({ preventScroll: true });
  }
}
function wanneer(t) {
  const d = new Date(t), dag = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return x.toDateString() === d.toDateString(); };
  return (dag(0) ? 'vandaag' : dag(1) ? 'gisteren' : d.getDate() + ' ' + MND[d.getMonth()]) + ' om ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
}
function mailVak() {
  const kop = h('h2', null, 'Rooster uit de mail');
  if (!mail) return [kop, h('p.stil', null, 'Met de app-code komt je rooster vanzelf.'), h('button.knop.vol', { 'data-doe': 'code' }, 'Vul de app-code in')];
  if (mail.stuk) return [kop, h('p.letop', { role: 'status' }, CODE_OM + ' Je bewaarde roosters blijven staan, maar er komen geen nieuwe bij.'), h('button.knop.vol', { 'data-doe': 'code' }, 'Vul de nieuwe app-code in')];
  const nu = vraag && vraag.hard;
  return [kop, h('p.stil', null, mail.gekeken ? 'Laatst gekeken: ' + wanneer(mail.gekeken) : 'Nog niet gekeken'),
    h('div.naast', null, h('button.knop.licht', { klas: nu ? 'bezig' : '', 'data-doe': 'nukijk', 'aria-busy': String(!!nu) }, h('span', null, nu ? 'Even kijken...' : 'Nu kijken'), h('i.loop')), h('button.tekstknop', { 'data-doe': 'code' }, 'Andere app-code')),
    h('p.uitkomst', { role: 'status' }, nu ? '' : melding),
    mail.fouten.length > 0 && h('details', null, h('summary', null, mail.fouten.length === 1 ? '1 bestand kon ik niet lezen' : mail.fouten.length + ' bestanden kon ik niet lezen'), foutLijst(mail.fouten))].filter(Boolean);
}
// Weken die jij hebt weggehaald, maar die nog wel in de mail zitten.
const weggehaald = () => mail && !mail.stuk && Object.values(mail.gezien).some((id) => !st.weken.some((w) => w.id === id.replace('?', '')));

/* ---------- De code ---------- */
const TEKENS = 'A-HJKMNP-Z2-9', codeTekens = (s) => s.toUpperCase().replace(new RegExp(`[^${TEKENS}]`, 'g'), ''), codeKaal = (s) => codeTekens(s).slice(0, 12), codeMooi = (s) => (s.match(/.{1,4}/g) || []).join('-');
// Je eigen code is een naam met 4 cijfers, zoals sem1234. Die hoort bij Ruilen, niet hier. Precies 12 goede tekens kan ook een app-code zijn.
const EIGEN = 'Dit is je eigen code. Die heb je straks nodig bij Ruilen. Hier hoort de app-code, zoals XXXX-XXXX-XXXX.';
const isEigen = (s) => /^[\p{L}'’]{2,} ?\d{4}$/u.test(s) && !new RegExp(`^[${TEKENS}]{12}$`, 'i').test(s);
const zoekEigen = (s) => { const m = [...s.replace(/https?:\/\/\S+/g, ' ').matchAll(/(?:^|[^\p{L}\d])([\p{L}'’]{2,}\d{4})(?!\d)/gu)].pop(); return m ? m[1] : ''; };
let getypt = '', eigenMee = ''; // wat er echt getypt is, ook de tekens die wegvallen; en je eigen code als die in hetzelfde bericht stond
function codeVak(knop) {
  getypt = eigenMee = '';
  const f = h('form.code', { id: 'codeform', novalidate: true, autocomplete: 'off' },
    h('label', { for: 'code' }, 'App-code'),
    h('input', { id: 'code', type: 'text', placeholder: 'XXXX-XXXX-XXXX', autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-describedby': 'codefout', 'data-1p-ignore': true, 'data-lpignore': 'true' }),
    h('p.codefout', { id: 'codefout', role: 'alert' }),
    h('button.knop.vol', { id: 'ophaal', type: 'submit', 'data-tekst': knop }, h('span', null, knop), h('i.loop')));
  $('input', f).addEventListener('input', codeTyp);
  f.addEventListener('submit', (e) => {
    e.preventDefault(); if (vraag && vraag.code) return;
    if (isEigen($('#code').value)) { codeFout(EIGEN, true); return; }
    const c = codeKaal($('#code').value);
    if (c.length < 12) { codeFout(c ? `Een app-code heeft 12 tekens. Dit zijn er ${c.length}.` : 'Vul eerst de app-code in.', true); return; }
    codeFout(''); $('#fouten').replaceChildren(); seinWeg(); kijk({ code: codeMooi(c) });
  });
  return f;
}
// Zoekt een code in een geplakt bericht: liefst een met streepjes, anders in hoofdletters, anders met een cijfer erin.
function zoekCode(s) {
  const g = `[${TEKENS}]{4}`, los = '[\\s._/–—-]{0,3}', r = new RegExp(`(^|[^a-z0-9])(${g}${los}${g}${los}${g})(?![a-z0-9])`, 'gi'), alle = [];
  for (let m; (m = r.exec(s)); r.lastIndex = m.index + 1) alle.push(m[2]);
  return alle.find((x) => /^.{4}[–—-].{4}[–—-].{4}$/.test(x)) || alle.find((x) => x === x.toUpperCase()) || alle.find((x) => /\d/.test(x)) || '';
}
// Zet de streepjes en hoofdletters er zelf in, en houdt de cursor op zijn plek. Uit een geplakt bericht pakt hij de code.
// Typ je hier je eigen code, dan blijft die staan zoals hij is, met uitleg erbij.
function codeTyp(e) {
  const el = e.target, ruw = el.value, was = el.dataset.was || '', p = el.selectionStart, erbij = ruw.length - was.length;
  const zet = (v, plek) => { if (v !== ruw) { el.value = v; if (document.activeElement === el) el.setSelectionRange(plek, plek); } el.dataset.was = v; };
  const plak = /Paste|Drop|Replace/.test(e.inputType || '') || erbij > 3, bericht = plak && ruw.length > 14, m = bericht ? zoekCode(ruw.slice(Math.max(0, p - erbij), p)) || zoekCode(ruw) : '';
  getypt = erbij > 0 && ruw.startsWith(was) ? getypt + ruw.slice(was.length) : ruw;
  const eigen = bericht ? m ? '' : zoekEigen(ruw) : isEigen(getypt.trim()) ? getypt.trim() : ''; el.classList.toggle('eigen', !!eigen);
  if (eigen) { getypt = eigen.toLowerCase(); zet(getypt, getypt.length); codeFout(EIGEN); return; }
  if (bericht && !m) { zet(was, was.length); codeFout('Hier zie ik geen app-code in. Die ziet er zo uit: XXXX-XXXX-XXXX.'); return; }
  if (!plak && codeTekens(was).length === 12 && codeTekens(ruw).length > 12) { zet(was, Math.max(0, p - erbij)); return; } // vol: er past niets meer bij
  const n = m ? 12 : codeKaal(ruw.slice(0, p)).length; zet(codeMooi(codeKaal(m || ruw)), n ? n + Math.floor((n - 1) / 4) : 0);
  if (m) eigenMee = zoekEigen(ruw.replace(m, ' ')); else if (plak || !el.value) eigenMee = '';
  codeFout(m && eigenMee ? 'Je eigen code staat er ook bij. Je wordt zo meteen ingelogd.' : !m && /[0O1IL]/i.test(ruw) ? 'Een 0, O, 1, I of L komt niet voor in de app-code.' : '');
}
function codeFout(t, fout) {
  const p = $('#codefout'), i = $('#code'); if (!p) return;
  if (p.textContent !== t) p.textContent = t; i.setAttribute('aria-invalid', String(!!fout));
  if (fout) { i.focus({ preventScroll: true }); an(i, [{ transform: 'none' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], 320, 0, { easing: 'ease-out' }); }
  if (t) p.scrollIntoView({ block: 'nearest' });
}
function toonCode() {
  $('#welkomcode').replaceChildren(); $('#codevak').replaceChildren(codeVak('Haal mijn rooster op'));
  $('#codeuitleg').textContent = mail && !mail.stuk ? 'Heb je een andere app-code gekregen? Vul hem hier in.' : mail ? CODE_OM + ' Vraag de nieuwe aan degene van wie je de oude kreeg.' : UITLEG_CODE;
  $('#codestil').textContent = (st.voorbeeld || !st.weken.length ? '' : 'De roosters die je al hebt, blijven staan. ') + PRIVE;
  toon('code'); stapBij(); $('#code').focus({ preventScroll: true }); binnen(0, $('#codescherm'));
}
function codeDicht() { if (vraag && vraag.code) stopVraag(); $('#codevak').replaceChildren(); if (st.weken.length && st.ik && vandaan !== 'mijn') naar(vandaan); else start(); }
const UITLEG_CODE = 'Vul de app-code in. Die is voor iedereen gelijk. Je rooster komt dan vanzelf.';
const PRIVE = 'De app bewaart je rooster op dit apparaat. Je naam gaat pas mee als je inlogt om te ruilen.';
// Het beginscherm als het rooster uit de mail komt: je code invullen, of wachten op het eerste rooster.
function welkomMail() {
  const wacht = mail && !mail.stuk, vak = $('#welkomcode');
  $('#kiesknop').hidden = $('.sleep').hidden = true; vak.hidden = false; $('#codevak').replaceChildren();
  const terug = wacht && weggehaald(), knop = terug ? 'Haal ze terug' : 'Kijk nog eens';
  $('#welkomtekst').textContent = !wacht ? UITLEG_CODE : terug ? 'Je hebt al je weken verwijderd. Haal ze terug, of wacht op het volgende rooster.' : mail.fouten.length ? 'Er is een rooster gemaild, maar ik kan het niet lezen. Komt er een nieuw mailtje, dan zie je het hier vanzelf.' : 'De app-code klopt. Er staat alleen nog geen rooster klaar. Zodra het gemaild is, zie je het hier vanzelf.';
  if (!wacht) vak.replaceChildren(codeVak('Haal mijn rooster op'));
  else vak.replaceChildren(h('div', null, h('button.knop.vol', { id: 'ophaal', 'data-doe': 'opnieuwkijken', 'data-tekst': knop }, h('span', null, knop), h('i.loop')), h('p.codefout', { id: 'wachtmelding', role: 'status' })));
  $('#fouten').replaceChildren(wacht && mail.fouten.length ? foutLijst(mail.fouten) : ''); $('#anderecode').hidden = !wacht;
  if (wacht) $('#ios').hidden = true;
  $('#welkomprive').textContent = PRIVE; $('#ios').textContent = 'Staat MijnRooster al op je beginscherm? Open hem dan daar. Nog niet? Tik op Deel en dan op Zet op beginscherm. Vul daar de app-code in.';
  vak.before($('#ios')); bezigBij(); if (mail && mail.stuk) codeFout(CODE_OM + ' Vul de nieuwe in.');
}
// Smalle strook bovenaan. Verschijnt alleen bij een nieuw scherm of als je weg bent, zodat er niets verspringt.
function stripBij() {
  const s = $('#proef'), op = !['welkom', 'code', 'chef'].includes(st.scherm), [t, k, d] = st.voorbeeld ? mail && !mail.stuk ? ['Voorbeeld', 'Naar mijn rooster', 'stopvoorbeeld'] : ['Voorbeeld', metMail ? 'Vul de app-code in' : 'Open je eigen roosters', metMail ? 'code' : 'kies']
    : metMail && !mail && st.weken.length ? ['Nu ook vanzelf uit de mail', 'Vul de app-code in', 'code'] : mail && mail.stuk ? ['De app-code is veranderd', 'Vul in', 'code'] : [];
  s.hidden = !(op && t); if (t) { s.firstElementChild.textContent = t; s.lastElementChild.textContent = k; s.lastElementChild.dataset.doe = d; }
  if (!s.hidden && d === 'code' && $('#seintje').textContent.startsWith(CODE_OM)) seinWeg();
}

/* ---------- Terugknop van de telefoon ---------- */
// Hoe diep je zit: Rooster is 0, de andere drie schermen 1, je naam of code wijzigen komt daar bovenop.
// Een open venster en elke stap van ruilen.js (MR.laag) tellen ook als een stap.
const lagen = [];
function diepte() {
  const s = st.scherm; if (s === 'welkom' || s === 'chef' || (s === 'wie' && !st.ik)) return 0;
  const basis = tab() ? (tab() === 'mijn' ? 0 : 1) : 1 + (vandaan === 'mijn' ? 0 : 1);
  return basis + $$('dialog[open]:not(.dicht)').length + lagen.length;
}
let stap = +(history.state && history.state.stap) || 0, springt = 0;
history.scrollRestoration = 'manual';
function stapBij() {
  if (springt) return; // eerst de vorige sprong afmaken; daarna komen we hier vanzelf terug
  const n = diepte();
  if (n < stap) { const k = n - stap; stap = n; springt = setTimeout(() => { springt = 0; stapBij(); }, 600); history.go(k); return; }
  while (n > stap) history.pushState({ stap: ++stap }, '');
}
addEventListener('popstate', (e) => {
  if (location.hash) return; // een link uit een mail, zie volgLink
  const n = +(e.state && e.state.stap) || 0;
  if (springt) { clearTimeout(springt); springt = 0; stap = n; stapBij(); return; } // dat deed de app zelf
  if (n === stap) return;
  const verder = n > stap; stap = n;
  if (!verder) {
    if ($('dialog[open]')) sluitAlles();
    else if (lagen.length) roep(lagen.pop().terug);
    else if (st.scherm === 'wie' && st.ik) naar(vandaan);
    else if (st.scherm === 'code') codeDicht();
    else if (tab() && tab() !== 'mijn') naar('mijn');
  }
  stapBij();
});
// Een stap dieper in een scherm. De terugknop van de telefoon roept terug() aan. Zelf weggegaan? Roep dan de functie aan die je terugkrijgt.
function laagErbij(terug) {
  const l = { terug }; lagen.push(l); stapBij();
  return () => { const i = lagen.indexOf(l); if (i >= 0) { lagen.splice(i, 1); stapBij(); } };
}

/* ---------- Seintje onderin ---------- */
let seinKlok = 0, seinNr = 0, prullen = [];
const focusThuis = () => (st.scherm === 'rooster' ? $('#wk') : $('main>section:not([hidden]) h1') || document.body).focus({ preventScroll: true });
function seinWeg() {
  const s = $('#seintje'), had = s.contains(document.activeElement), d = $('dialog[open]:not(.dicht)');
  clearTimeout(seinKlok); s.hidden = true; prullen = [];
  if (had) { if (d) $('[data-sluit]', d).focus({ preventScroll: true }); else focusThuis(); }
}
$('#seintje').addEventListener('click', (e) => { if (!e.target.closest('button')) seinWeg(); });
const waarschuw = (tekst) => sein(tekst, 'Oké', null, true); // blijft staan tot je hem wegtikt
function sein(tekst, knop, doe, vast) {
  const s = $('#seintje'), mijnNr = ++seinNr; clearTimeout(seinKlok); prullen = [];
  ($('dialog[open]:not(.dicht)') || document.body).append(s); // ook zichtbaar boven een open venster
  s.replaceChildren(h('span', null, tekst)); s.hidden = false;
  if (knop) { const b = h('button', null, knop); b.onclick = () => { seinWeg(); if (doe) doe(); }; s.append(b); }
  an(s, [{ opacity: 0, transform: 'translateY(24px) scale(.94)' }, NIKS], 460, 0, { easing: VEER });
  if (!vast) seinKlok = setTimeout(() => klaar(an(s, [NIKS, { opacity: 0, transform: 'translateY(12px) scale(.97)' }], 180, 0, { fill: 'none' }), () => { if (mijnNr === seinNr) seinWeg(); }), knop ? 8000 : 5200);
}

/* ---------- Bestanden toevoegen ---------- */
let bezig = false;
function kies() { if (!bezig) $('#bestand').click(); }
function zetBezig(aan) { document.body.classList.toggle('bezig', aan); $('#kiesknop').setAttribute('aria-busy', String(aan)); $('#kiesknop span').textContent = aan ? 'Even lezen...' : 'Kies je roosters'; }
const foutLijst = (l) => h('ul.fouten', null, l.map((f) => h('li', null, h('strong', null, f.bestand), h('span', null, f.tekst))));
async function importeer(bestanden) {
  if (bezig || !bestanden || !bestanden.length || st.scherm === 'chef') return null;
  bezig = true; try { return await voegToe(bestanden); } finally { bezig = false; }
}
// Bestandsnaam en blad noemen een andere week: jij kiest, zodat er nooit stil een goede week wordt overschreven.
async function vraagWeek(w) {
  await sluitAlles();
  return new Promise((ok) => {
    let keus = null; const d = $('#uitslag'), heeft = (x) => !st.voorbeeld && st.weken.some((y) => y.jaar === x.jaar && y.week === x.week);
    const optie = (x, uitleg, geef) => { const b = h('button.knop.licht.vol', null, `Week ${x.week}, ${uitleg}`, heeft(x) && h('small', null, 'Staat er al en wordt dan vervangen')); b.onclick = () => { keus = geef(); sluit(d); }; return b; };
    $('#ut').textContent = 'Welke week is dit?';
    $('#uitinhoud').replaceChildren(h('p', null, h('strong', null, w.bestand)), h('p', null, `De bestandsnaam zegt week ${w.ander.week}, maar in Excel staat week ${w.week}.`),
      optie(w, 'zoals in Excel', () => w), optie(w.ander, 'zoals de bestandsnaam', () => Lezer.verplaats(w, w.ander)), h('button.tekstknop', { 'data-sluit': true }, 'Niet toevoegen'));
    // Een late 'close' van het vorige venster telt niet: dan staat dit venster alweer open.
    const klaarMee = () => { if (d.open) return; d.removeEventListener('close', klaarMee); ok(keus); };
    d.addEventListener('close', klaarMee); openVenster(d);
  });
}
async function voegToe(bestanden) {
  zetBezig(true); $('#fouten').replaceChildren(); seinWeg();
  const leesKlok = setTimeout(() => { if (st.scherm !== 'welkom') sein('Even lezen...', null, null, true); }, 150);
  let uit;
  try { uit = await Lezer.leesBestanden(bestanden); }
  catch (_) { uit = { weken: [], twijfel: [], fouten: [{ bestand: 'Je bestanden', tekst: 'Het lezen lukte niet. Probeer het nog eens.' }] }; }
  clearTimeout(leesKlok); seinWeg(); zetBezig(false);
  const perId = new Map(), fouten = uit.fouten; uit.weken.forEach((w) => perId.set(w.id, w));
  const niet = [];
  for (const t of uit.twijfel) { const w = await vraagWeek(t); if (w) perId.set(w.id, w); else niet.push(t.bestand); }
  const weken = [...perId.values()].map(keurWeek).filter(Boolean).sort(opId);
  if (!weken.length && uit.twijfel.length && !fouten.length) { sein('Er is niets toegevoegd.'); return uit; }
  if (!weken.length) { toonFouten(fouten.length ? fouten : [{ bestand: 'Je keuze', tekst: 'Hier vond ik geen rooster in.' }], 'Dit lukte niet'); return uit; }
  if (st.voorbeeld) Object.assign(st, LEEG());
  const eerste = !st.weken.length, had = new Set(st.weken.map((w) => w.id)), nieuw = weken.filter((w) => !had.has(w.id)).map((w) => w.week), over = weken.filter((w) => had.has(w.id)).map((w) => w.week);
  st.weken.forEach((w) => { const n = weken.find((x) => x.id === w.id); if (n && JSON.stringify(n.dagen) !== JSON.stringify(w.dagen)) houdEerder(w); });
  st.weken = st.weken.filter((w) => !weken.some((x) => x.id === w.id)).concat(weken).sort(opId);
  namenBij(); const gelukt = bewaar();
  if (gelukt && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // vraag de browser de roosters niet zelf op te ruimen
  st.week = eerste ? beginWeek().id : weken[0].id; st.zicht = 'mijn';
  await sluitAlles(); start();
  const zinnen = [nieuw.length && `Week ${lijstje(nieuw)} ${nieuw.length > 1 ? 'zijn' : 'is'} toegevoegd.`, over.length && `Week ${lijstje(over)} stond er al en ${over.length > 1 ? 'zijn' : 'is'} vervangen.`, niet.length && `${lijstje(niet)} ${niet.length > 1 ? 'zijn' : 'is'} niet toegevoegd.`].filter(Boolean).join(' ');
  if (fouten.length) toonFouten(fouten, gelukt ? zinnen : 'Niet bewaard', gelukt ? '' : NIET_BEWAARD); else if (gelukt) sein(zinnen); else waarschuw(NIET_BEWAARD);
  return uit;
}
function toonFouten(l, kop, extra) {
  if (st.scherm === 'welkom') { $('#fouten').replaceChildren(foutLijst(l)); $('#fouten').scrollIntoView({ block: 'center' }); an($('#fouten'), [{ opacity: 0, transform: 'translateY(-6px)' }, NIKS], 260); return; }
  $('#ut').textContent = kop; $('#uitinhoud').replaceChildren(extra ? h('p', null, h('strong', null, extra)) : '', h('p', null, l.length === 1 ? 'Dit bestand kon ik niet gebruiken:' : 'Deze bestanden kon ik niet gebruiken:'), foutLijst(l), h('button.knop.vol', { 'data-sluit': true }, 'Oké'));
  sluitAlles().then(() => openVenster($('#uitslag')));
}
$('#bestand').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; importeer(f); });
let diep = 0; const los = $('#los'), metBestand = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
addEventListener('dragenter', (e) => { if (metBestand(e)) { e.preventDefault(); diep++; los.hidden = false; } });
addEventListener('dragover', (e) => { if (metBestand(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
addEventListener('dragleave', (e) => { if (metBestand(e) && --diep <= 0) { diep = 0; los.hidden = true; } });
addEventListener('drop', (e) => { if (!metBestand(e)) return; e.preventDefault(); diep = 0; los.hidden = true; importeer([...e.dataTransfer.files]); });

/* ---------- Vensters ---------- */
function openVenster(d) { d.classList.remove('dicht'); if (!d.open) d.showModal(); d.scrollTop = 0; stapBij(); }
function sluit(d) {
  return new Promise((ok) => {
    if (!d.open) { ok(); return; }
    const dicht = () => { if (d.open && d.classList.contains('dicht')) { if (d.contains($('#seintje'))) document.body.append($('#seintje')); d.close(); if (document.activeElement === document.body || d.contains(document.activeElement)) focusThuis(); } d.classList.remove('dicht'); d.style.translate = ''; stapBij(); ok(); }; // is de knop van daarnet er niet meer, begin dan bovenaan dit scherm
    d.classList.add('dicht'); if (rust.matches || document.hidden) dicht(); else setTimeout(dicht, 190);
  });
}
const sluitAlles = () => Promise.all($$('dialog[open]').map(sluit));
function koppelVenster(d) {
  d.addEventListener('cancel', (e) => { e.preventDefault(); sluit(d); });
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-sluit]')) { sluit(d); return; }
    if (e.target !== d) return;
    const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) sluit(d);
  });
  // Op de telefoon trek je een venster aan de bovenrand omlaag.
  const kop = $('header', d); let s = null;
  kop.addEventListener('pointerdown', (e) => { if (breed.matches || !e.isPrimary || e.target.closest('button')) return; s = { y: e.clientY, t: e.timeStamp, d: 0, v: 0 }; kop.setPointerCapture(e.pointerId); });
  kop.addEventListener('pointermove', (e) => {
    if (!s) return; const n = Math.max(0, e.clientY - s.y); s.v = (n - s.d) / Math.max(1, e.timeStamp - s.t); s.d = n; s.t = e.timeStamp; d.style.translate = `0 ${n}px`;
  });
  const los = () => { if (!s) return; const { d: n, v } = s; s = null; if (n > 110 || (v > .5 && n > 20)) { sluit(d); return; } d.style.translate = ''; if (n) an(d, [{ translate: `0 ${n}px` }, { translate: '0 0' }], 420, 0, { easing: VEER }); };
  kop.addEventListener('pointerup', los); kop.addEventListener('pointercancel', los);
}
$$('dialog').forEach(koppelVenster);
// Maakt een nieuw venster met een kop en een sluitknop: { venster, inhoud, titel }.
function maakVenster(id, titel) {
  const t = h('h2', { id: id + '-t' }, titel), inhoud = h('div.inhoud', { id: id + '-in' });
  const d = h('dialog.blad-op', { id, 'aria-labelledby': id + '-t' }, h('header', null, t, h('button.rond', { 'data-sluit': true, 'aria-label': 'Sluiten' }, icoon('kruis'))), inhoud);
  document.body.append(d); koppelVenster(d); return { venster: d, inhoud, titel: t };
}
function vulKiezer() {
  const nu = nuWeek(), jaren = new Set(W.map((w) => w.jaar)).size > 1;
  $('#klijst').replaceChildren(...W.map((w) => { const hier = w.id === st.week, dagen = w.dagen.map(mijn), dienst = dagen.some((ds) => ds.some((d) => d.status === 'werk' || vaag(d)));
    return h('li', null, h('button', { klas: hier ? 'om' : '', 'data-week': w.id, 'aria-current': hier ? 'true' : null }, h('b', null, w.week),
      h('span', null, h('strong', null, kortBereik(w, jaren)), h('small', null, (w === nu ? 'Deze week · ' : '') + (dienst ? uren(weekMinuten(w)) + ' uur' : w === nu ? 'geen dienst' : 'Geen dienst'))),
      h('span.mini', { 'aria-hidden': 'true' }, dagen.map((ds) => h('i', { klas: ds.some((d) => d.status === 'werk' || vaag(d)) ? 'w' : ds.some(VRIJ) ? 'v' : '' }))))); }));
}
function weekKiezer() {
  vulKiezer(); openVenster($('#kies'));
  const c = $('#klijst [aria-current]'); if (c) { c.focus({ preventScroll: true }); c.scrollIntoView({ block: 'nearest' }); }
}
$('#klijst').addEventListener('click', (e) => { const b = e.target.closest('[data-week]'); if (b) sluit($('#kies')).then(() => naarWeek(b.dataset.week)); });

/* ---------- Instellingen ---------- */
function wekenVak(open) {
  const week = (w) => h('li', null, h('div', null, h('span', null, h('strong', null, 'Week ' + w.week), h('small', null, bereik(w, true)), h('small.bst', null, w.ontvangen ? 'Gemaild op ' + new Date(w.ontvangen).getDate() + ' ' + MND[new Date(w.ontvangen).getMonth()] : w.bestand)), h('button.tekstknop', { 'data-wegweek': w.id, 'aria-label': 'Verwijder week ' + w.week }, 'Verwijder')),
    w.meldingen.length > 0 && h('details', { open: open.includes(w.id), 'data-week': w.id }, h('summary', null, w.meldingen.length === 1 ? '1 ding om te checken' : w.meldingen.length + ' dingen om te checken'),
      h('ul', null, w.meldingen.map((m) => { const d = w.dagen.find((x) => x.datum === m.datum); return h('li', null, d && h('strong', null, dagTitel(d) + ': '), m.tekst); }))));
  return [h('h2', null, 'Je weken'), st.voorbeeld ? h('p.stil', null, 'Je bekijkt nu het voorbeeld met verzonnen namen.') : h('ul.weken', null, st.weken.map(week)),
    !st.voorbeeld && weggehaald() && h('button.tekstknop.blok-op', { 'data-doe': 'haalterug' }, 'Haal verwijderde weken terug'),
    !metMail ? h('button.knop.vol', { 'data-doe': 'kies' }, st.voorbeeld ? 'Kies je eigen roosters' : 'Roosters toevoegen') : st.voorbeeld ? mail && !mail.stuk ? h('button.knop.vol', { 'data-doe': 'stopvoorbeeld' }, 'Naar mijn rooster') : h('button.knop.vol', { 'data-doe': 'code' }, 'Vul de app-code in') : h('button.tekstknop.dun', { 'data-doe': 'kies' }, 'Excel-bestand toevoegen')].filter(Boolean);
}
function instellingen(openWeek) {
  const thema = h('fieldset.keusvak', null, h('legend', null, 'Kleur'), h('div.keus', null, h('i'), [['licht', 'Licht'], ['donker', 'Donker'], ['telefoon', breed.matches ? 'Zoals computer' : 'Zoals telefoon']].map(([k, t]) => h('label', null, h('input.sr', { type: 'radio', name: 'kleur', value: k, checked: Thema.keuze() === k }), h('span', null, t)))));
  const ruil = h('div', { id: 'inst-ruil' });
  $('#instinhoud').replaceChildren(
    h('div', null,
      h('section.vakje.kaart', { id: 'ikvak' }, h('div.rijtje', null, h('span', null, h('small', null, 'Jij bent'), h('strong.groot', null, ikNaam())), !naamVast || st.voorbeeld ? h('button.tekstknop', { 'data-doe': 'wissel' }, 'Wijzig') : h('button.tekstknop', { 'data-doe': 'uitlog' }, 'Uitloggen'))),
      ruil,
      h('section.vakje.kaart', null, h('label.rijtje', null, h('span', null, h('strong', null, 'Pauze eraf halen'), h('small', null, 'Een half uur, als je langer dan 5,5 uur werkt')), h('input.schuif', { type: 'checkbox', role: 'switch', id: 'pauze', checked: st.pauze })), thema)),
    h('div', null,
      metMail && !st.voorbeeld ? h('section.vakje.kaart', { id: 'mailvak' }, mailVak()) : '',
      h('section.vakje.kaart', { id: 'wekenvak' }, wekenVak([openWeek])),
      h('section.vakje.kaart.wis', { id: 'wis' }, h('button.tekstknop', { 'data-doe': 'wis' }, st.voorbeeld ? 'Stop het voorbeeld' : 'Alles wissen')),
      h('p.stil', null, metMail ? PRIVE : 'Alles blijft op dit apparaat. Er wordt niets verstuurd.')));
  meld('inst', ruil);
}
function openInst(week) {
  if (!vraag) melding = '';
  if (tab() === 'inst') instellingen(week); else { naar('inst'); if (week) instellingen(week); }
  const d = $('#instinhoud details[open]'); if (d) d.scrollIntoView({ block: 'center' });
}
function wegWeek(id) {
  const w = st.weken.find((x) => x.id === id); if (!w) return;
  melding = ''; // die kan over deze week gaan
  const was = prullen.length ? prullen.was : st.week, l = Object.assign(prullen.concat(w), { was }); // kort na elkaar verwijderd: samen terug te zetten
  const ververs = () => { namenBij(); return bewaar(); };
  st.weken = st.weken.filter((x) => x !== w); const gelukt = ververs();
  const terug = () => {
    st.weken = st.weken.concat(l.filter((x) => !st.weken.some((y) => y.id === x.id))).sort(opId); st.week = was; const ok = ververs();
    if (st.scherm === 'inst') { instellingen(); $(`[data-wegweek="${id}"]`).focus({ preventScroll: true }); } else { start(); $('#wk').focus({ preventScroll: true }); }
    if (!ok) waarschuw(NIET_BEWAARD);
  };
  const meldWeg = () => { if (!gelukt) { waarschuw(NIET_BEWAARD); return; } sein(l.length > 1 ? `${l.length} weken zijn verwijderd.` : `Week ${w.week} is verwijderd.`, 'Zet terug', terug); prullen = l; };
  if (!st.weken.length) { start(); meldWeg(); return; }
  instellingen(); ($('#instinhoud [data-wegweek]') || $('#instellingen h1')).focus({ preventScroll: true }); meldWeg();
}
// Haalt alle roosters en je naam weg, ook uit de pagina zelf. Met "alles" ook je instellingen. Alleen na het voorbeeld blijft je code staan.
function wisAlles(alles, houdCode) {
  let ok = true; Object.assign(st, LEEG()); if (alles || !houdCode) { vergeetMail(); try { localStorage.removeItem(MAIL); } catch (_) { ok = false; } meld('wis'); } else stopVraag();
  if (alles) { st.pauze = true; try { localStorage.removeItem(SLEUTEL); localStorage.removeItem(Thema.SLEUTEL); } catch (_) { ok = false; } Thema.herlees(); } else ok = bewaar() && ok;
  maakLeeg(); return ok;
}
const LEEG = () => ({ weken: [], ik: null, voorbeeld: false, wissels: [], eerder: {}, week: null, zicht: 'mijn', modus: 'dag', dag: null, open: null });
function maakLeeg() {
  Object.assign(st, LEEG()); proefWissels = []; namenBij(); sleutels.clear(); seinWeg(); blad = null; aantalBij(0); vandaan = 'mijn'; $('#balk').style.removeProperty('--k');
  ['fouten', 'wnr', 'vlak', 'strook', 'namen', 'klijst', 'instinhoud', 'uitinhoud', 'ut', 'data', 'totaal', 'seintje'].forEach((n) => $('#' + n).replaceChildren());
}
$('#instellingen').addEventListener('change', (e) => {
  if (e.target.id === 'pauze') { st.pauze = e.target.checked; if (!bewaar()) waarschuw(NIET_BEWAARD); }
  if (e.target.name === 'kleur') kleur(() => Thema.zet(e.target.value), e.target.parentElement);
});

/* ---------- Licht en donker ---------- */
function kleur(zet, bron) {
  if (rust.matches || !document.startViewTransition || document.hidden) { zet(); return; }
  const voor = Thema.isDonker(), r = bron.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, ver = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const v = document.startViewTransition(zet); // het nieuwe licht loopt vanaf de knop over het scherm
  v.ready.then(() => { if (voor !== Thema.isDonker()) document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${ver}px at ${x}px ${y}px)`] }, { duration: 560, easing: 'cubic-bezier(.5,0,.15,1)', pseudoElement: '::view-transition-new(root)' }); }).catch(() => {});
  v.finished.catch(() => {});
}
Thema.wijzig = () => { const d = Thema.isDonker(); $$('[data-thema]').forEach((b) => { b.setAttribute('aria-checked', String(d)); $('use', b).setAttribute('href', d ? '#i-zon' : '#i-maan'); }); };
Thema.toepassen();

/* ---------- Knoppen ---------- */
const DOE = {
  kies,
  opnieuw() { wisAlles(false, st.voorbeeld); start(); kijk(); focusThuis(); },
  voorbeeld() { stopVraag(); seinWeg(); Object.assign(st, LEEG(), { voorbeeld: true, weken: maakVoorbeeld().map(keurWeek) }); namenBij(); bewaar(); start(); },
  wieterug() { naar(vandaan); },
  code() { sluitAlles().then(toonCode); },
  codeterug() { codeDicht(); },
  nukijk() { if (st.scherm !== 'inst') { sein('Even kijken...', null, null, true); wachtSein = seinNr; } kijk({ hard: true }); },
  opnieuwkijken() { kijk({ hard: true, alles: true }); },
  haalterug() { seinWeg(); for (const k in mail.gezien) if (!st.weken.some((w) => w.id === mail.gezien[k].replace('?', ''))) delete mail.gezien[k]; mail.versie = null; kijk({ hard: true }); },
  wissel() { toonWie(); },
  uitlog() { meld('uitlog', $('#ikvak .rijtje')); }, // zie ruilen.js
  meldingen() { openInst(st.week); },
  gezien() {
    const k = $('.anders', blad), zet = () => { st.eerder = {}; if (!bewaar()) waarschuw(NIET_BEWAARD); if (st.scherm === 'rooster') teken(); $('#wk').focus({ preventScroll: true }); };
    klaar(an(k, [NIKS, { opacity: 0, transform: 'scale(.96)' }], 180, 0, { fill: 'both' }), zet);
  },
  stopvoorbeeld() { sluitAlles().then(() => { wisAlles(false, true); start(); kijk(); focusThuis(); }); },
  wis() {
    if (st.voorbeeld) { DOE.stopvoorbeeld(); return; }
    $('#wis').replaceChildren(h('p', null, h('strong', null, 'Zeker weten? '), metMail ? `Al je weken, je naam, je ${naamVast ? 'codes' : 'code'} en je instellingen gaan weg. Daarna heb je de app-code ${naamVast ? 'en je eigen code ' : ''}weer nodig.` : 'Al je weken, je naam en je instellingen gaan weg. Je Excel-bestanden blijven staan.'),
      h('div', null, h('button.knop', { 'data-doe': 'wisja' }, 'Ja, wis alles'), h('button.knop.licht', { 'data-doe': 'wisnee' }, 'Nee')));
    $('#wis .licht').focus(); $('#wis').scrollIntoView({ block: 'nearest' });
  },
  wisnee() { instellingen(); $('#wis button').focus(); },
  wisja() { const ok = wisAlles(true); start(); sein(ok ? 'Alles is gewist.' : 'Wissen lukte niet. De opslag van je browser staat uit.'); focusThuis(); }
};
function kiesNaam(naam) { st.ik = naam; st.eerder = {}; doorgeven(); return bewaar(); }
document.addEventListener('click', (e) => {
  if (performance.now() < negeerTik && vlak.contains(e.target)) return;
  const zoek = (s) => e.target.closest(s); let b;
  if ((b = zoek('[data-doe]'))) DOE[b.dataset.doe]();
  else if ((b = zoek('[data-thema]'))) kleur(() => Thema.zet(Thema.isDonker() ? 'licht' : 'donker'), b);
  else if ((b = zoek('[data-wegweek]'))) wegWeek(b.dataset.wegweek);
  else if ((b = zoek('[data-naam]'))) { const ok = kiesNaam(b.dataset.naam); st.zicht = 'mijn'; start(); $('#wk').focus({ preventScroll: true }); if (!ok) waarschuw(NIET_BEWAARD); }
  else if ((b = zoek('[data-ruil]'))) { const [datum, begin, eind, afdeling] = b.dataset.ruil.split('|'); if (!meld('ruil', { datum, begin: +begin, eind: +eind, afdeling })) naar('ruilen'); }
  else if ((b = zoek('[data-naar]'))) naarDag(b.dataset.naar);
  else if ((b = zoek('.rij'))) openDag(+b.dataset.i);
  else if ((b = zoek('[data-dag]'))) { const d = +b.dataset.dag; zetModus('dag', d); $(`#strook [data-dag="${d}"]`).focus({ preventScroll: true }); }
  else if ((b = zoek('[data-modus]'))) zetModus(b.dataset.modus);
  else if ((b = zoek('[data-v]'))) naar(b.dataset.v);
});
$('#wk').onclick = weekKiezer;
$('#vorige').onclick = () => buurWeek(-1); $('#volgende').onclick = () => buurWeek(1);
$('#vandaag').onclick = () => { const n = nuWeek(); if (!n) return; if (n.id !== st.week) naarWeek(n.id); else zetModus('dag', dagNu(n)); };
addEventListener('keydown', (e) => {
  if (st.scherm !== 'rooster' || $('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'ArrowLeft') stapje(-1); else if (e.key === 'ArrowRight') stapje(1);
});

/* ---------- Bijblijven ---------- */
const herteken = () => { if (st.scherm === 'rooster') teken(); else if (st.scherm === 'inst') instellingen(); };
breed.addEventListener('change', () => { st.open = null; if (tab()) herteken(); });
const kopMaat = () => { if (st.scherm === 'rooster') document.documentElement.style.setProperty('--kop', kopH() + 'px'); };
new ResizeObserver(kopMaat).observe($('#kop'), { box: 'border-box' }); // ook als alleen de ruimte om de tekst verandert
addEventListener('resize', () => { kopMaat(); tabelVorm(); if (st.scherm === 'rooster' && !(sleep && sleep.los)) $('#data').textContent = kopDatum(W[plek()]); });
// Kom je met het toetsenbord op een regel achter de kop of de balk, schuif hem dan in beeld.
$('#app').addEventListener('focusin', (e) => requestAnimationFrame(() => {
  const t = e.target; if (t !== document.activeElement || !t.matches(':focus-visible') || t.closest('.kop,.kolommen,thead,.paneel')) return;
  const r = t.getBoundingClientRect(), k = $('.kolommen', blad || document), boven = kopH() + (k && st.scherm === 'rooster' ? k.offsetHeight : 0), onder = balkTop();
  if (r.bottom > onder - 8) scrollBy(0, r.bottom - onder + 16); else if (r.top < boven) scrollBy(0, r.top - boven - 12);
}));
const plakBij = () => $$('.kop').forEach((k) => k.classList.toggle('plak', scrollY > 6));
addEventListener('scroll', plakBij, { passive: true });
let dagToen = vandaag();
function klokBij() { // elke minuut: is er een nieuw rooster, een nieuwe dag, of "nog 2 uur" en het streepje voor nu bijwerken
  if (document.hidden) return; kijkWeer();
  const nieuweDag = dagToen !== vandaag();
  if (nieuweDag) { // ook op een ander scherm, anders zie je bij Rooster en Team straks nog de week van toen
    const w = W[plek()], was = w ? w.dagen.findIndex((d) => d.datum === dagToen) : -1; dagToen = vandaag();
    if (was >= 0) { st.week = beginWeek().id; if (st.zicht === 'team' && st.modus === 'dag' && (st.dag === was || st.week !== w.id)) st.dag = eersteDag(W[plek()]); }
    st.open = null;
  }
  meld('klok');
  if (st.scherm !== 'rooster') return;
  if (nieuweDag) { $('#wnr').replaceChildren(); herteken(); cijfer(0); return; }
  const oud = $('.held', blad), nieuw = oud && volgendeKaart(), n = nuKlok().minuut;
  if (oud && (!nieuw || nieuw.outerHTML !== oud.outerHTML)) { const f = oud === document.activeElement; oud.replaceWith(nieuw || h('span')); if (f) (nieuw || $('#wk')).focus({ preventScroll: true }); }
  $$('.baan .nu', blad).forEach((s) => { s.style.left = pos(n) + '%'; s.hidden = n > B; });
}
document.addEventListener('visibilitychange', klokBij); setInterval(klokBij, 60000);
// Zelfde app open in een ander tabblad: neem de wijziging over.
addEventListener('storage', (e) => {
  if (e.key === Thema.SLEUTEL || e.key === null) Thema.herlees();
  if (st.scherm === 'chef') return;
  if (e.key === MAIL) { const was = mail && mail.code, stuk = mail && mail.stuk; laadMail(); if ((mail && mail.code) !== was) stopVraag(); if (st.scherm === 'welkom' ? (mail && mail.code) !== was || (mail && mail.stuk) !== stuk : false) start(); else bezigBij(); doorgeven(); return; }
  if (e.key === SLEUTEL) { // alleen andere weken of pauze: rustig bijwerken, niets sluiten of verschuiven
    const { ik, voorbeeld, scherm } = st, code = mail && mail.code; laad(); if ((mail && mail.code) !== code || st.voorbeeld) stopVraag();
    if (st.weken.length && ik === st.ik && voorbeeld === st.voorbeeld && scherm !== 'welkom') { const p = $('#pauze'); if (p) p.checked = st.pauze; stilBij(true); return; }
    $$('dialog[open]').forEach((d) => d.close()); $('#wnr').replaceChildren(); if (!st.weken.length) maakLeeg(); start(); return;
  }
  if (e.key === null) { stopVraag(); laad(); $$('dialog[open]').forEach((d) => d.close()); $('#wnr').replaceChildren(); if (!st.weken.length) { maakLeeg(); meld('wis'); } start(); }
});

/* ---------- Ruilen: wat ruilen.js van deze app mag gebruiken ---------- */
function aantalBij(n) { const b = $('#ruilaantal'); b.hidden = !n; b.replaceChildren(...(n ? [String(n), sr(n === 1 ? ' ding wacht op jou' : ' dingen wachten op jou')] : [])); }
window.MR = {
  h, $, $$, icoon, tijd, uren, van, dagTitel, datumTekst, lijstje, merk, afdLabel, nuKlok, minuten,
  an, klaar, binnen, trekBalken, VEER, EASE, rust, breed,
  openVenster, sluit, sluitAlles, maakVenster, laag: laagErbij, sein, waarschuw, NIET_BEWAARD,
  st, weken: () => W, ruweWeken: () => st.weken, ik: () => st.ik, losse: () => losse, wissels,
  toonNaam, sleutel, isIk, zoekEigen, namen: () => [...mensen.values()].map((p) => p.naam).sort((a, b) => a.localeCompare(b, 'nl')),
  magRuilen, roepHulp, naar, naarDag, scherm: () => st.scherm, herteken, op, aantal: aantalBij,
  // Na het inloggen ligt vast wie je bent. null = weer zelf te kiezen (je naam blijft staan).
  zetIk(naam) { naamVast = naam || ''; const zelfde = !naam || isIk(naam); if (!zelfde) { kiesNaam(toonNaam(naam)); if (st.scherm === 'rooster') teken(); } if (st.scherm === 'inst') instellingen(); return zelfde || bewaar(); },
  naamLigtVast(naam) { naamVast = naam || ''; },
  // De code van de app, voor het bericht waarmee de eigenaar een collega uitnodigt. Gaat alleen mee als hij dat zelf deelt.
  appCode: () => mail && !mail.stuk ? mail.code : '',
  // Alleen in het voorbeeld: verzonnen goedgekeurde ruilen, worden niet bewaard. Echte ruilen komen vanzelf mee met elk antwoord van het hulpje.
  zetProefWissels(l) { if (!st.voorbeeld) return; proefWissels = keurWissels(l); namenBij(); if (st.scherm === 'rooster') teken(); }
};

/* ---------- Beginnen ---------- */
// Links uit de mail: #ruilen, en voor de chef #chef=id.bewijs.goed. Wat erin staat verdwijnt meteen uit de adresbalk;
// voor de chef onthoudt alleen dit tabblad het, zodat vernieuwen gewoon werkt.
function leesLink() {
  const m = /^#(ruilen|chef=([^.]+)\.(.+)\.(goed|nee))$/.exec(location.hash), kaal = location.pathname + location.search;
  if (m) history.replaceState(m[2] ? { chef: { id: m[2], bewijs: m[3], keus: m[4] } } : { stap }, '', kaal);
  else if (location.hash) history.replaceState(history.state, '', kaal);
  return m && !m[2] ? 'ruilen' : null;
}
addEventListener('hashchange', () => {
  if (!location.hash) return;
  if (st.scherm === 'chef' || /^#chef=/.test(location.hash)) { location.reload(); return; } // helemaal opnieuw, dan loopt er niets door elkaar
  const l = leesLink();
  if (l && tab()) naar(l); else if (l) straks = l;
});
const vers = /^#chef=/.test(location.hash), soort = performance.getEntriesByType('navigation')[0];
straks = leesLink();
// Vernieuwen of terug: weer de vraag aan de chef. Typt iemand gewoon het adres van de app in, dan is het weer de app.
const chef = history.state && history.state.chef && (vers || !soort || soort.type !== 'navigate') ? history.state.chef : null;
if (!chef && history.state && history.state.chef) history.replaceState({ stap }, '');
if (chef) {
  $('#chef').replaceChildren(h('header.kop', null, h('h1', { tabindex: '-1' }, 'Ruil'), h('button.rond.glas', { 'data-thema': true, role: 'switch', 'aria-label': 'Donker scherm' }, icoon('maan'))),
    h('div', { id: 'chefinhoud' }, h('section.kaart.straks', null, h('h2', null, 'Even laden...'))));
  Thema.wijzig(); toon('chef'); meld('chef', chef);
  addEventListener('load', () => { if (!luisteraars.chef) $('#chefinhoud').replaceChildren(h('div.kaart.straks', null, h('h2', null, 'Deze pagina laadt niet goed'), h('p', null, 'Open de link in de mail nog een keer.'))); });
} else {
  const klacht = laad();
  start();
  if (klacht) waarschuw(klacht);
  kijk();
}
window.MijnRooster = { importeer }; // zelfde weg als de bestandskiezer, handig om te testen
if (!chef && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) addEventListener('load', () => navigator.serviceWorker.register('sw.js').then((reg) => {
  // Alles op dit scherm is geladen, dus een nieuwe versie mag klaarstaan voor de volgende keer.
  const neem = () => { if (reg.waiting) reg.waiting.postMessage('neem over'); };
  neem(); reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', neem); });
}).catch(() => {}));
})();
