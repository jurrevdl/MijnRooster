// MijnRooster: schermen, bewaren en beweging. Het lezen van Excel zit in lezer.js.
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
const smal = matchMedia('(max-width:299px)'), krap = matchMedia('(max-width:359px)'), laag = matchMedia('(max-height:480px) and (max-width:1039px)');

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
function icoon(naam, maat) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  s.setAttribute('width', maat); s.setAttribute('height', maat); s.setAttribute('aria-hidden', 'true');
  u.setAttribute('href', '#i-' + naam); s.append(u); return s;
}
const p2 = (n) => String(n).padStart(2, '0');
const tijd = (m) => p2(Math.floor(m / 60)) + ':' + p2(m % 60);
const van = (d) => h('span.c', null, tijd(d.begin), h('b', null, '–'), tijd(d.eind));
const uren = (m) => String(Math.round(m / 60 * 100) / 100).replace('.', ',');
const nr = (s) => +s.slice(8), mnd = (s) => MND[+s.slice(5, 7) - 1];
const vandaag = () => { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const lijstje = (l) => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' en ' + l[l.length - 1];
function bereik(w, metJaar) {
  const a = w.dagen[0].datum, b = w.dagen[6].datum, zelfde = mnd(a) === mnd(b);
  return nr(a) + (zelfde ? '' : ' ' + mnd(a)) + ' t/m ' + nr(b) + ' ' + mnd(b) + (metJaar ? ' ' + b.slice(0, 4) : '');
}
const kortBereik = (w, metJaar) => { const f = (s) => nr(s) + ' ' + (mnd(s) === 'maart' ? 'mrt' : mnd(s).slice(0, 3)); return f(w.dagen[0].datum) + ' t/m ' + f(w.dagen[6].datum) + (metJaar ? ' ' + w.dagen[6].datum.slice(0, 4) : ''); };
const kopDatum = (w) => krap.matches ? kortBereik(w) : bereik(w, breed.matches);
const dagTitel = (dag, i) => `${DAG[i]} ${nr(dag.datum)} ${mnd(dag.datum)}`;
const merk = (a) => h('i.mk', { 'data-afd': a, 'aria-hidden': 'true' });
const afdLabel = (a) => h('span.af', null, merk(a), a);
const sr = (t) => h('span.sr', null, t);

/* ---------- Bewaren ---------- */
const SLEUTEL = 'mijnrooster.v1';
const st = { weken: [], ik: null, pauze: true, voorbeeld: false,   // wordt bewaard
  week: null, zicht: 'mijn', modus: 'week', dag: null, open: null, scherm: '' }; // alleen nu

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
const opId = (a, b) => a.id < b.id ? -1 : 1;
function laad() {
  let ruw = null, klacht = '';
  try { ruw = localStorage.getItem(SLEUTEL); } catch (_) { return ''; }
  Object.assign(st, { weken: [], ik: null, pauze: true, voorbeeld: false });
  if (ruw) {
    try {
      const d = JSON.parse(ruw);
      if (!d || typeof d !== 'object') throw 0;
      const lijst = Array.isArray(d.weken) ? d.weken : [], goed = lijst.map((w) => { try { return keurWeek(w); } catch (_) { return null; } }).filter(Boolean);
      if (goed.length < lijst.length || !Array.isArray(d.weken)) {
        const nrs = lijst.map((w) => /^\d{4}-W(\d{2})$/.exec(w && w.id)).filter((m) => m && !goed.some((g) => g.id === m[0])).map((m) => +m[1]);
        klacht = nrs.length && nrs.length === lijst.length - goed.length ? `Week ${lijstje(nrs)} was beschadigd. Voeg ${nrs.length > 1 ? 'die roosters' : 'dat rooster'} opnieuw toe.`
          : 'Een deel van je bewaarde roosters was beschadigd. Kijk welke week mist en voeg die opnieuw toe.';
      }
      st.voorbeeld = d.voorbeeld === true;
      st.weken = st.voorbeeld ? maakVoorbeeld().map(keurWeek) : goed.sort(opId);
      st.ik = tekst(d.ik, 80) || null; st.pauze = d.pauze !== false;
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
  try {
    localStorage.setItem(SLEUTEL, JSON.stringify({ versie: 1, ik: st.ik, pauze: st.pauze, voorbeeld: st.voorbeeld, weken: st.voorbeeld ? [] : st.weken }));
    return true;
  } catch (_) { return false; }
}
const NIET_BEWAARD = 'Dit kan ik niet bewaren: de opslag is vol of staat uit. Als je de app sluit, is deze wijziging weg.';

/* ---------- Namen en diensten ---------- */
const sleutels = new Map();
const sleutel = (n) => { let s = sleutels.get(n); if (s === undefined) sleutels.set(n, s = Lezer.naamSleutel(n)); return s; };
let mensen = new Map(), A = 480, B = 1200;
// Telt per persoon hoe de naam gespeld is en op welke afdeling die staat.
function namenBij() {
  mensen = new Map(); A = 480; B = 1200;
  st.weken.forEach((w) => w.dagen.forEach((dag) => dag.diensten.forEach((d) => {
    const k = sleutel(d.naam); let p = mensen.get(k);
    if (!p) mensen.set(k, p = { spelling: new Map(), afd: new Map() });
    p.spelling.set(d.naam, (p.spelling.get(d.naam) || 0) + 1);
    p.afd.set(d.afdeling, (p.afd.get(d.afdeling) || 0) + (d.status === 'werk' ? 100 : 1));
    if (d.status === 'werk') { A = Math.min(A, Math.floor(d.begin / 60) * 60); B = Math.max(B, Math.ceil(d.eind / 60) * 60); }
  })));
  const top = (m) => [...m].reduce((a, b) => b[1] > a[1] ? b : a)[0];
  mensen.forEach((p) => { p.naam = top(p.spelling); p.afdeling = top(p.afd); });
}
const toonNaam = (n) => (mensen.get(sleutel(n)) || { naam: n }).naam;
const ikNaam = () => toonNaam(st.ik || '');
const isIk = (n) => !!st.ik && sleutel(n) === sleutel(st.ik);
const mijnAfd = () => { const p = mensen.get(sleutel(st.ik || '')); return p ? [p.afdeling] : []; };
const mijn = (dag) => dag.diensten.filter((d) => isIk(d.naam)).sort((a, b) => (a.begin === null ? 9999 : a.begin) - (b.begin === null ? 9999 : b.begin));
const werkt = (l) => l.filter((d) => d.status === 'werk');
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
const noten = (ds) => [...new Set(ds.map((d) => d.notitie).filter(Boolean))].concat(ookVrij(ds) ? 'Staat in Excel ook als vrij' : []);
// Klein hoekje in een vak: er staat een notitie bij, te lezen in de dag zelf.
const hoekje = (n) => n.length > 0 && [h('i.hk', { 'aria-hidden': 'true' }), sr('. ' + n.join('. '))];

/* ---------- Weken ---------- */
const plek = () => Math.max(0, st.weken.findIndex((w) => w.id === st.week));
const nuWeek = () => st.weken.find((w) => w.dagen.some((d) => d.datum === vandaag()));
// Deze week, anders de eerstvolgende, anders de laatste.
const beginWeek = () => { const v = vandaag(); return nuWeek() || st.weken.find((w) => w.dagen[0].datum > v) || st.weken[st.weken.length - 1]; };
const dagNu = (w) => w.dagen.findIndex((d) => d.datum === vandaag());
// Zonder deze seintjes zie je oude tijden zo voor die van nu aan.
const tip = (w) => {
  if (nuWeek()) return null;
  const goed = mail && !mail.stuk, kapot = goed && mail.fouten.length > 0;
  return h('div.tip', null, h('p', null, `Week ${w.week} ${w.dagen[6].datum < vandaag() ? 'is al voorbij' : 'moet nog komen'}. Het rooster van deze week staat er nog niet in.${kapot ? ' Er is wel een bestand gemaild dat ik niet kan lezen.' : goed ? ' Zodra het gemaild is, zie je het hier.' : ''}`),
    kapot ? h('button.tekstknop', { 'data-doe': 'meldingen' }, 'Bekijk het') : mail ? goed && h('button.tekstknop', { 'data-doe': 'nukijk' }, 'Nu kijken') : metMail ? h('button.tekstknop', { 'data-doe': 'code' }, 'Vul je code in') : h('button.tekstknop', { 'data-doe': 'kies' }, 'Rooster toevoegen'));
};
// Verandert er iets aan het ophalen, dan verandert alleen dit seintje mee. De rest blijft op zijn plek.
function tipBij() {
  const t = blad && st.scherm === 'rooster' && st.weken.length && $('.tip', blad), n = t && tip(st.weken[plek()]); if (!n || n.textContent === t.textContent) return;
  const f = t.contains(document.activeElement), hoog = t.offsetHeight; t.replaceWith(n);
  if (scrollY > 0) scrollBy(0, n.offsetHeight - hoog);
  if (f) ($('button', n) || $('#wk')).focus({ preventScroll: true });
}
function eersteDag(w) { const n = dagNu(w); if (n >= 0) return n; const k = w.dagen.findIndex((d) => werkt(mijn(d)).length); return Math.max(0, k); }

/* ---------- Tijdbalken ---------- */
const pos = (m) => (m - A) / (B - A) * 100;
const baan = (ds, extra) => h('span.baan', { 'aria-hidden': 'true' }, werkt(ds).map((d) => h('i', { stijl: { left: pos(d.begin).toFixed(2) + '%', width: (pos(d.eind) - pos(d.begin)).toFixed(2) + '%' } })), extra);
function liniaal() {
  const l = h('div.liniaal', { 'aria-hidden': 'true' });
  for (let m = A; m <= B; m += 60) {
    const g = m === A || m === B || (m % 240 === 0 && B - m >= 180 && m - A >= 60);
    l.append(h('i', { klas: g ? 'g' : '', stijl: { left: pos(m) + '%' } }));
    if (g) l.append(h('span', { stijl: { left: pos(m) + '%' } }, m / 60 + (m === B ? ' uur' : '')));
  }
  return l;
}

/* ---------- Mijn rooster ---------- */
function rij(dag, i) {
  const ds = mijn(dag), werk = werkt(ds), nu = dag.datum === vandaag(), open = st.open === i, afds = [...new Set((werk.length ? werk : ds).map((d) => d.afdeling))];
  const vrij = !werk.length && ds.some(VRIJ), los = ds.find(vaag), meer = werk.length > 1 && afds.length > 1;
  const wat = meer ? werk.map((d) => h('span.dl', null, afdLabel(d.afdeling), van(d))) : werk.length ? werk.map(van) : vrij ? h('span.c.vrij', null, 'Vrij') : h('span.leeg', null, los ? zonderTijd(los) : 'Niet ingepland');
  const n = new Date(), nm = n.getHours() * 60 + n.getMinutes();
  const klein = noten(ds);
  return h('button.rij', { klas: (nu ? 'om ' : '') + (open ? 'open' : '') + (werk.length > 1 ? ' dubbel' : '') + (meer ? ' meer' : ''), 'data-i': i, 'aria-expanded': String(open), 'aria-controls': breed.matches ? 'paneel' : null },
    h('span.rg', null,
      h('span.c.dt.t', null, nr(dag.datum)),
      h('span.t', null, h('span.wd', null, nu ? (werk.length > 1 || (!werk.length && !vrij && !breed.matches) ? 'Vandaag' : 'Vandaag, ' + DAG[i].toLowerCase()) : DAG[i], icoon(breed.matches ? 'rechts' : 'neer', 13)),
        !meer && h('span.afs', null, (afds.length ? afds : mijnAfd()).map(afdLabel))),
      h('span.tijd.t', null, wat, werk.length ? h('span.uur', null, uren(minuten(ds)) + ' uur') : null),
      dag.opmerking && h('span.nota.t', null, dag.opmerking),
      klein.map((x) => h('span.klein.t', null, x)),
      werk.length > 0 && baan(ds, nu && nm >= A && nm <= B ? h('b.nu', { stijl: { left: pos(nm) + '%' } }) : null)));
}
// "Jij werkt van 13:00 tot 20:00. Dat is 6,5 uur."
function zin(dag) {
  const ds = mijn(dag), bl = blokken(ds), uit = h('div.zin');
  if (bl.length) {
    const bruto = bl.reduce((s, [a, b]) => s + b - a, 0), p = bl.filter(([a, b]) => metPauze(b - a)).length;
    uit.append(h('p', null, h('span', null, `Jij werkt ${lijstje(bl.map(([a, b]) => `van ${tijd(a)} tot ${tijd(b)}`))}.`), ' ', h('span', null, `${bl.length > 1 ? 'Samen is dat' : 'Dat is'} ${uren(minuten(ds))} uur.`)));
    if (p) uit.append(h('p.stil', null, `${uren(bruto)} uur min ${p === 1 ? 'een half uur' : p === 2 ? 'twee keer een half uur' : uren(p * 30) + ' uur'} pauze`));
    if (ds.some((d) => d.afwijkend)) uit.append(h('p.stil', null, 'Je tijd is geel gemaakt in Excel.'));
  } else {
    const los = ds.some(vaag);
    uit.append(h('p', null, ds.some(VRIJ) ? 'Jij bent vrij.' : los ? 'Jij staat op het rooster, maar je tijden zijn niet compleet.' : 'Jij bent niet ingepland.'));
  }
  noten(ds).forEach((x) => uit.append(h('p.stil', null, x)));
  return uit;
}
function telling(dag) {
  const w = new Set(werkt(dag.diensten).map((d) => sleutel(d.naam))).size, v = new Set(dag.diensten.filter((d) => d.status === 'vrij').map((d) => sleutel(d.naam))).size;
  return h('p.telling', null, `${w || 'Niemand'} aan het werk, ${v || 'niemand'} vrij`);
}
// Iedereen op een dag, per afdeling, met vrije dagen onderaan.
function dagLijst(dag) {
  const uit = h('div.dag'), naam = (d) => h('span.n', null, toonNaam(d.naam), isIk(d.naam) && h('span.jij', null, 'jij'),
    [d.notitie || (vaag(d) && zonderTijd(d))].filter(Boolean).map((x) => h('small', null, x)));
  const groep = (kop, klas, l, rechts, metBaan) => l.length && uit.append(h('section.g', { klas }, h('h3', null, kop),
    h('ul', null, l.map((d) => h('li', { klas: isIk(d.naam) ? 'ik om' : '' }, naam(d), rechts(d), metBaan && baan([d]))))));
  if (dag.diensten.some((d) => d.status === 'werk')) uit.append(liniaal());
  AFD.forEach((a) => groep([merk(a), a], '', dag.diensten.filter((d) => d.afdeling === a && d.status === 'werk'), van, true));
  groep(VAAG, 'v', dag.diensten.filter(vaag), (d) => afdLabel(d.afdeling));
  groep(h('span.vrij.tag', null, 'Vrij'), 'v', dag.diensten.filter(VRIJ), (d) => afdLabel(d.afdeling));
  groep(NIET, 'v', dag.diensten.filter(niet), (d) => afdLabel(d.afdeling));
  if (!dag.diensten.length) uit.append(h('p.leeg', null, 'Er staat niemand op het rooster.'));
  return uit;
}
const opmerking = (dag) => dag.opmerking ? h('p.nota', null, dag.opmerking) : null;
const uitklap = (dag) => h('div.uitklap', null, zin(dag), telling(dag), dagLijst(dag));
const paneel = (dag, i) => [h('h2', null, dagTitel(dag, i)), telling(dag), opmerking(dag), zin(dag), dagLijst(dag)];
function mijnBlad(w) {
  const n = w.dagen.reduce((s, d) => s + werkt(mijn(d)).length, 0), mee = w.dagen.some((d) => mijn(d).length), m = w.meldingen.length;
  if (breed.matches && st.open === null) st.open = eersteDag(w);
  const week = [
    !mee && h('p.nota.geenik', null, `Je naam (${ikNaam()}) staat niet in dit rooster.`),
    n ? liniaal() : h('div.liniaal.kaal'),
    h('div.dagen', { klas: n ? '' : 'rust' }, w.dagen.map((d, i) => h('div.dagblok', null, h('h2', null, rij(d, i)), !breed.matches && st.open === i && uitklap(d)))),
    (n > 0 || m > 0) && h('div.voet', null, n > 0 && h('span', null, `${n} ${n === 1 ? 'dienst' : 'diensten'}, ${st.pauze ? 'pauze is eraf' : 'pauze is niet eraf'}`),
      m > 0 && h('button.tekstknop', { 'data-doe': 'meldingen' }, m === 1 ? '1 ding om te checken' : m + ' dingen om te checken'))];
  return breed.matches ? h('div.duo', null, h('div', null, week), h('aside.paneel', { id: 'paneel', 'aria-label': 'Wie werkt er' }, paneel(w.dagen[st.open], st.open))) : h('div', null, week);
}

/* ---------- Hele team ---------- */
function strook(w) {
  return h('div.strook', { klas: st.modus === 'dag' ? 'kiest' : '' }, h('span'), w.dagen.map((d, i) => h('button', { klas: d.datum === vandaag() ? 'om' : '', 'data-dag': i, 'aria-pressed': st.modus === 'dag' ? String(st.dag === i) : null, 'aria-label': dagTitel(d, i) + ', bekijk deze dag' },
    h('span', null, KORT[i]), h('span.c', null, nr(d.datum)))));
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
  const wk = werkt(ds), v = ds.some(VRIJ), half = ds.find(vaag), hk = hoekje(noten(ds));
  const eig = { klas: (nu ? 'nu ' : '') + (ik ? 'ik' : ''), 'data-ik': ik && (wk.length || v) ? i : null };
  if (wk.length) return h('li.w', eig, sr(DAG[i] + ': '), h('span.blok', { klas: ik ? 'om' : '' }, wk.map((d) => [h('span.c', null, tijd(d.begin)), sr(' tot '), h('span.c', null, tijd(d.eind))]), hk));
  if (v) return h('li.v', eig, sr(DAG[i] + ': '), h('span.blok.vrij', null, 'vrij', hk));
  if (half) return h('li.w', eig, sr(DAG[i] + ': '), h('span.blok', null, half.begin === null && half.eind === null ? h('span.half', null, 'tijd?')
    : [half.begin, half.eind].map((t) => h('span.c', null, t === null ? '?' : tijd(t)))));
  return h('li.nix', eig, sr(DAG[i] + ': niet ingepland'), hk);
}
// Notitie onder een naam. Bij een onduidelijke tijd staat vooraan wat er wel bekend is.
function kleinNoot(d) {
  const n = vaag(d) && (d.begin !== null || d.eind !== null) ? [zonderTijd(d)].concat(d.notitie.split(' · ').slice(1)).join(' · ') : d.notitie || (vaag(d) ? zonderTijd(d) : '');
  return n && h('small', null, n);
}
function teamTelefoon(w) {
  const uit = h('div.team', null, strook(w)), nu = dagNu(w);
  if (st.modus === 'dag') {
    const d = w.dagen[st.dag];
    uit.append(h('div.dagvak', null, h('h2', null, dagTitel(d, st.dag)), telling(d), opmerking(d), dagLijst(d)));
    return uit;
  }
  const m = perAfdeling(w), opm = w.dagen.map((d, i) => [d, i]).filter(([d]) => d.opmerking);
  if (opm.length) uit.append(h('div.opm', null, opm.map(([d, i]) => h('p.nota', null, h('strong', null, DAG[i] + ': '), d.opmerking))));
  AFD.filter((a) => m[a]).forEach((a) => uit.append(h('section.afd', { 'data-afd': a }, h('h2', null, merk(a), a),
    [...m[a].values()].map((p) => { const ik = isIk(p.naam); return h('div.ps', { klas: ik ? 'ik' : '' }, h('p.n', null, h('span.nm', null, toonNaam(p.naam)), ik && h('span.jij', null, 'jij')), h('ul', null, p.dagen.map((ds, i) => vak(ds, i, ik, i === nu)))); }))));
  [[vaag, VAAG], [VRIJ, h('span.vrij.tag', null, 'Vrij')], [niet, NIET]].forEach(([s, t]) => {
    const v = w.dagen.map((d, i) => [i, d.diensten.filter(s)]).filter((x) => x[1].length);
    if (v.length) uit.append(h('section.afd.vl', null, h('h2', null, t), h('ul', null, v.map(([i, l]) =>
      h('li', null, h('span', null, DAG[i]), h('span.wies', null, l.map((x) => h('span.wie1', { klas: isIk(x.naam) ? 'ik' : '' }, toonNaam(x.naam), isIk(x.naam) && h('span.jij', null, 'jij'), afdLabel(x.afdeling), kleinNoot(x)))))))));
  });
  if (!Object.keys(m).length) uit.append(h('p.leeg.ruim', null, 'Er staan nog geen namen in dit rooster.'));
  return uit;
}
function teamBreed(w) {
  const o = (d) => d.datum === vandaag() ? 'nu' : '', heeft = AFD.filter((a) => w.dagen.some((d) => d.diensten.some((x) => x.afdeling === a && x.status === 'werk')));
  const lijf = h('tbody'), regel = (klas, kop, cel) => lijf.append(h('tr', { klas }, h('th', { scope: 'row' }, h('span', null, kop)), w.dagen.map((d, i) => h('td', { klas: o(d) }, cel(d, i)))));
  heeft.forEach((a) => regel('', [merk(a), a], (d, i) => d.diensten.filter((x) => x.afdeling === a && x.status === 'werk').map((x) => {
    const ik = isIk(x.naam); return h('p', { klas: ik ? 'ik om' : '', 'data-ik': ik ? i : null }, h('span.nm', null, toonNaam(x.naam)), van(x), kleinNoot(x));
  })));
  const los = (kop, keus, i0) => w.dagen.some((d) => d.diensten.some(keus)) && regel('vr', kop, (d, i) => d.diensten.filter(keus).map((x) =>
    h('p', { klas: isIk(x.naam) ? 'ik' : '', 'data-ik': i0 && isIk(x.naam) ? i : null }, h(i0 ? 'mark' : 'span.nm', null, toonNaam(x.naam)), afdLabel(x.afdeling), kleinNoot(x))));
  los(VAAG, vaag); los(h('span.vrij.tag', null, 'Vrij'), VRIJ, true); los(NIET, niet);

  if (w.dagen.some((d) => d.opmerking)) regel('rem', 'Opmerking', (d) => d.opmerking && h('p', null, d.opmerking));
  return h('table.breed', null, h('caption.sr', null, 'Hele team per dag en afdeling'),
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, h('span.sr', null, 'Afdeling')), w.dagen.map((d, i) => h('th', { scope: 'col', klas: o(d) ? 'om' : '' },
      h('button', { 'data-naardag': i, 'aria-label': dagTitel(d, i) + ', bekijk deze dag' }, h('span.c', null, nr(d.datum)), DAG[i]))))), lijf);
}

/* ---------- Tekenen ---------- */
const bladVoor = (w) => { const b = h('div.blad', null, tip(w), st.zicht === 'mijn' ? mijnBlad(w) : breed.matches ? teamBreed(w) : teamTelefoon(w)); return b; };
const vlak = $('#vlak');
let blad = null;
// De laptoptabel heeft een vorm voor iedereen: passen alle namen naast de tijd, of anders staat overal de tijd eronder.
function tabelVorm() {
  const t = blad && $('.breed', blad); if (!t) return;
  t.classList.remove('hoog', 'vhoog');
  const past = (s) => $$(s, t).every((e) => e.scrollWidth <= e.clientWidth);
  const werk = past('tr:not(.vr) .nm'), vrij = past('.vr :is(.nm,mark)');
  t.classList.toggle('hoog', !werk); t.classList.toggle('vhoog', !vrij);
}
// Bij opnieuw tekenen blijft de focus op dezelfde dag staan.
function houdFocus() {
  const f = document.activeElement; if (!f || !vlak.contains(f)) return () => {};
  const k = ['i', 'dag', 'naardag'].find((x) => f.dataset[x] !== undefined), s = k && `[data-${k}="${f.dataset[k]}"]`;
  return () => ((s && $(s, blad)) || $('#wk')).focus({ preventScroll: true });
}
function kopBij() {
  const focus = document.activeElement;
  const w = st.weken[plek()], nu = nuWeek(), elders = nu && (nu !== w || (st.zicht === 'team' && st.modus === 'dag' && !breed.matches && st.dag !== dagNu(w)));
  const wnr = $('#wnr').lastElementChild; if (wnr && wnr.textContent !== String(w.week)) cijfer(0);
  $('#rooster').dataset.zicht = st.zicht;
  $('#data').textContent = kopDatum(w);
  $('#totaal').replaceChildren(...(w.dagen.some((d) => mijn(d).some((x) => x.status === 'werk' || vaag(x))) ? [breed.matches ? 'Jij werkt ' : '', h('span.c', null, uren(weekMinuten(w))), ' uur'] : ['Geen diensten']));
  $('#totaal').hidden = st.zicht === 'team' && !breed.matches; $('#weekdag').hidden = !(st.zicht === 'team' && !breed.matches);
  $$('#weekdag button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modus === st.modus)));
  // aria-disabled in plaats van disabled: zo blijft de focus op de pijl staan bij de laatste week.
  $('#vorige').setAttribute('aria-disabled', String(plek() === 0)); $('#volgende').setAttribute('aria-disabled', String(plek() === st.weken.length - 1));
  $('#vandaag').hidden = !elders; if (!elders && focus === $('#vandaag')) $('#wk').focus({ preventScroll: true });
  $$('#tabs button').forEach((b) => b.dataset.v === st.zicht ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  streep(); stapBij();
}
function teken() {
  stopSleep(); const focus = houdFocus();
  const w = st.weken[plek()]; st.week = w.id;
  if (st.modus === 'dag' && st.dag === null) st.dag = eersteDag(w);
  $('#rooster').dataset.zicht = st.zicht; vlak.replaceChildren(blad = bladVoor(w));
  tabelVorm(); kopBij(); focus();
}
let sOud = null;
function streep() { // streepje onder het gekozen tabblad
  const b = $('#tabs [aria-current]'), i = $('#tabs i'); if (!b || !b.offsetWidth) return;
  const n = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth})`; i.style.transform = n;
  if (sOud && sOud !== n) an(i, [{ transform: sOud }, { transform: n }], 420); sOud = n;
}

/* ---------- Beweging ---------- */
const EASE = 'cubic-bezier(.2,.75,.15,1)';
// Speelt een animatie af; altijd met de juiste eindstand, ook als het scherm weg is.
function an(el, kf, ms, wacht, o) {
  if (rust.matches || document.hidden || !el) return null;
  const a = el.animate(kf, Object.assign({ duration: ms, delay: wacht || 0, easing: EASE, fill: 'backwards' }, o));
  setTimeout(() => { try { a.finish(); } catch (_) { /* al klaar */ } }, ms + (wacht || 0) + 150);
  return a;
}
const klaar = (a, f) => { if (a) a.finished.then(f, f); else f(); };
const NIKS = { opacity: 1, transform: 'none' };
function trekBalken(r, basis) { $$('.baan i', r).forEach((e, k) => an(e, [{ transform: 'scaleX(0)' }, { transform: 'none' }], 420, (basis || 0) + Math.min(k, 12) * 14)); }
function binnen(dir) { // regels schuiven kort na elkaar op hun plek
  const y = dir ? `translateX(${dir * 30}px)` : 'translateY(10px)';
  $$('.dagblok,.voet,.paneel>*,.ps,.afd>h2,.vl li,.opm,.dagvak>h2,.dagvak>p,.g,tbody tr', blad).forEach((e, k) => {
    const d = Math.min(k, 12) * 13;
    if (e.matches('.dagblok')) $$('.t', e).forEach((t) => an(t, [{ opacity: 0, transform: y }, NIKS], 360, d));
    else an(e, [{ opacity: 0, transform: y }, NIKS], 340, d);
  });
}
function cijfer(dir) { // weeknummer rolt door
  const box = $('#wnr'), oud = box.lastElementChild, n = String(st.weken[plek()].week);
  if (oud && oud.textContent === n) return;
  const s = h('span', null, n); box.append(s);
  $$('span', box).slice(0, -2).forEach((x) => x.remove());
  if (!oud) return;
  oud.setAttribute('aria-hidden', 'true');
  klaar(dir ? an(oud, [{ transform: 'none' }, { transform: `translateY(${-dir * 115}%)` }], 380, 0, { fill: 'both' }) : null, () => oud.remove());
  if (dir) an(s, [{ transform: `translateY(${dir * 115}%)` }, { transform: 'none' }], 380);
}
const kopH = () => laag.matches ? 0 : $('#kop').offsetHeight; // op een heel laag scherm schuift de kop mee weg
function naarWeek(id, stil) {
  const k = st.weken.findIndex((w) => w.id === id), oud = plek(); if (k < 0 || (k === oud && !stil)) return;
  const dir = k > oud ? 1 : k < oud ? -1 : 0, was = $$('.dagblok .rg>.baan', blad).map((b) => { const i = $('i', b); return i && i.getBoundingClientRect(); });
  st.week = id; st.open = null;
  if (st.modus === 'dag') st.dag = eersteDag(st.weken[k]);
  cijfer(dir); teken(); binnen(dir);
  // De balken van de oude week lopen door naar de nieuwe.
  $$('.dagblok .rg>.baan', blad).forEach((b, i) => { const e = $('i', b), v = was[i]; if (!e) return; if (!v) { an(e, [{ transform: 'scaleX(0)' }, { transform: 'none' }], 420, i * 14); return; }
    const n = e.getBoundingClientRect(); an(e, [{ transform: `translateX(${v.left - n.left}px) scaleX(${v.width / n.width})` }, { transform: 'none' }], 460, i * 12); });
  $$('.paneel,.dagvak', blad).forEach((p) => trekBalken(p, 80));
}
const buurWeek = (r) => { const w = st.weken[plek() + r]; if (w) naarWeek(w.id); };

// Mijn diensten reizen van de ene weergave naar de andere.
function mijnPlekken() {
  const m = new Map(), zet = (i, el) => { if (!el) return; const r = el.getBoundingClientRect(); if (r.width) m.set(i, { r, el, vrij: el.classList.contains('vrij') || !!$('.vrij,mark', el) }); };
  if (st.zicht === 'mijn') $$('.rij', blad).forEach((e) => zet(+e.dataset.i, $('.baan i', e) || $('.tijd .vrij', e)));
  else $$('[data-ik]', blad).forEach((e) => { if (!m.has(+e.dataset.ik)) zet(+e.dataset.ik, $('.blok,mark', e) || e); });
  return m;
}
function reis(oud) {
  if (rust.matches || document.hidden || !oud.size) return;
  const nieuw = mijnPlekken(), laag = h('div.reis', { 'aria-hidden': 'true' }), boven = scrollY; let n = 0;
  nieuw.forEach(({ r, el, vrij }, i) => {
    const v = oud.get(i); if (!v) return;
    const g = h('i', { klas: vrij ? 'vrij' : '', stijl: { left: r.left + scrollX + 'px', top: r.top + boven + 'px', width: r.width + 'px', height: r.height + 'px' } });
    laag.append(g); n++;
    an(g, [{ transform: `translate(${v.r.left - r.left}px,${v.r.top - r.top}px) scale(${v.r.width / r.width},${v.r.height / r.height})`, opacity: 1 },
      { transform: 'none', opacity: 1, offset: .6 }, { transform: 'none', opacity: 0 }], 360, i * 6, { fill: 'both', easing: 'cubic-bezier(.3,.7,.1,1)' });
    an(el, [{ opacity: 0 }, { opacity: 1, offset: .5 }, { opacity: 1 }], 360, i * 6, { easing: 'linear' });
  });
  if (!n) return;
  document.body.append(laag); setTimeout(() => laag.remove(), 480);
}
function naarZicht(v) {
  if (v === st.zicht) { scrollTo({ top: 0, behavior: rust.matches ? 'auto' : 'smooth' }); return; }
  $$('.reis').forEach((x) => x.remove());
  const oud = mijnPlekken();
  st.zicht = v; st.modus = 'week'; st.dag = null; if (!breed.matches) st.open = null;
  teken(); scrollTo(0, 0); reis(oud); binnen(0); // eerst de nieuwe plekken meten, dan pas de regels laten schuiven
}
function zetModus(m, dag) {
  if (m === st.modus && (m === 'week' || dag === st.dag)) return;
  const oud = st.modus === 'dag' ? st.dag : null, w = st.weken[plek()];
  st.modus = m; st.dag = m === 'dag' ? (dag === undefined ? eersteDag(w) : dag) : null;
  const top = Math.min(scrollY, Math.max(0, vlak.getBoundingClientRect().top + scrollY - kopH()));
  teken(); scrollTo(0, top); binnen(oud !== null && st.dag !== null ? Math.sign(st.dag - oud) : 0); trekBalken(blad, 60);
}

// Een dag openen of dichtdoen. De rijen schuiven van hun oude naar hun nieuwe plek.
function openDag(i) {
  const w = st.weken[plek()], rijen = $$('.rij', blad), zet = () => rijen.forEach((r, k) => { r.classList.toggle('open', k === st.open); r.setAttribute('aria-expanded', String(k === st.open)); });
  if (breed.matches) {
    if (i === st.open) return;
    const neer = i > st.open ? 1 : -1, p = $('.paneel', blad); st.open = i; zet();
    p.replaceChildren(...paneel(w.dagen[i], i).filter(Boolean)); p.scrollTop = 0;
    [...p.children].forEach((e, k) => an(e, [{ opacity: 0, transform: `translateY(${neer * 12}px)` }, NIKS], 320, k * 20)); trekBalken(p, 40); return;
  }
  const deel = $$('.dagblok,.voet', blad), top0 = deel.map((e) => e.getBoundingClientRect().top), oud = st.open;
  deel.forEach((e) => e.getAnimations().forEach((a) => a.cancel()));
  $$('.uitklap.weg', blad).forEach((x) => x.remove());
  st.open = oud === i ? null : i; zet();
  if (oud !== null) {
    const p = $('.uitklap', deel[oud]); p.classList.add('weg');
    klaar(an(p, [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], 340, 0, { fill: 'both' }), () => p.remove());
  }
  let nieuw = null;
  if (st.open !== null) deel[i].append(nieuw = uitklap(w.dagen[i]));
  // Houd de aangetikte rij op zijn plek, of schuif hem omhoog als de dag anders niet past.
  const r = deel[i].getBoundingClientRect(), laag = innerHeight - $('#balk').offsetHeight; let y = top0[i];
  if (nieuw && y + r.height > laag) y = Math.max(kopH(), laag - r.height);
  scrollBy(0, r.top - Math.max(y, kopH()));
  deel.forEach((e, k) => { const d = top0[k] - e.getBoundingClientRect().top; if (Math.abs(d) > 1) an(e, [{ transform: `translateY(${d}px)` }, { transform: 'none' }], 400); });
  if (nieuw) { an(nieuw, [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], 400); $$('.zin,.telling,.g', nieuw).forEach((e, k) => an(e, [{ opacity: 0 }, { opacity: 1 }], 260, 50 + Math.min(k, 8) * 20)); trekBalken(nieuw, 90); }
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
  const k = plek(), dagen = st.zicht === 'team' && st.modus === 'dag';
  if (dagen && st.dag + r >= 0 && st.dag + r <= 6) return { week: st.week, dag: st.dag + r };
  const w = st.weken[k + r]; return w ? { week: w.id, dag: dagen ? (r > 0 ? 0 : 6) : null } : null;
}
function maakBuur(r, doel) {
  const nu = { week: st.week, dag: st.dag, open: st.open };
  Object.assign(st, { week: doel.week, dag: doel.dag, open: null });
  const b = bladVoor(st.weken[plek()]); Object.assign(st, nu);
  b.classList.add('buur'); b.inert = true; b.style.left = r * 100 + '%'; vlak.append(b); return b;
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
  const b = vlak.clientWidth, door = e.type === 'pointerup' && s.doel && (Math.abs(s.dx) > b * .32 || (s.v * -s.r > .35 && Math.abs(s.dx) > 24));
  const eind = door ? -s.r * b : 0, ms = Math.round(Math.max(180, Math.min(340, Math.abs(eind - s.dx) * 1.1)));
  const rond = () => {
    if (sleep !== s) return; const buur = s.buur; stopSleep();
    if (!door) return;
    const top = scrollY; Object.assign(st, { week: s.doel.week, dag: s.doel.dag, open: null });
    buur.classList.remove('buur'); buur.inert = false; buur.removeAttribute('style');
    const focus = houdFocus(); vlak.replaceChildren(blad = buur); scrollTo(0, top); kopBij(); focus();
  };
  s.los = rond;
  if (door) { const w = st.weken.find((x) => x.id === s.doel.week), ander = w.id !== st.week; if (ander) { const oud = st.week; st.week = w.id; cijfer(s.r); $('#data').textContent = kopDatum(w); st.week = oud; } }
  if (rust.matches || document.hidden) { rond(); return; }
  [blad, s.buur].forEach((x) => { if (x) { x.style.transform = `translateX(${eind}px)`; an(x, [{ transform: `translateX(${s.dx}px)` }, { transform: `translateX(${eind}px)` }], ms, 0, { easing: 'cubic-bezier(.2,.8,.3,1)' }); } });
  s.klok = setTimeout(rond, ms);
}
addEventListener('pointerup', laatLos); addEventListener('pointercancel', laatLos);

/* ---------- Schermen ---------- */
function toon(naam) {
  const anderScherm = st.scherm !== naam; st.scherm = naam;
  [['welkom'], ['wie'], ['code', 'codescherm'], ['rooster']].forEach(([n, id]) => { $('#' + (id || n)).hidden = n !== naam; });
  document.body.dataset.scherm = naam;
  stripBij();
  if (anderScherm) scrollTo(0, 0);
}
// Op iPhone wist Safari bewaarde roosters soms zelf, en een app op het beginscherm heeft een eigen opslag.
const appel = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
function toonWelkom() {
  toon('welkom'); stapBij(); $('#ios').hidden = !appel || navigator.standalone === true; if (metMail) welkomMail();
  const m = $('#motief');
  m.replaceChildren(...[[58, 42], [0, 50], [], [42, 58], [0, 100, 1], [25, 50], [33, 42]].map(([l, b, v]) => h('span', null, b ? h('i', { klas: v ? 'v' : '', stijl: { left: l + '%', width: b + '%' } }) : null)));
  $$('i', m).forEach((e, k) => an(e, [{ transform: 'scaleX(0)' }, { transform: 'none' }], 480, 60 + k * 45));
  $$('.intro>*').forEach((e, k) => an(e, [{ opacity: 0, transform: 'translateY(12px)' }, NIKS], 400, k * 35));
}
const plat = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function toonWie() {
  toon('wie'); $('#wieterug').hidden = !st.ik; $('#zoek').value = ''; vulNamen(); stapBij();
  $$('#namen section').forEach((e, k) => an(e, [{ opacity: 0, transform: 'translateY(12px)' }, NIKS], 360, k * 35));
  $('#wie h1').focus({ preventScroll: true });
}
function vulNamen() {
  $('#zoekvak').hidden = mensen.size <= 12;
  const lijst = [...mensen.values()].sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  $('#namen').replaceChildren(...AFD.map((a) => { const l = lijst.filter((p) => p.afdeling === a); return l.length && h('section', { 'data-afd': a }, h('h2', null, merk(a), a),
    h('div', null, l.map((p) => { const ik = isIk(p.naam); return h('button', { 'data-naam': p.naam, 'data-zoek': plat([...p.spelling.keys()].join(' ')), klas: ik ? 'om' : '', 'aria-current': ik ? 'true' : null }, p.naam); }))); }).filter(Boolean));
  $('#geennaam').textContent = mensen.size ? '' : 'Er staan geen namen in dit rooster.';
  $('#wieuitleg').hidden = $('#uitwegtekst').hidden = !mensen.size; $('#opnieuw').hidden = !!st.ik; $('.uitweg [data-doe=kies]').hidden = st.voorbeeld || metMail;
  if (metMail && !st.voorbeeld) $('#uitwegtekst').textContent = 'Staat je naam er niet bij? Dan sta je nog niet op een rooster dat gemaild is.';
}
function zoekNaam() {
  const q = plat($('#zoek').value.trim()); let n = 0;
  $$('#namen section').forEach((s) => { let hier = 0; $$('button', s).forEach((b) => { b.hidden = !b.dataset.zoek.includes(q); if (!b.hidden) hier++; }); s.hidden = !hier; n += hier; });
  $('#geennaam').textContent = n ? '' : 'Die naam staat niet in het rooster. Probeer een paar letters.';
}
$('#zoek').addEventListener('input', zoekNaam);
$('#zoek').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const z = $$('#namen button').filter((b) => b.offsetParent); if (z.length === 1) z[0].click(); } });
function toonRooster() {
  toon('rooster');
  if (!st.weken.some((w) => w.id === st.week)) st.week = beginWeek().id;
  st.open = null; sOud = null; teken(); cijfer(0); binnen(0); trekBalken(blad, 60);
}
// Kiest zelf het juiste scherm.
function start() {
  if (!st.weken.length) { st.week = null; toonWelkom(); } else if (!st.ik || (!mensen.has(sleutel(st.ik)) && st.voorbeeld)) toonWie(); else toonRooster();
}

/* ---------- Rooster uit de mail ---------- */
// Het adres van het hulpje staat in verbinding.js. Zonder adres werkt de app met bestanden, precies zoals eerst.
const HULP = String((window.VERBINDING && window.VERBINDING.url) || ''), metMail = HULP !== '';
const MAIL = 'mijnrooster.mail', WACHT = 25000, KORT_GELEDEN = 5 * 60000;
// mail = null zonder code, anders { code, versie, gekeken, gezien: { bestand: week }, fouten, stuk }
let mail = null, vraag = null, nietVast = false, geprobeerd = 0, melding = '', volRoep = false, wachtSein = 0;

const mailNu = () => { try { const d = JSON.parse(localStorage.getItem(MAIL)); return d && typeof d === 'object' && typeof d.code === 'string' && d.code ? d : null; } catch (_) { return null; } };
const codeNu = () => (mailNu() || { code: '' }).code;
function laadMail() {
  const d = metMail ? mailNu() : null, gezien = {};
  if (d) for (const k in d.gezien || {}) if (typeof d.gezien[k] === 'string') gezien[k] = d.gezien[k];
  mail = d && { code: tekst(d.code, 40), versie: tekst(d.versie, 200) || null, gekeken: +d.gekeken || 0, stuk: d.stuk === true, gezien,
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
// Vraagt het hulpje om de roosters. Alles wat geen goed antwoord is (ook een foutpagina van Google) wordt "later".
async function haalOp(code, versie, af) {
  try {
    const r = await fetch(HULP, { method: 'POST', body: JSON.stringify({ v: 1, code, versie }), headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow', credentials: 'omit', cache: 'no-store', signal: af.signal });
    const d = JSON.parse(await r.text());
    if (d && d.ok === true && typeof d.versie === 'string' && ((d.gelijk === true && versie) || Array.isArray(d.bestanden))) return d;
    return { fout: d && (d.fout === 'code' || d.fout === 'instellen') ? d.fout : 'later' };
  } catch (_) { return { fout: navigator.onLine === false ? 'offline' : 'later' }; }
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
    if (!s) nieuw.push(x.w.week); else if (JSON.stringify(s.dagen) !== JSON.stringify(x.w.dagen)) anders.push(x.w.week);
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
  if (!metMail || (!code && (!mail || st.voorbeeld))) return;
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
    mail = { code, versie: null, gekeken: 0, gezien: {}, fouten: [], stuk: false };
    if (st.voorbeeld) Object.assign(st, LEEG());
  }
  if (gelezen) uit = mengMail(gelezen, a.versie);
  const wasStuk = !!was && was.stuk; mail.gekeken = Date.now(); mail.stuk = false;
  if (uit.stil && st.scherm === 'wie' && !st.ik && st.weken.length) st.week = beginWeek().id; // nog geen week gekozen: straks gewoon op deze week beginnen
  if (uit.stil || eerste) { namenBij(); nietVast = !bewaar(); } else if (nietVast) nietVast = !bewaar();
  const vast = bewaarMail() && !nietVast, zegt = nieuws(uit);
  if (st.weken.length && vast && (code || eerste) && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (!code && st.scherm === 'welkom' && !st.weken.length) { // nog steeds niets: het scherm blijft rustig staan
    const f = document.activeElement === $('#ophaal'); melding = weggehaald() ? '' : 'Net gekeken. Er is nog niets nieuws.'; welkomMail(); if (f) $('#ophaal').focus({ preventScroll: true }); return;
  }
  if (code || (eerste && st.scherm === 'welkom')) {
    if (st.weken.length && !st.weken.some((w) => w.id === st.week)) st.week = beginWeek().id;
    start(); $(`#${st.scherm === 'rooster' ? 'wk' : st.scherm + ' h1'}`).focus({ preventScroll: true });
    if (!vast) waarschuw(NIET_BEWAARD); else if (st.scherm === 'rooster') sein(zegt || 'Gelukt. Je rooster komt nu uit de mail.');
    return;
  }
  if (uit.stil) stilBij(true); else if (wasStuk) stilBij(false);
  melding = zegt || (v.hard ? 'Net gekeken. Er is niets nieuws.' : ''); bezigBij();
  if (!vast && uit.stil) { if (v.hard || !volRoep) waarschuw(NIET_BEWAARD); volRoep = true; }
  else if (v.hard ? !$('#inst').open && st.scherm !== 'welkom' : zegt) (v.hard ? sein : seinStil)(melding);
}
function mislukt(v, fout) {
  if (v.code) { bezigBij(); codeFout(MAILFOUT[fout], fout === 'code'); return; }
  const net = fout === 'code' && !mail.stuk;
  if (document.hidden) geprobeerd = 0; // als je terugkomt meteen opnieuw
  if (fout === 'code') { mail.stuk = true; bewaarMail(); }
  melding = v.hard && fout !== 'code' ? MAILFOUT[fout] : ''; bezigBij();
  if (st.scherm === 'welkom') { if (fout === 'code') toonWelkom(); return; }
  if ($('#inst').open) return; // daar staat het al
  if (fout === 'code' ? net || v.hard : v.hard) { const t = fout === 'code' ? 'De code is veranderd.' : melding; if (fout === 'code') (v.hard ? sein : seinStil)(t, 'Nieuwe code', toonCode); else sein(t); }
}
// Bij openen, en als je terugkomt en het langer dan vijf minuten geleden is.
const kijkWeer = () => { if (!document.hidden && Math.abs(Date.now() - geprobeerd) > KORT_GELEDEN) kijk(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (vraag) vraag.weg = true; stripBij(); } else kijkWeer(); });
addEventListener('online', () => { if (mail && geprobeerd > mail.gekeken) kijk(); });
// Een stil bericht wacht tot je kijkt, en duwt nooit een ander bericht weg (zoals "Zet terug").
function seinStil(...wat) {
  const c = codeNu(), probeer = () => { if (!mail || codeNu() !== c || st.voorbeeld) return; if (document.hidden || !$('#seintje').hidden || st.scherm !== 'rooster') setTimeout(probeer, 700); else sein(...wat); };
  probeer();
}
// Tekent opnieuw zonder beweging: week, dag, weergave en plek op het scherm blijven zoals ze waren.
function stilBij(weken) {
  if (sleep) { setTimeout(() => stilBij(weken), 250); return; } // je veegt net
  if (st.scherm === 'rooster' && st.weken.length) {
    if (weken) {
      if (!st.weken.some((w) => w.id === st.week)) { st.week = beginWeek().id; st.open = null; if (st.modus === 'dag') st.dag = eersteDag(st.weken[plek()]); }
      const boven = kopH() + ($('.strook', blad) ? $('.strook', blad).offsetHeight : 0), SOORT = '.dagblok,.ps,.vl li,.g li,tbody tr';
      const sleutelVan = (e) => e.matches('.dagblok') ? 'd' + $('.rij', e).dataset.i : (e.closest('[data-afd]') || e.closest('section,tbody')).textContent.slice(0, 12) + '|' + ($('.nm,.n,th', e) || e.firstElementChild).textContent;
      const eerst = scrollY > 0 && $$(SOORT, blad).find((e) => e.getBoundingClientRect().top >= boven - 1), sl = eerst && sleutelVan(eerst), y = eerst && eerst.getBoundingClientRect().top;
      const top = scrollY, p = $('.paneel', blad), pt = p ? p.scrollTop : 0;
      teken(); scrollTo(0, top); if (p && $('.paneel', blad)) $('.paneel', blad).scrollTop = pt;
      const zelfde = eerst && $$(SOORT, blad).find((e) => sleutelVan(e) === sl); if (zelfde) scrollBy(0, zelfde.getBoundingClientRect().top - y);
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
  const u = $('#instinhoud .weken');
  if (weken && u) {
    const open = $$('details[open]', u).map((d) => d.dataset.week), f = u.contains(document.activeElement) && document.activeElement.dataset.wegweek;
    $('#wekenvak').replaceChildren(...wekenVak(open)); if (f) ($(`[data-wegweek="${f}"]`) || $('#inst [data-sluit]')).focus({ preventScroll: true });
  }
}
function wanneer(t) {
  const d = new Date(t), dag = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return x.toDateString() === d.toDateString(); };
  return (dag(0) ? 'vandaag' : dag(1) ? 'gisteren' : d.getDate() + ' ' + MND[d.getMonth()]) + ' om ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
}
function mailVak() {
  const kop = h('h3', null, 'Rooster uit de mail');
  if (!mail) return [kop, h('p.stil', null, 'Met een code haalt de app je rooster zelf op.'), h('button.knop.vol', { 'data-doe': 'code' }, 'Vul je code in')];
  if (mail.stuk) return [kop, h('p.letop', { role: 'status' }, 'De code is veranderd. Je bewaarde roosters blijven staan, maar er komen geen nieuwe bij.'), h('button.knop.vol', { 'data-doe': 'code' }, 'Vul de nieuwe code in')];
  const nu = vraag && vraag.hard;
  return [kop, h('p.stil', null, mail.gekeken ? 'Laatst gekeken: ' + wanneer(mail.gekeken) : 'Nog niet gekeken'),
    h('div.naast', null, h('button.knop.licht', { klas: nu ? 'bezig' : '', 'data-doe': 'nukijk', 'aria-busy': String(!!nu) }, h('span', null, nu ? 'Even kijken...' : 'Nu kijken'), h('i.loop')), h('button.tekstknop', { 'data-doe': 'code' }, 'Andere code')),
    h('p.uitkomst', { role: 'status' }, nu ? '' : melding),
    mail.fouten.length > 0 && h('details', null, h('summary', null, mail.fouten.length === 1 ? '1 bestand kon ik niet lezen' : mail.fouten.length + ' bestanden kon ik niet lezen'), foutLijst(mail.fouten))].filter(Boolean);
}
// Weken die jij hebt weggehaald, maar die nog wel in de mail zitten.
const weggehaald = () => mail && !mail.stuk && Object.values(mail.gezien).some((id) => !st.weken.some((w) => w.id === id.replace('?', '')));

/* ---------- De code ---------- */
const TEKENS = 'A-HJKMNP-Z2-9', codeTekens = (s) => s.toUpperCase().replace(new RegExp(`[^${TEKENS}]`, 'g'), ''), codeKaal = (s) => codeTekens(s).slice(0, 12), codeMooi = (s) => (s.match(/.{1,4}/g) || []).join('-');
function codeVak(knop) {
  const f = h('form.code', { id: 'codeform', novalidate: true, autocomplete: 'off' },
    h('label', { for: 'code' }, 'Je code'),
    h('input.c', { id: 'code', type: 'text', placeholder: 'XXXX-XXXX-XXXX', autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-describedby': 'codefout', 'data-1p-ignore': true, 'data-lpignore': 'true' }),
    h('p.codefout', { id: 'codefout', role: 'alert' }),
    h('button.knop.vol', { id: 'ophaal', type: 'submit', 'data-tekst': knop }, h('span', null, knop), h('i.loop')));
  $('input', f).addEventListener('input', codeTyp);
  f.addEventListener('submit', (e) => {
    e.preventDefault(); if (vraag && vraag.code) return;
    const c = codeKaal($('#code').value);
    if (c.length < 12) { codeFout(c ? `Een code heeft 12 tekens. Dit zijn er ${c.length}.` : 'Vul eerst je code in.', true); return; }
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
function codeTyp(e) {
  const el = e.target, ruw = el.value, was = el.dataset.was || '', p = el.selectionStart, erbij = ruw.length - was.length;
  const zet = (v, plek) => { if (v !== ruw) { el.value = v; if (document.activeElement === el) el.setSelectionRange(plek, plek); } el.dataset.was = v; };
  const plak = /Paste|Drop|Replace/.test(e.inputType || '') || erbij > 3, bericht = plak && ruw.length > 14, m = bericht ? zoekCode(ruw.slice(Math.max(0, p - erbij), p)) || zoekCode(ruw) : '';
  if (bericht && !m) { zet(was, was.length); codeFout('Hier zie ik geen code in. Een code ziet er zo uit: XXXX-XXXX-XXXX.'); return; }
  if (!plak && codeTekens(was).length === 12 && codeTekens(ruw).length > 12) { zet(was, Math.max(0, p - erbij)); return; } // vol: er past niets meer bij
  const n = m ? 12 : codeKaal(ruw.slice(0, p)).length; zet(codeMooi(codeKaal(m || ruw)), n ? n + Math.floor((n - 1) / 4) : 0);
  codeFout(!m && /[0O1IL]/i.test(ruw) ? 'Een 0, O, 1, I of L komt niet voor in de code.' : '');
}
function codeFout(t, fout) {
  const p = $('#codefout'), i = $('#code'); if (!p) return;
  if (p.textContent !== t) p.textContent = t; i.setAttribute('aria-invalid', String(!!fout));
  if (fout) { i.focus({ preventScroll: true }); an(i, [{ transform: 'none' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], 320, 0, { easing: 'ease-out' }); }
  if (t) p.scrollIntoView({ block: 'nearest' });
}
function toonCode() {
  $('#welkomcode').replaceChildren(); $('#codevak').replaceChildren(codeVak('Haal mijn rooster op'));
  $('#code-titel').textContent = mail && !mail.stuk ? 'Andere code' : mail ? 'Nieuwe code' : 'Je code';
  $('#codeuitleg').textContent = mail && !mail.stuk ? 'Heb je een andere code gekregen? Vul hem hier in.' : mail ? 'De code is veranderd. Vraag de nieuwe aan degene van wie je de oude kreeg.' : 'Vul de code in die je hebt gekregen. Daarna komt je rooster vanzelf uit de mail.';
  $('#codestil').textContent = (st.voorbeeld || !st.weken.length ? '' : 'De roosters die je al hebt, blijven staan. ') + PRIVE;
  toon('code'); stapBij(); $('#code').focus({ preventScroll: true });
  $$('#codescherm>*').forEach((e, k) => an(e, [{ opacity: 0, transform: 'translateY(12px)' }, NIKS], 360, k * 35));
}
function codeDicht() { if (vraag && vraag.code) stopVraag(); $('#codevak').replaceChildren(); start(); }
const PRIVE = 'De app haalt je rooster op en bewaart het op dit apparaat. Je code gaat alleen naar het hulpje dat de mail leest. Je naam wordt niet verstuurd.';
// Het beginscherm als het rooster uit de mail komt: je code invullen, of wachten op het eerste rooster.
function welkomMail() {
  const wacht = mail && !mail.stuk, vak = $('#welkomcode');
  $('#kiesknop').hidden = $('.sleep').hidden = true; vak.hidden = false; $('#codevak').replaceChildren();
  const terug = wacht && weggehaald(), knop = terug ? 'Haal ze terug' : 'Kijk nog eens';
  $('#welkomtekst').textContent = !wacht ? 'Vul de code in die je hebt gekregen. Je rooster komt dan vanzelf uit de mail.' : terug ? 'Je hebt al je weken verwijderd. Haal ze terug, of wacht op het volgende rooster.' : mail.fouten.length ? 'Er is een rooster gemaild, maar ik kan het niet lezen. Komt er een nieuw mailtje, dan zie je het hier vanzelf.' : 'Je code klopt. Er staat alleen nog geen rooster klaar. Zodra het gemaild is, zie je het hier vanzelf.';
  if (!wacht) vak.replaceChildren(codeVak('Haal mijn rooster op'));
  else vak.replaceChildren(h('div', null, h('button.knop.vol', { id: 'ophaal', 'data-doe': 'opnieuwkijken', 'data-tekst': knop }, h('span', null, knop), h('i.loop')), h('p.codefout', { id: 'wachtmelding', role: 'status' })));
  $('#fouten').replaceChildren(wacht && mail.fouten.length ? foutLijst(mail.fouten) : ''); $('#anderecode').hidden = !wacht;
  if (wacht) $('#ios').hidden = true;
  $('#welkomprive').textContent = PRIVE; $('#ios').textContent = 'Zet MijnRooster eerst op je beginscherm (Deel, Zet op beginscherm) en vul daar je code in. Zo blijft alles bewaard.';
  vak.before($('#ios')); bezigBij(); if (mail && mail.stuk) codeFout('De code is veranderd. Vul de nieuwe in.');
}
// Smalle strook bovenaan. Verschijnt alleen bij een nieuw scherm of als je weg bent, zodat er niets verspringt.
function stripBij() {
  const s = $('#proef'), op = !['welkom', 'code'].includes(st.scherm), [t, k, d] = st.voorbeeld ? mail && !mail.stuk ? ['Voorbeeld', 'Naar mijn rooster', 'stopvoorbeeld'] : ['Voorbeeld', metMail ? 'Vul je code in' : 'Open je eigen roosters', metMail ? 'code' : 'kies']
    : metMail && !mail && st.weken.length ? ['Nu ook vanzelf uit de mail', 'Vul je code in', 'code'] : mail && mail.stuk ? ['De code is veranderd', 'Nieuwe code', 'code'] : [];
  s.hidden = !(op && t); if (t) { s.firstElementChild.textContent = t; s.lastElementChild.textContent = k; s.lastElementChild.dataset.doe = d; }
}

/* ---------- Terugknop van de telefoon ---------- */
// Hoe diep je zit: Mijn rooster is 0, Hele team 1, een losse dag 2, en Wie ben jij? of de code komt daar bovenop.
const diepte = () => st.scherm === 'welkom' || (st.scherm === 'wie' && !st.ik) ? 0 : (st.scherm === 'wie' || st.scherm === 'code' ? 1 : 0) + (st.zicht === 'team' ? 1 : 0) + (st.modus === 'dag' && !breed.matches ? 1 : 0);
let stap = +(history.state && history.state.stap) || 0;
history.scrollRestoration = 'manual';
function stapBij() {
  const n = diepte();
  if (n < stap) { const k = n - stap; stap = n; history.go(k); }
  while (n > stap) history.pushState({ stap: ++stap }, '');
}
addEventListener('popstate', (e) => {
  const n = +(e.state && e.state.stap) || 0; if (n === stap) return; // door de app zelf
  stap = n;
  if ($('dialog[open]')) sluitAlles();
  else if (st.scherm === 'wie' && st.ik) toonRooster();
  else if (st.scherm === 'code') codeDicht();
  else if (st.scherm === 'rooster' && n < diepte()) { if (st.modus === 'dag' && !breed.matches) zetModus('week'); else naarZicht('mijn'); }
  stapBij();
});

/* ---------- Seintje onderin ---------- */
let seinKlok = 0, seinNr = 0, prullen = [];
function seinWeg() {
  const s = $('#seintje'), had = s.contains(document.activeElement), d = $('dialog[open]:not(.dicht)');
  clearTimeout(seinKlok); s.hidden = true; prullen = [];
  if (had) (d ? $('[data-sluit]', d) : st.scherm === 'rooster' ? $('#wk') : $(`main>section:not([hidden]) h1`)).focus({ preventScroll: true });
}
$('#seintje').addEventListener('click', (e) => { if (!e.target.closest('button')) seinWeg(); });
const waarschuw = (tekst) => sein(tekst, 'Oké', null, true); // blijft staan tot je hem wegtikt
function sein(tekst, knop, doe, vast) {
  const s = $('#seintje'), mijnNr = ++seinNr; clearTimeout(seinKlok); prullen = [];
  ($('dialog[open]:not(.dicht)') || document.body).append(s); // ook zichtbaar boven een open venster
  s.replaceChildren(h('span', null, tekst)); s.hidden = false;
  if (knop) { const b = h('button', null, knop); b.onclick = () => { seinWeg(); if (doe) doe(); }; s.append(b); }
  an(s, [{ opacity: 0, transform: 'translateY(16px)' }, NIKS], 260);
  if (!vast) seinKlok = setTimeout(() => klaar(an(s, [NIKS, { opacity: 0, transform: 'translateY(10px)' }], 180, 0, { fill: 'none' }), () => { if (mijnNr === seinNr) seinWeg(); }), knop ? 8000 : 5200);
}

/* ---------- Bestanden toevoegen ---------- */
let bezig = false;
function kies() { if (!bezig) $('#bestand').click(); }
function zetBezig(aan) { document.body.classList.toggle('bezig', aan); $('#kiesknop').setAttribute('aria-busy', String(aan)); $('#kiesknop span').textContent = aan ? 'Even lezen...' : 'Kies je roosters'; }
const foutLijst = (l) => h('ul.fouten', null, l.map((f) => h('li', null, h('strong', null, f.bestand), h('span', null, f.tekst))));
async function importeer(bestanden) {
  if (bezig || !bestanden || !bestanden.length) return null;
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
  if (st.voorbeeld) Object.assign(st, { voorbeeld: false, weken: [], ik: null, zicht: 'mijn', modus: 'week', dag: null, open: null });
  const eerste = !st.weken.length, had = new Set(st.weken.map((w) => w.id)), nieuw = weken.filter((w) => !had.has(w.id)).map((w) => w.week), over = weken.filter((w) => had.has(w.id)).map((w) => w.week);
  st.weken = st.weken.filter((w) => !weken.some((x) => x.id === w.id)).concat(weken).sort(opId);
  namenBij(); const gelukt = bewaar();
  if (gelukt && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // vraag de browser de roosters niet zelf op te ruimen
  st.week = eerste ? beginWeek().id : weken[0].id;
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
function openVenster(d) { d.classList.remove('dicht'); if (!d.open) d.showModal(); d.scrollTop = 0; }
function sluit(d) {
  return new Promise((ok) => {
    if (!d.open) { ok(); return; }
    const dicht = () => { if (d.open && d.classList.contains('dicht')) { if (d.contains($('#seintje'))) document.body.append($('#seintje')); d.close(); } d.classList.remove('dicht'); ok(); };
    d.classList.add('dicht'); if (rust.matches || document.hidden) dicht(); else setTimeout(dicht, 180);
  });
}
const sluitAlles = () => Promise.all($$('dialog[open]').map(sluit));
$$('dialog').forEach((d) => {
  d.addEventListener('cancel', (e) => { e.preventDefault(); sluit(d); });
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-sluit]')) { sluit(d); return; }
    if (e.target !== d) return;
    const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) sluit(d);
  });
});
function vulKiezer() {
  const nu = nuWeek(), jaren = new Set(st.weken.map((w) => w.jaar)).size > 1;
  $('#klijst').replaceChildren(...st.weken.map((w) => { const hier = w.id === st.week, dagen = w.dagen.map(mijn);
    return h('li', null, h('button', { klas: hier ? 'om' : '', 'data-week': w.id, 'aria-current': hier ? 'true' : null }, h('span', null, h('span.c', null, w.week),
      h('span', null, h('strong', null, jaren ? kortBereik(w, true) : bereik(w)), h('small', null, (dagen.some((ds) => ds.some((d) => d.status === 'werk' || vaag(d))) ? uren(weekMinuten(w)) + ' uur' : 'Geen diensten') + (w === nu ? ', deze week' : ''))),
      h('span.mini', { 'aria-hidden': 'true' }, dagen.map((ds) => { const bl = blokken(ds); return h('i', { klas: !bl.length && ds.some(VRIJ) ? 'v' : '' }, bl.map(([a, b]) => h('b', { stijl: { top: pos(a) + '%', bottom: 100 - pos(b) + '%' } }))); }))))); }));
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
      h('ul', null, w.meldingen.map((m) => { const i = w.dagen.findIndex((d) => d.datum === m.datum); return h('li', null, i >= 0 && h('strong', null, dagTitel(w.dagen[i], i) + ': '), m.tekst); }))));
  return [h('h3', null, 'Je weken'), st.voorbeeld ? h('p.stil', null, 'Je bekijkt nu het voorbeeld met verzonnen namen.') : h('ul.weken', null, st.weken.map(week)),
    !st.voorbeeld && weggehaald() && h('button.tekstknop.blok-op', { 'data-doe': 'haalterug' }, 'Haal verwijderde weken terug'),
    !metMail ? h('button.knop.vol', { 'data-doe': 'kies' }, st.voorbeeld ? 'Kies je eigen roosters' : 'Roosters toevoegen') : st.voorbeeld ? mail && !mail.stuk ? h('button.knop.vol', { 'data-doe': 'stopvoorbeeld' }, 'Naar mijn rooster') : h('button.knop.vol', { 'data-doe': 'code' }, 'Vul je code in') : h('button.tekstknop.dun', { 'data-doe': 'kies' }, 'Excel-bestand toevoegen')].filter(Boolean);
}
function instellingen(openWeek) {
  const schakel = h('label.rijtje', null, h('span', null, h('strong', null, 'Pauze eraf halen'), h('small', null, 'Een half uur, als je langer dan 5,5 uur werkt')), h('input.schuif', { type: 'checkbox', role: 'switch', id: 'pauze', checked: st.pauze }));
  const thema = h('fieldset.rijtje.hoog', null, h('legend', null, 'Kleur'), h('div.keus', null, [['licht', 'Licht'], ['donker', 'Donker'], ['telefoon', breed.matches ? 'Zoals computer' : 'Zoals telefoon']].map(([k, t]) => h('label', null, h('input.sr', { type: 'radio', name: 'kleur', value: k, checked: Thema.keuze() === k }), h('span', null, t)))));
  $('#instinhoud').replaceChildren(
    h('div.rijtje', null, h('span', null, h('small', null, 'Jij bent'), h('strong.groot', null, ikNaam())), h('button.tekstknop', { 'data-doe': 'wissel' }, 'Wijzig')),
    schakel, thema,
    metMail && !st.voorbeeld ? h('section', { id: 'mailvak' }, mailVak()) : '',
    h('section', { id: 'wekenvak' }, wekenVak([openWeek])),
    h('section.wis', { id: 'wis' }, h('button.tekstknop', { 'data-doe': 'wis' }, st.voorbeeld ? 'Stop het voorbeeld' : 'Alles wissen')),
    h('p.stil', null, metMail ? PRIVE : 'Alles blijft op dit apparaat. Er wordt niets verstuurd.'));
}
function openInst(week) { if (!vraag) melding = ''; instellingen(week); openVenster($('#inst')); const d = $('#inst details[open]'); if (d) d.scrollIntoView({ block: 'center' }); }
function wegWeek(id) {
  const w = st.weken.find((x) => x.id === id); if (!w) return;
  melding = ''; // die kan over deze week gaan
  const was = prullen.length ? prullen.was : st.week, l = Object.assign(prullen.concat(w), { was }); // kort na elkaar verwijderd: samen terug te zetten
  const ververs = () => { namenBij(); return bewaar(); };
  st.weken = st.weken.filter((x) => x !== w); const gelukt = ververs();
  const terug = () => {
    st.weken = st.weken.concat(l.filter((x) => !st.weken.some((y) => y.id === x.id))).sort(opId); st.week = was; const ok = ververs(), inst = $('#inst').open;
    if (inst) instellingen(); start(); ((inst && $(`[data-wegweek="${id}"]`)) || $('#wk')).focus({ preventScroll: true });
    if (!ok) waarschuw(NIET_BEWAARD);
  };
  const meld = () => { if (!gelukt) { waarschuw(NIET_BEWAARD); return; } sein(l.length > 1 ? `${l.length} weken zijn verwijderd.` : `Week ${w.week} is verwijderd.`, 'Zet terug', terug); prullen = l; };
  if (!st.weken.length) sluit($('#inst')).then(() => { start(); meld(); });
  else { instellingen(); toonRooster(); $('#inst [data-wegweek]').focus(); meld(); }
}
// Haalt alle roosters en je naam weg, ook uit de pagina zelf. Met "alles" ook je instellingen. Alleen na het voorbeeld blijft je code staan.
function wisAlles(alles, houdCode) {
  let ok = true; Object.assign(st, LEEG()); if (alles || !houdCode) { vergeetMail(); try { localStorage.removeItem(MAIL); } catch (_) { ok = false; } } else stopVraag();
  if (alles) { st.pauze = true; try { localStorage.removeItem(SLEUTEL); localStorage.removeItem(Thema.SLEUTEL); } catch (_) { ok = false; } Thema.herlees(); } else ok = bewaar() && ok;
  maakLeeg(); return ok;
}
const LEEG = () => ({ weken: [], ik: null, voorbeeld: false, week: null, zicht: 'mijn', modus: 'week', dag: null, open: null });
function maakLeeg() {
  Object.assign(st, LEEG()); namenBij(); sleutels.clear(); seinWeg(); blad = null;
  ['fouten', 'wnr', 'vlak', 'namen', 'klijst', 'instinhoud', 'uitinhoud', 'ut', 'data', 'totaal', 'seintje'].forEach((n) => $('#' + n).replaceChildren());
}
$('#inst').addEventListener('change', (e) => {
  if (e.target.id === 'pauze') { st.pauze = e.target.checked; if (!bewaar()) waarschuw(NIET_BEWAARD); teken(); }
  if (e.target.name === 'kleur') kleur(() => Thema.zet(e.target.value));
});

/* ---------- Licht en donker ---------- */
function kleur(zet) {
  if (rust.matches || !document.startViewTransition || document.hidden) { zet(); return; }
  const voor = Thema.isDonker(), v = document.startViewTransition(zet); // de inkt loopt over het blad
  v.ready.then(() => { if (voor !== Thema.isDonker()) document.documentElement.animate({ clipPath: breed.matches ? ['inset(0 0 100% 0)', 'inset(0)'] : ['inset(100% 0 0 0)', 'inset(0)'] }, { duration: 480, easing: 'cubic-bezier(.6,0,.15,1)', pseudoElement: '::view-transition-new(root)' }); }).catch(() => {});
  v.finished.catch(() => {});
}
Thema.wijzig = () => { $('#thema').setAttribute('aria-checked', String(Thema.isDonker())); };
Thema.toepassen();

/* ---------- Knoppen ---------- */
const DOE = {
  kies,
  opnieuw() { wisAlles(false, st.voorbeeld); start(); kijk(); $('#welkom h1').focus({ preventScroll: true }); },
  voorbeeld() { stopVraag(); seinWeg(); st.voorbeeld = true; st.weken = maakVoorbeeld().map(keurWeek); st.ik = null; st.week = null; namenBij(); bewaar(); start(); },
  wieterug() { toonRooster(); $('#instknop').focus({ preventScroll: true }); },
  code() { sluitAlles().then(toonCode); },
  codeterug() { codeDicht(); if (st.scherm === 'rooster') $('#instknop').focus({ preventScroll: true }); },
  nukijk() { if (!$('#inst').open) { sein('Even kijken...', null, null, true); wachtSein = seinNr; } kijk({ hard: true }); },
  opnieuwkijken() { kijk({ hard: true, alles: true }); },
  haalterug() { seinWeg(); for (const k in mail.gezien) if (!st.weken.some((w) => w.id === mail.gezien[k].replace('?', ''))) delete mail.gezien[k]; mail.versie = null; kijk({ hard: true }); },
  wissel() { sluit($('#inst')).then(toonWie); },
  meldingen() { openInst(st.week); },
  stopvoorbeeld() { sluitAlles().then(() => { wisAlles(false, true); start(); kijk(); $('#welkom h1').focus({ preventScroll: true }); }); },
  wis() {
    if (st.voorbeeld) { DOE.stopvoorbeeld(); return; }
    $('#wis').replaceChildren(h('p', null, h('strong', null, 'Zeker weten? '), metMail ? 'Al je weken, je naam, je code en je instellingen gaan weg. Wil je je rooster daarna weer zien, dan heb je de code nodig.' : 'Al je weken, je naam en je instellingen gaan weg. Je Excel-bestanden blijven staan.'),
      h('div', null, h('button.knop', { 'data-doe': 'wisja' }, 'Ja, wis alles'), h('button.knop.licht', { 'data-doe': 'wisnee' }, 'Nee')));
    $('#wis .licht').focus(); $('#wis').scrollIntoView({ block: 'nearest' });
  },
  wisnee() { instellingen(); $('#wis button').focus(); },
  wisja() { sluit($('#inst')).then(() => { const ok = wisAlles(true); start(); sein(ok ? 'Alles is gewist.' : 'Wissen lukte niet. De opslag van je browser staat uit.'); $('#welkom h1').focus({ preventScroll: true }); }); }
};
document.addEventListener('click', (e) => {
  if (performance.now() < negeerTik && vlak.contains(e.target)) return;
  const zoek = (s) => e.target.closest(s); let b;
  if ((b = zoek('[data-doe]'))) DOE[b.dataset.doe]();
  else if ((b = zoek('[data-wegweek]'))) wegWeek(b.dataset.wegweek);
  else if ((b = zoek('[data-naam]'))) { st.ik = b.dataset.naam; const ok = bewaar(); toonRooster(); $('#wk').focus({ preventScroll: true }); if (!ok) waarschuw(NIET_BEWAARD); }
  else if ((b = zoek('.rij'))) openDag(+b.dataset.i);
  else if ((b = zoek('[data-dag]'))) { const d = +b.dataset.dag; zetModus('dag', d); const k = $(`[data-dag="${d}"]`, blad); if (k) k.focus({ preventScroll: true }); }
  else if ((b = zoek('[data-naardag]'))) { st.open = +b.dataset.naardag; naarZicht('mijn'); const k = $$('.rij', blad)[st.open]; if (k) k.focus({ preventScroll: true }); }
  else if ((b = zoek('[data-modus]'))) zetModus(b.dataset.modus);
  else if ((b = zoek('[data-v]'))) naarZicht(b.dataset.v);
});
$('#wk').onclick = weekKiezer; $('#instknop').onclick = () => openInst();
$('#vorige').onclick = () => buurWeek(-1); $('#volgende').onclick = () => buurWeek(1);
$('#vandaag').onclick = () => { const n = nuWeek(); if (!n) return; if (n.id !== st.week) naarWeek(n.id); else zetModus('dag', dagNu(n)); };
$('#thema').onclick = () => kleur(() => Thema.zet(Thema.isDonker() ? 'licht' : 'donker'));
addEventListener('keydown', (e) => {
  if (st.scherm !== 'rooster' || $('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'ArrowLeft') buurWeek(-1); else if (e.key === 'ArrowRight') buurWeek(1);
});

/* ---------- Bijblijven ---------- */
const herteken = () => { if (st.scherm === 'rooster') { sOud = null; teken(); } };
breed.addEventListener('change', () => { st.open = null; st.modus = 'week'; st.dag = null; herteken(); });
const kopMaat = () => document.documentElement.style.setProperty('--kop', kopH() + 'px');
new ResizeObserver(kopMaat).observe($('#kop'), { box: 'border-box' }); // ook als alleen de ruimte om de tekst verandert
addEventListener('resize', () => { sOud = null; streep(); kopMaat(); tabelVorm(); if (st.scherm === 'rooster' && !(sleep && sleep.los)) $('#data').textContent = kopDatum(st.weken[plek()]); });
// Kom je met het toetsenbord op een regel achter de kop of de balk, schuif hem dan in beeld.
vlak.addEventListener('focusin', (e) => requestAnimationFrame(() => {
  const t = e.target; if (t !== document.activeElement || !t.matches(':focus-visible') || t.closest('.strook,thead,.paneel')) return;
  const r = t.getBoundingClientRect(), s = $('.strook', blad), boven = kopH() + (s ? s.offsetHeight : 0), onder = innerHeight - (breed.matches ? 0 : $('#balk').offsetHeight);
  if (r.bottom > onder) scrollBy(0, r.bottom - onder + 8); else if (r.top < boven) scrollBy(0, r.top - boven - 8);
}));
addEventListener('scroll', () => $('#kop').classList.toggle('plak', scrollY > 4), { passive: true });
let dagToen = vandaag();
function klokBij() { // nieuwe dag, of het streepje voor "nu" verzetten
  if (document.hidden || st.scherm !== 'rooster') return;
  if (dagToen !== vandaag()) {
    const w = st.weken[plek()], was = w.dagen.findIndex((d) => d.datum === dagToen); dagToen = vandaag();
    if (was >= 0) { st.week = beginWeek().id; if (st.modus === 'dag' && (st.dag === was || st.week !== w.id)) st.dag = eersteDag(st.weken[plek()]); }
    st.open = null; $('#wnr').replaceChildren(); herteken(); cijfer(0); return;
  }
  const n = new Date(), m = n.getHours() * 60 + n.getMinutes(), s = $('.nu:is(b)', blad); if (s) { s.style.left = pos(m) + '%'; s.hidden = m > B; }
}
document.addEventListener('visibilitychange', klokBij); setInterval(klokBij, 60000);
// Zelfde app open in een ander tabblad: neem de wijziging over.
addEventListener('storage', (e) => {
  if (e.key === Thema.SLEUTEL || e.key === null) Thema.herlees();
  if (e.key === MAIL) { const was = mail && mail.code, stuk = mail && mail.stuk; laadMail(); if ((mail && mail.code) !== was) stopVraag(); if (st.scherm === 'welkom' ? (mail && mail.code) !== was || (mail && mail.stuk) !== stuk : false) start(); else bezigBij(); return; }
  if (e.key === SLEUTEL) { // alleen andere weken of pauze: rustig bijwerken, niets sluiten of verschuiven
    const { ik, voorbeeld, scherm } = st, code = mail && mail.code; laad(); if ((mail && mail.code) !== code || st.voorbeeld) stopVraag();
    if (st.weken.length && ik === st.ik && voorbeeld === st.voorbeeld && scherm !== 'welkom') { const p = $('#pauze'); if (p) p.checked = st.pauze; stilBij(true); return; }
    $$('dialog[open]').forEach((d) => d.close()); $('#wnr').replaceChildren(); if (!st.weken.length) maakLeeg(); start(); return;
  }
  if (e.key === null) { stopVraag(); laad(); $$('dialog[open]').forEach((d) => d.close()); $('#wnr').replaceChildren(); if (!st.weken.length) maakLeeg(); start(); }
});

const klacht = laad();
start();
if (klacht) waarschuw(klacht);
kijk();
window.MijnRooster = { importeer }; // zelfde weg als de bestandskiezer, handig om te testen
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) addEventListener('load', () => navigator.serviceWorker.register('sw.js').then((reg) => {
  // Alles op dit scherm is geladen, dus een nieuwe versie mag klaarstaan voor de volgende keer.
  const neem = () => { if (reg.waiting) reg.waiting.postMessage('neem over'); };
  neem(); reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', neem); });
}).catch(() => {}));
})();
