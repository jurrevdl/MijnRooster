// Ruilen van diensten: het scherm Ruilen, inloggen met je eigen code, Collega's, mail bij een ruil en de pagina van de chef.
// Werkt via window.MR uit app.js en rekent met window.Slim. Het hulpje bewaart de ruilen; hier staat alleen de laatste stand.
// Alles is van jou uit gezien: links wat jij geeft, rechts wat jij krijgt. Een zwarte kaart is van jou, een witte van de ander.
(function () {
'use strict';
const MR = window.MR; if (!MR) return;
const { h, $, $$, icoon, an, klaar, VEER, tijd, uren, lijstje } = MR, sl = MR.sleutel;

/* ---------- Bewaren ---------- */
const PLEK = 'mijnrooster.ruil';
const tekst = (x, max) => typeof x === 'string' ? x.slice(0, max || 300) : '';
const keurDienst = (d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d.datum) && Number.isInteger(d.begin) && Number.isInteger(d.eind) && d.begin >= 0 && d.eind > d.begin && d.eind <= 1440 ? { datum: d.datum, begin: d.begin, eind: d.eind } : null;
const keurWie = (p) => p && typeof p.id === 'string' && typeof p.naam === 'string' && p.naam ? { id: tekst(p.id, 40), naam: tekst(p.naam, 80) } : null;
const lijst = (x, f) => (Array.isArray(x) ? x : []).map(f).filter(Boolean);
const STATUS = ['open', 'wacht', 'goed', 'nee', 'afgewezen', 'ingetrokken', 'verlopen', 'vervallen'];
function keurRuil(r) {
  const van = r && keurWie(r.van), geef = r && keurDienst(r.geef); if (!van || !geef || typeof r.id !== 'string' || !STATUS.includes(r.status)) return null;
  return { id: r.id, rev: +r.rev || 0, soort: tekst(r.soort, 10), van, aan: keurWie(r.aan), geef, krijg: keurDienst(r.krijg), bericht: tekst(r.bericht), status: r.status, beurt: tekst(r.beurt, 40) || null,
    biedingen: lijst(r.biedingen, (b) => { const w = b && keurWie(b.van); return w && { id: tekst(b.id, 40), van: w, krijg: keurDienst(b.krijg) }; }), aantal: +r.aantal || 0,
    gemaakt: tekst(r.gemaakt, 40), veranderd: tekst(r.veranderd, 40), mail: tekst(r.mail, 10) || null, reden: tekst(r.reden) || '',
    verloop: lijst(r.verloop, (s) => s && { wie: tekst(s.wie, 40), wat: tekst(s.wat, 20), op: tekst(s.op, 40), geef: keurDienst(s.geef), krijg: keurDienst(s.krijg) }) };
}
function keurStand(d) {
  const ik = d && keurWie(d.ik); if (!ik || !Array.isArray(d.ruilen)) return null;
  return { ik: Object.assign(ik, { eigenaar: d.ik.eigenaar === true, mail: tekst(d.ik.mail, 120), mailWacht: tekst(d.ik.mailWacht, 120) }), chef: tekst(d.chef, 80), namen: lijst(d.namen, keurWie), ruilen: lijst(d.ruilen, keurRuil) };
}
// B = wat dit apparaat onthoudt: de sleutel waarmee je bent ingelogd, de laatste stand, en welke uitslagen je al zag.
const LEEG = () => ({ sleutel: '', stand: null, op: 0, gezien: {} });
function lees() {
  try {
    const d = JSON.parse(localStorage.getItem(PLEK)); if (!d || typeof d.sleutel !== 'string' || !d.sleutel) return LEEG();
    return { sleutel: d.sleutel, stand: keurStand(d.stand), op: +d.op || 0, gezien: d.gezien && typeof d.gezien === 'object' ? d.gezien : {} };
  } catch (_) { return LEEG(); }
}
let B = lees();
function bewaar() { try { if (B.sleutel) localStorage.setItem(PLEK, JSON.stringify(B)); else localStorage.removeItem(PLEK); return true; } catch (_) { return false; } }

let F = null;            // het voorstel dat je aan het maken bent, zie "Een voorstel maken"
let P = null;            // in het voorbeeld: { ik, hulp, stand, gezien }
let M = null;            // collega's met hun code, alleen voor de eigenaar
let bezig = false, vraagNr = 0, klaarNr = 0, gehaald = 0, storing = '', inlogTip = '';
const codes = new Map(); // net gemaakte codes; alleen nu, ze worden nergens bewaard
const S = () => P ? P.stand : B.stand;
const gezien = () => P ? P.gezien : B.gezien;
const binnenIn = () => !!S() && (!!P || !!B.sleutel); // ingelogd, of in het voorbeeld
const ikId = () => S().ik.id, ikNaam = () => S().ik.naam;
const opRuil = () => MR.scherm() === 'ruilen';

/* ---------- Vragen aan het hulpje ---------- */
async function vraagHulp(actie, g) {
  if (P) {
    const p = P; if (actie !== 'stand') await new Promise((ok) => setTimeout(ok, 450));
    if (P !== p) return { ok: false, fout: 'gestopt' };
    const r = p.hulp.doe(actie, g); neemProef(r); return r;
  }
  const n = ++vraagNr, sleutel = B.sleutel, r = await MR.roepHulp(actie, Object.assign({}, g, sleutel ? { sleutel } : null));
  if (sleutel !== B.sleutel) return { ok: false, fout: 'gestopt' }; // intussen uitgelogd of iemand anders
  const stand = keurStand(r);
  if (stand && n >= klaarNr) { klaarNr = n; if (r.sleutel) B = Object.assign(LEEG(), { sleutel: r.sleutel }); Object.assign(B, { stand, op: Date.now() }); storing = ''; bewaar(); }
  if (Array.isArray(r.mensen)) M = lijst(r.mensen, (p) => { const w = keurWie(p); return w && Object.assign(w, { heeftCode: p.heeftCode === true, gebruikt: tekst(p.gebruikt, 40), eigenaar: p.eigenaar === true }); });
  if (r.fout === 'sleutel') logUit('Je bent uitgelogd op deze telefoon. Vul je eigen code opnieuw in, of vraag een nieuwe.');
  return r;
}
// Rustig bijwerken op de achtergrond. Loopt er al iets, dan komt de nieuwe stand daar vanzelf bij.
async function haal() {
  if (bezig || document.hidden || P || !B.sleutel || MR.magRuilen() !== 'aan') return;
  gehaald = Date.now(); const r = await vraagHulp('stand'); if (r.fout === 'gestopt') return;
  storing = r.ok ? '' : r.fout === 'offline' ? 'Je hebt geen internet.' : r.fout === 'later' ? 'Het ophalen lukt nu niet.' : '';
  ververs();
}
const FOUT = {
  offline: 'Je hebt geen internet. Er is niets verstuurd.', later: 'Het lukt nu niet. Probeer het zo nog eens.', veranderd: 'Dit is net veranderd. Kijk nog eens goed.', bezet: 'Een van deze diensten zit al in een andere ruil.',
  'mag niet': 'Dit kan niet meer. Misschien is de dienst al begonnen.', vol: 'Dit zijn er te veel. Trek een voorstel in, of probeer het later.', verzoek: 'Zo kan het niet. Kies iets anders.', code: 'De app-code is veranderd. Vul eerst de nieuwe in.',
  sleutel: 'Je bent uitgelogd. Log opnieuw in.'
};
const duur = (s) => s > 5400 ? `${Math.round(s / 3600)} uur` : s > 90 ? `${Math.ceil(s / 60)} minuten` : 'een minuut';
const foutTekst = (r) => r.fout === 'wacht' ? r.over ? `Wacht nog ${duur(r.over)} en probeer het dan opnieuw.` : 'Dat kan nu nog niet. Probeer het later.' : FOUT[r.fout] || 'Ruilen staat nu niet aan.';
// Zolang er iets onderweg is, doen de andere knoppen op dat scherm het niet, en dat zie je ook. Zo lijkt nooit iets geannuleerd terwijl het al verstuurd is.
const SLOT = '#ruilen,#ruilvenster,#chef,#inst-ruil,#ikvak', VRIJ = '[data-sluit],[data-thema]';
function slot(dicht) {
  bezig = dicht; $$(SLOT).forEach((e) => { e.classList.toggle('stuurt', dicht); $$(dicht ? `button:not(.bezig,[aria-disabled],${VRIJ})` : 'button[data-slot]', e).forEach((b) => { if (dicht) { b.dataset.slot = ''; b.setAttribute('aria-disabled', 'true'); } else { delete b.dataset.slot; b.removeAttribute('aria-disabled'); } }); });
}
document.addEventListener('click', (e) => { const b = bezig && e.target.closest('button'); if (b && b.closest('.stuurt') && !b.matches(VRIJ)) { e.preventDefault(); e.stopPropagation(); } }, true);
function draai(b, aan) { if (!b) return; b.classList.toggle('bezig', aan); if (aan) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy'); }
// Stuurt een keuze op, precies een keer. b = de knop waar je op tikte. o.al() = is het toch al gebeurd? Dan kwam alleen het antwoord niet aan.
async function doe(b, actie, g, o = {}) {
  if (bezig) return; draai(b, true); slot(true);
  let r = await vraagHulp(actie, g);
  if (!r.ok && o.al && r.fout === 'later') { const n = await vraagHulp('stand'); if (n.ok && o.al()) r = n; }
  else if (!r.ok && o.al && r.fout === 'veranderd' && S() && o.al()) r = { ok: true };
  draai(b, false); if (r.ok && o.toon) await o.toon(r);
  slot(false);
  if (r.fout === 'gestopt') { ververs(true); return; }
  if (r.ok) { if (o.goed) o.goed(r); ververs(true); if (o.zeg) MR.sein(o.zeg); return; }
  ververs(true); if (r.fout === 'sleutel') return;
  if (o.mis) o.mis(foutTekst(r), r); else MR.sein(foutTekst(r));
}

/* ---------- Tekst ---------- */
const wieNaam = (p) => p ? MR.toonNaam(p.naam) : '';
const chef = () => (S() && S().chef) || 'je chef';
const groot = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dag = (d) => MR.dagTitel(d.datum).toLowerCase().replace(/(\d) /, '$1\u00a0'), kort = (d) => MR.datumTekst(d.datum, true);
const tijden = (d) => `${tijd(d.begin)} tot ${tijd(d.eind)}`, voluit = (d) => `${dag(d)}, ${tijden(d)}`;
const zelfde = (a, b) => a === b || (!!a && !!b && a.datum === b.datum && a.begin === b.begin && a.eind === b.eind);
const duurVan = (d) => uren(MR.minuten([Object.assign({ status: 'werk' }, d)])) + ' uur';
function wanneer(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const n = (x) => String(x).padStart(2, '0'), om = `${n(d.getHours())}:${n(d.getMinutes())}`, dg = `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}`, g = new Date(); g.setDate(g.getDate() - 1);
  return dg === MR.nuKlok().datum ? 'vandaag ' + om : g.toDateString() === d.toDateString() ? 'gisteren ' + om : MR.datumTekst(dg) + ' ' + om;
}
// Wat er voor jou verandert, in een gewone zin. Zo kan niemand zich vergissen in wie wat geeft.
function gevolg(geef, krijg, wie) {
  const nogMeer = geef && Slim.staatNog(MR.weken(), ikNaam(), geef, sl) && Slim.kan(MR.weken(), ikNaam(), geef, geef, sl).werktAl.length > 0, die = geef && dag(geef) + (nogMeer ? ` van ${tijden(geef)}` : '');
  if (geef && krijg) return geef.datum === krijg.datum ? `Jij werkt dan op ${dag(geef)} van ${tijden(krijg)}, niet meer van ${tijden(geef)}.` : `Jij werkt dan op ${dag(krijg)}, en niet op ${die}.`;
  return geef ? `${wie || 'Je collega'} werkt dan op ${die}, en jij niet.` : `Jij werkt dan ook op ${dag(krijg)}.`;
}

/* ---------- Kan deze ruil wel? ---------- */
// Kijkt in het rooster. l = zinnen, hard = zo kan het eigenlijk niet.
function bezwaren(geef, krijg, ander) {
  const W = MR.weken(), l = [], had = new Set(); let hard = false; const zeg = (t, h2) => { if (!had.has(t)) { had.add(t); l.push(t); } if (h2) hard = true; };
  const wie = ander && wieNaam(ander), op = (d) => MR.datumTekst(d.datum);
  if (geef && Slim.staatNog(W, ikNaam(), geef, sl) === false) zeg(`Jouw dienst van ${op(geef)} staat niet meer zo in het rooster.`, true);
  if (krijg && ander && Slim.staatNog(W, ander.naam, krijg, sl) === false) zeg(`De dienst van ${wie} op ${op(krijg)} staat niet meer zo in het rooster.`, true);
  const kijk = (naam, dienst, weg, jij) => {
    const k = Slim.kan(W, naam, dienst, weg, sl), w = jij ? 'Jij' : wie, b = k.werktAl.map(tijden);
    if (k.botst) zeg(`${w} werkt op ${op(dienst)} al van ${lijstje(b)}.`, true); else if (b.length) zeg(`${w} werkt op ${op(dienst)} ook al van ${lijstje(b)}.`);
    if (k.vrij) zeg(jij ? `Jij hebt ${op(dienst)} vrij gevraagd.` : `${w} heeft ${op(dienst)} vrij gevraagd.`);
    if (k.geenRooster) zeg(`Van ${op(dienst)} is er nog geen rooster.`); else if (k.onbekend) zeg(jij ? `Jouw tijd op ${op(dienst)} is niet duidelijk.` : `De tijd van ${w} op ${op(dienst)} is niet duidelijk.`);
  };
  const bijna = krijg && S().ruilen.filter((t) => t.status === 'wacht').map(blik).find((v) => v.doet && v.krijg && v.krijg.datum === krijg.datum && !(zelfde(v.krijg, krijg) && ander && v.ander.id === ander.id));
  if (bijna) zeg(`Je krijgt op ${op(krijg)} misschien al een andere dienst. Dat wacht nog op ${chef()}.`);
  if (krijg) kijk(ikNaam(), krijg, geef, true); if (geef && ander) kijk(ander.naam, geef, krijg, false);
  return { l, hard };
}
function urenTekst(geef, krijg) {
  return Slim.urenEffect(MR.weken(), ikNaam(), geef, krijg, MR.st.pauze, sl).map((w) => h('li', null, icoon('rooster'), h('span', null, `Week ${w.week}: `, w.voor === w.na ? `je houdt ${uren(w.na)}\u00a0uur` : ['van ', uren(w.voor), ' naar ', h('b', null, uren(w.na) + '\u00a0uur')])));
}
const letLijst = (l) => l.map((t) => h('li.let', null, icoon('letop'), h('span', null, t)));
function checks(geef, krijg, ander, ook) {
  const b = bezwaren(geef, krijg, ander);
  return h('ul.checks', null, letLijst(b.l), !b.l.length && ander && h('li', null, icoon('vink'), h('span', null, geef && krijg ? 'Jullie kunnen allebei' : geef ? `${wieNaam(ander)} kan dan` : 'Jij kunt dan')), ook, urenTekst(geef, krijg));
}

/* ---------- Kaarten op tafel ---------- */
// Een dienst als speelkaart. o = { mijn, klein, doe, let, uit, label, k }
function kaartje(d, o = {}) {
  const [, nr, mnd] = kort(d).split(' '), week = MR.dagTitel(d.datum).split(' ')[0], b = h((o.doe ? 'button' : 'div') + '.rk', { klas: (o.mijn ? 'om ' : '') + (o.klein ? 'klein ' : '') + (o.uit ? 'uit' : ''), 'aria-disabled': o.uit ? 'true' : null, 'data-k': o.k || null },
    h('span.sr', null, `${o.label ? o.label + ': ' : ''}${voluit(d)}${o.let ? '. ' + o.let : ''}`),
    h('span.voor', { 'aria-hidden': 'true' }, o.klein ? h('span.rd', null, kort(d)) : [h('span.rd', null, week), h('span.rn', null, nr, h('small', null, mnd))], h('span.rt', null, MR.van(d)), !o.klein && h('span.ru', { klas: o.let ? 'let' : '' }, o.let || duurVan(d))));
  if (o.doe) b.onclick = () => o.doe(b); return b;
}
const leeg = (t, o = {}) => { const b = h((o.doe ? 'button' : 'div') + '.rk.leeg', { klas: (o.klein ? 'klein ' : '') + (o.wacht ? 'wacht' : ''), 'data-k': o.k || null }, o.label && h('span.sr', null, o.label + ': '), h('span', null, t)); if (o.doe) b.onclick = () => o.doe(b); return b; };
const kant = (label, el) => h('div.kant', null, h('span.kl', { 'aria-hidden': 'true' }, label), el);
function tafel(links, rechts, teken, klein, voorbij) { return h('div.tafel', { klas: (klein ? 'klein ' : '') + (voorbij ? 'oudtafel' : '') }, kant(...links), h('span.teken', { 'aria-hidden': 'true' }, icoon(teken)), kant(...rechts)); }
// De twee kaarten van een ruil. Is hij goedgekeurd, dan liggen ze omgewisseld: wat nu van jou is ligt links.
function tafelVan(v, klein) {
  const { geef, krijg, t } = v, los = isLos(v), af = ['afgewezen', 'ingetrokken', 'nee', 'verlopen', 'vervallen'].includes(t.status);
  if (t.status === 'goed' && !los) {
    const l = ['Nu van jou', krijg ? kaartje(krijg, { mijn: true, klein, label: 'Nu van jou' }) : leeg('Niets', { klein })], r = [`Nu van ${wieNaam(v.ander)}`, geef ? kaartje(geef, { klein, label: `Nu van ${wieNaam(v.ander)}` }) : leeg('Niets', { klein })];
    return tafel(l, r, 'vink', klein);
  }
  const L = los ? 'Jij gaf' : af ? 'Jij zou geven' : 'Jij geeft', R = los ? 'Jij kreeg' : af ? 'Jij zou krijgen' : 'Jij krijgt', open = v.oproep && !af;
  return tafel([L, geef ? kaartje(geef, { mijn: true, klein, label: L }) : leeg(open && !v.bod ? 'Kies jij' : 'Niets', { klein, label: L })], [R, krijg ? kaartje(krijg, { klein, label: R }) : leeg(open ? 'Wie biedt?' : 'Niets', { klein, label: R })], knelt(v) ? 'letop' : af ? 'kruis' : geef && krijg ? 'ruil' : geef ? open ? 'ruil' : 'rechts' : open && !v.bod ? 'ruil' : 'links', klein, af);
}
// Kaarten schuiven van plek naar plek. Van = waar hij lag (een vierkant op het scherm).
function vlieg(el, van, ms) {
  if (!el || !van) return; const n = el.getBoundingClientRect(); if (!n.width) return;
  an(el, [{ transform: `translate(${van.left + van.width / 2 - n.left - n.width / 2}px,${van.top + van.height / 2 - n.top - n.height / 2}px) scale(${Math.min(1.2, van.width / n.width)}) rotate(-3deg)`, zIndex: 9 }, { transform: 'none', zIndex: 9 }], ms || 560, 0, { easing: VEER });
}
// Afgesproken: de twee kaarten wisselen van plek. Geeft een belofte die klaar is als ze liggen.
function wissel(tf, terug) {
  const [a, b] = tf ? $$('.rk', tf) : []; if (!a || !b || MR.rust.matches || document.hidden) return Promise.resolve();
  const d = b.getBoundingClientRect().left - a.getBoundingClientRect().left, boog = (x, y, r) => terug ? [{ transform: `translateX(${x}px)` }, { transform: `translate(${x / 2}px,${y}px) rotate(${r}deg)`, offset: .45 }, { transform: 'none' }] : [{ transform: 'none' }, { transform: `translate(${x / 2}px,${y}px) rotate(${r}deg)`, offset: .45 }, { transform: `translateX(${x}px)` }];
  const teken = $('.teken', tf); if (!terug && teken) teken.replaceChildren(icoon('vink'));
  an(teken, [{ scale: '1' }, { scale: '.4', offset: .4 }, { scale: '1.15', offset: .8 }, { scale: '1' }], 620, 0, { easing: 'ease-out' });
  const o = { easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'both' }, x = an(a, boog(d, -16, 5), 620, 0, o); an(b, boog(-d, 16, -5), 620, 0, o);
  return new Promise((ok) => klaar(x, () => setTimeout(ok, terug ? 0 : 260)));
}

/* ---------- De ruilen, van jou uit gezien ---------- */
const loopt = (t) => t.status === 'open' || t.status === 'wacht';
function blik(t) {
  const ik = ikId(), eigen = t.van.id === ik, oproep = t.soort === 'oproep' && !t.aan, bod = t.biedingen.find((b) => b.van.id === ik && !eigen) || null, v = { t, eigen, oproep, bod, doet: eigen || (!!t.aan && t.aan.id === ik) };
  if (oproep) return Object.assign(v, { ander: eigen ? null : t.van, geef: eigen ? t.geef : bod ? bod.krijg : null, krijg: eigen ? null : t.geef });
  return Object.assign(v, { ander: eigen ? t.aan : t.van, geef: eigen ? t.geef : t.krijg, krijg: eigen ? t.krijg : t.geef });
}
const laatste = (t) => t.verloop[t.verloop.length - 1] || {};
const doorMij = (t) => laatste(t).wie === ikId() && ['nee', 'intrekken'].includes(laatste(t).wat);
// Vervallen omdat jij met diezelfde dienst iets anders afsprak: dat weet je al.
const doorAfspraak = (v) => v.t.status === 'vervallen' && !!v.geef && S().ruilen.some((t) => { if (t.id === v.t.id || !['wacht', 'goed'].includes(t.status)) return false; const o = blik(t); return o.doet && zelfde(o.geef, v.geef); });
// Goedgekeurd, maar daarna kwam er een rooster waar de ruil niet meer in past. De app toont dan Excel, dus dat moet je weten.
const isLos = (v) => v.t.status === 'goed' && v.doet && MR.losse().includes(v.t.id) && [v.geef, v.krijg].some((d) => d && d.datum >= MR.nuKlok().datum);
// Jullie zijn het eens, maar voordat de chef besliste kwam er een ander rooster. Staat de ruil daar al in, dan was de chef gewoon sneller met Excel.
function pastNiet(v) {
  if (v.t.status !== 'wacht' || !v.doet || !v.ander) return false; const mist = (naam, d) => !!d && Slim.staatNog(MR.weken(), naam, d, sl) === false;
  return (mist(ikNaam(), v.geef) || mist(v.ander.naam, v.krijg)) && (mist(v.ander.naam, v.geef) || mist(ikNaam(), v.krijg));
}
const knelt = (v) => isLos(v) || pastNiet(v);
function indeling() {
  const uit = { los: [], beurt: [], ander: [], chef: [], oproep: [], nieuws: [], klaar: [] }; if (!binnenIn()) return uit;
  S().ruilen.map(blik).forEach((v) => {
    const { t } = v; let waar; if (!loopt(t) && !v.doet && !v.bod) return; // een oproep waar jij niet op reageerde: gewoon weg
    if (knelt(v)) waar = 'los'; else if (!loopt(t)) waar = !gezien()[t.id] && !doorMij(t) && !doorAfspraak(v) ? 'nieuws' : 'klaar';
    else if (t.status === 'wacht') waar = 'chef'; else if (t.beurt === ikId()) waar = 'beurt'; else waar = v.doet || v.bod ? 'ander' : 'oproep';
    uit[waar].push(v);
  });
  const eerst = (v) => [v.geef, v.krijg].filter(Boolean).map((d) => d.datum).sort()[0] || ''; ['beurt', 'ander', 'chef', 'oproep'].forEach((k) => uit[k].sort((a, b) => eerst(a) < eerst(b) ? -1 : 1));
  return uit;
}
const zoek = (id) => { const t = S() && S().ruilen.find((x) => x.id === id); return t ? blik(t) : null; };
// Zit deze dienst al in een ruil die op de chef wacht?
const vast = (id, d) => S().ruilen.some((t) => t.status === 'wacht' && t.aan && ((t.van.id === id && zelfde(t.geef, d)) || (t.aan.id === id && t.krijg && zelfde(t.krijg, d))));
function aantalBij() { const d = indeling(); MR.aantal(d.beurt.length + d.chef.filter((v) => v.t.mail === 'fout').length + (opRuil() && !F ? 0 : d.nieuws.length + d.los.filter((v) => !gezien()['los' + v.t.id]).length + d.oproep.filter((v) => !gezien()['op' + v.t.id]).length)); }
// Een uitslag blijft bovenaan staan zolang je op dit scherm bent. Daarna gaat hij naar "Eerdere ruilen".
// nogNiet = dit scherm is nog niet open geweest: een oproep blijft dan meetellen in het bolletje.
function allesGezien(nogNiet) {
  if (!binnenIn()) return; const g = gezien(), ids = new Set(S().ruilen.map((t) => t.id)); let om = false;
  for (const id in g) if (!ids.has(id.replace(/^(los|op)/, ''))) { delete g[id]; om = true; }
  const zet = (k) => { if (!g[k]) { g[k] = 1; om = true; } };
  S().ruilen.map(blik).forEach((v) => { if (!loopt(v.t)) zet(v.t.id); if (knelt(v)) zet('los' + v.t.id); if (v.oproep && !v.eigen && loopt(v.t) && !nogNiet) zet('op' + v.t.id); });
  if (om && !P) bewaar();
}
const KOP = (v) => v.oproep ? v.eigen ? 'Jouw oproep' : `Oproep van ${wieNaam(v.ander)}` : v.geef && v.krijg ? `Ruil met ${wieNaam(v.ander)}` : v.geef ? `Weggeven aan ${wieNaam(v.ander)}` : `Overnemen van ${wieNaam(v.ander)}`;
// Een zin: hoe staat het ervoor en wat gebeurt er nu?
function zin(v) {
  const { t, eigen } = v, wie = wieNaam(v.ander), n = t.biedingen.length, C = chef(), l = laatste(t);
  if (t.status === 'open') {
    if (v.oproep) return eigen ? n ? n === 1 ? `${wieNaam(t.biedingen[0].van)} heeft gereageerd. Bekijk het en kies.` : `${n} collega's hebben gereageerd. Kies er één.` : 'Iedereen met een eigen code ziet deze oproep. Nog geen reacties.' : v.bod ? `Je hebt gereageerd. Nu kiest ${wie}.` : `${wie} zoekt iemand voor deze dienst.`;
    if (t.beurt !== ikId()) return `${wie} moet nog ja of nee zeggen.`;
    return l.wat === 'tegenbod' ? `${wie} stelt iets anders voor.` : v.krijg && v.geef ? `${wie} wil met jou ruilen.` : `${wie} vraagt of jij deze dienst overneemt.`;
  }
  if (t.status === 'wacht') return pastNiet(v) ? 'Het rooster is veranderd, dus deze ruil klopt niet meer. Trek hem in en maak een nieuwe.' : t.mail === 'fout' ? `Jullie zijn het eens, maar de mail naar ${C} kon niet weg.` : `Jullie zijn het eens. Nu beslist ${C} nog. Tot die tijd blijft het rooster zoals het is.`;
  if (t.status === 'goed') return MR.losse().includes(t.id) ? `${groot(C)} vond dit goed, maar in het nieuwste rooster klopt de ruil niet meer. Vraag ${C} wat er nu geldt.` : `${groot(C)} vindt het goed. Het rooster is aangepast.`;
  if (t.status === 'nee') return `${groot(C)} vindt het niet goed.${t.reden ? ` "${t.reden}"` : ''}`;
  if (t.status === 'afgewezen') return doorMij(t) ? 'Jij zei nee.' : `${wie || wieNaam(t.van)} wil dit niet.`;
  if (t.status === 'ingetrokken') return doorMij(t) ? 'Jij hebt dit ingetrokken.' : `${wie || wieNaam(t.van)} heeft dit ingetrokken.`;
  return t.status === 'verlopen' ? 'Te laat: de dienst is al begonnen.' : t.reden || 'Deze ruil gaat niet meer door.';
}

/* ---------- Knoppen ---------- */
// klas zoals '.knop.vol'. Een .knop krijgt ook het streepje dat loopt tijdens het versturen.
function knop(t, klas, f, eig) { const b = h('button' + klas, eig, /\.knop/.test(klas) ? [Array.isArray(t) ? [t[0], h('span', null, t[1])] : h('span', null, t), h('i.loop')] : t); b.onclick = () => f(b); return b; }
// Eerst nog een keer vragen, op dezelfde plek. nee = wat er nog moet gebeuren als je toch niet wilt.
function zeker(vak, vraag, ja, f, nee) {
  const was = [...vak.childNodes], van = document.activeElement, terug = () => { vak.replaceChildren(...was); if (nee) nee(); const b = vak !== van && vak.contains(van) ? van : $('button', vak); if (b) b.focus({ preventScroll: true }); };
  vak.replaceChildren(h('p.vraagje', { role: 'alert' }, vraag), knop(ja, '.knop', f, { 'data-k': 'zeker' }), knop('Toch niet', '.knop.licht', terug)); $('.knop.licht', vak).focus({ preventScroll: true });
}

/* ---------- Overzicht ---------- */
const wat = (v) => ({ id: v.t.id, rev: v.t.rev });
const isWacht = (id) => () => { const v = zoek(id); return !!v && (v.t.status === 'wacht' || v.t.status === 'goed') && v.doet; };
function akkoord(b, v) {
  const mat = b.closest('.mat,.inhoud');
  doe(b, 'antwoord', Object.assign(wat(v), { keus: 'ja' }), { al: isWacht(v.t.id), toon: () => wissel($('.tafel', mat)), goed: () => { sluitBlad(); const n = zoek(v.t.id); MR.sein(n && n.t.mail === 'fout' ? `Jullie zijn het eens, maar de mail naar ${chef()} kon niet weg.` : `Afgesproken. ${groot(chef())} krijgt een mail en beslist.`); } });
}
const zegNee = (b, v) => doe(b, 'antwoord', Object.assign(wat(v), { keus: 'nee' }), { al: () => { const n = zoek(v.t.id); return !!n && n.t.status === 'afgewezen'; }, goed: sluitBlad, zeg: `${wieNaam(v.ander)} ziet dat je niet wilt.` });
function trekIn(b, v) {
  doe(b, 'intrekken', wat(v), { al: () => { const n = zoek(v.t.id); return !n || (v.doet ? n.t.status === 'ingetrokken' : !n.bod); }, goed: sluitBlad, zeg: v.doet ? 'Ingetrokken.' : 'Je reactie is weg.' });
}
const opnieuw = (b, v) => doe(b, 'herinner', { id: v.t.id }, { goed: () => { const n = zoek(v.t.id); if (n && n.t.mail === 'fout') { MR.sein('De mail kon weer niet weg. Probeer het morgen nog eens.'); return; } sluitBlad(); MR.sein(`De mail naar ${chef()} is verstuurd.`); },
  mis: (t, r) => MR.sein(r.fout === 'wacht' ? `${groot(chef())} heeft net al een mail gehad. Morgen kan het weer.` : t) });
const praat = (v) => v.t.bericht && h('blockquote', { klas: v.t.van.id === ikId() ? 'mijn' : '' }, h('span.sr', null, `${v.eigen ? 'Jij schrijft' : wieNaam(v.t.van) + ' schrijft'}: `), v.t.bericht);
// Wat er anders is dan het vorige voorstel.
function eerst(v) {
  const l = v.t.verloop.filter((s) => s.geef), nu = l[l.length - 1], was = l[l.length - 2]; if (v.t.status !== 'open' || !was || nu.wat !== 'tegenbod') return null;
  const mijnToen = v.eigen ? was.geef : was.krijg, hunToen = v.eigen ? was.krijg : was.geef, t = [];
  if (!zelfde(mijnToen, v.geef)) t.push(`jij geeft ${mijnToen ? voluit(mijnToen) : 'niets'}`); if (!zelfde(hunToen, v.krijg)) t.push(`jij krijgt ${hunToen ? voluit(hunToen) : 'niets'}`);
  return t.length > 0 && h('p.stil.was', null, `Eerst was het: ${lijstje(t)}.`);
}
// Jij bent aan de beurt: alles staat open en je kunt meteen kiezen.
function groteRuil(v) {
  const { t } = v; if (v.oproep) return eigenOproep(v);
  // Kan het echt niet (iemand werkt dan al, of de dienst is er niet meer), dan is er ook geen Akkoord.
  const b = bezwaren(v.geef, v.krijg, v.ander), knoppen = h('div.knoppen', null, !b.hard && knop('Akkoord', '.knop', (x) => akkoord(x, v), { 'data-k': 'ja' + t.id }),
    knop('Ander voorstel', '.knop.licht', () => beginTegen(v), { 'data-k': 'anders' + t.id }), knop('Nee', '.knop.licht', () => zeker(knoppen, `Zeker weten? ${wieNaam(v.ander)} ziet dan dat je niet wilt.`, 'Ja, zeg nee', (x) => zegNee(x, v)), { 'data-k': 'nee' + t.id }));
  return h('article.mat', { 'data-id': t.id, 'data-rev': t.rev, 'aria-label': KOP(v) }, h('h3', null, zin(v)), !v.eigen && praat(v), tafelVan(v), h('p.gevolg', null, gevolg(v.geef, v.krijg, wieNaam(v.ander))), eerst(v), checks(v.geef, v.krijg, v.ander), knoppen);
}
function eigenOproep(v) {
  return h('article.mat', { 'data-id': v.t.id, 'data-rev': v.t.rev, 'aria-label': KOP(v) }, h('h3', null, zin(v)), h('div.oproep', null, kaartje(v.geef, { mijn: true, klein: true, label: 'Jij geeft' }), h('ul', null, v.t.biedingen.map((b) => h('li', null, knop([h('span', null, h('strong', null, wieNaam(b.van)), b.krijg ? [h('small', null, 'Jij krijgt ' + kort(b.krijg)), h('small', null, MR.van(b.krijg))] : h('small', null, 'Neemt hem over')), icoon('rechts', 'pijltje')], '.bieder', () => toonBod(v.t.id, b.id), { 'data-k': 'bod' + b.id }))))),
    knop('Trek je oproep in', '.tekstknop', () => openRuil(v.t.id), { 'data-k': 'in' + v.t.id }));
}
// De rest is een rustige kaart. Tik erop voor alles erover.
function kleineRuil(v, extra) {
  const b = h('button.mat.klein', { 'data-id': v.t.id, 'data-k': 'r' + v.t.id }, h('span.kop1', null, h('strong', null, KOP(v)), icoon('rechts', 'pijltje')), tafelVan(v, true), h('span.zin', { klas: (v.t.mail === 'fout' && v.t.status === 'wacht') || knelt(v) ? 'let' : '' }, zin(v)));
  b.onclick = () => openRuil(v.t.id); return extra ? h('div.metknop', null, b, extra) : b;
}
function naarMail() { MR.naar('inst'); const m = $('.mailstuk'), i = m && $('input', m); if (!m) return; m.scrollIntoView({ block: 'center' }); if (i) i.focus({ preventScroll: true }); }
const deel = (titel, l, f) => l.length > 0 && h('section.deel', null, h('h2', null, titel), l.map(f));
function overzicht() {
  const d = indeling(), mis = d.chef.some((v) => v.t.mail === 'fout'), wacht = d.beurt.length > 0 || mis, niets = !Object.values(d).some((l) => l.length), nieuw = knop([icoon('plus'), 'Nieuwe ruil'], wacht ? '.knop.licht.vol' : '.knop.vol', () => beginNieuw(), { 'data-k': 'nieuw' });
  const bijChef = deel(`Wacht op ${chef()}`, d.chef, (v) => kleineRuil(v, v.t.mail === 'fout' && knop('Stuur de mail opnieuw', '.knop.vol', (b) => opnieuw(b, v), { 'data-k': 'weer' + v.t.id })));
  return h('div.ruilblad', null, P && h('p.stil.voorbeeldzin', null, 'Probeer het gerust. Deze collega\'s zijn verzonnen en antwoorden vanzelf.'), !P && storing && h('p.letop', { role: 'status' }, `${storing} Dit is de stand van ${wanneer(new Date(B.op).toISOString())}.`),
    niets ? h('section.mat.begin', null, tafel(['', h('div.rk.om.nep')], ['', h('div.rk.nep')], 'ruil'), h('h2', null, 'Ik geef jou dit, geef jij mij dan dat?'), h('p', null, `Kies een dienst die je kwijt wilt en leg er één van een collega tegenover. Zijn jullie het eens, dan beslist ${chef()}. Pas daarna is de ruil echt.`), nieuw) : nieuw,
    deel('Jij bent aan de beurt', d.beurt, groteRuil), mis && bijChef, deel('Klopt dit nog?', d.los, (v) => kleineRuil(v)), deel('Net binnen', d.nieuws, (v) => kleineRuil(v)), deel('Wacht op de ander', d.ander, (v) => kleineRuil(v)),
    !mis && bijChef, deel('Wie wil deze dienst?', d.oproep, (v) => kleineRuil(v)),
    d.klaar.length > 0 && h('details.meer.oud', { 'data-k': 'oud' }, h('summary', { 'data-k': 'oudkop' }, `Eerdere ruilen: ${d.klaar.length}`, icoon('neer', 'pijltje')), d.klaar.slice(0, 30).map((v) => kleineRuil(v))),
    !P && !S().ik.mail && knop('Krijg een mail als er iets gebeurt', '.tekstknop.mailtip', naarMail, { 'data-k': 'mailtip' }));
}

/* ---------- Het venster met een ruil ---------- */
const blad = MR.maakVenster('ruilvenster', ''); let bladVan = null; // { titel, maak, id }: tekent zichzelf opnieuw als er iets verandert
blad.venster.addEventListener('close', () => { if (!blad.venster.open) bladVan = null; });
const sluitBlad = () => blad.venster.open ? MR.sluit(blad.venster) : Promise.resolve();
const naarTitel = () => { blad.titel.tabIndex = -1; blad.titel.focus({ preventScroll: true }); };
function vulBlad() {
  const x = bladVan && bladVan.maak(); if (!x) { sluitBlad(); return; }
  const n = h('div.pot', null, x), oud = $('.pot', blad.inhoud), f = document.activeElement, had = blad.inhoud.contains(f), k = had && f.dataset.k; if (oud && oud.isEqualNode(n)) return;
  blad.titel.textContent = bladVan.titel(); blad.inhoud.replaceChildren(n);
  if (had) { const b = k && $(`[data-k="${CSS.escape(k)}"]`, n); if (b) b.focus({ preventScroll: true }); else naarTitel(); }
}
function openBlad(titel, maak) { bladVan = { titel, maak }; blad.inhoud.replaceChildren(); vulBlad(); if (!bladVan) return; MR.openVenster(blad.venster); if (!blad.venster.contains(document.activeElement)) naarTitel(); }
const HOE = { voorstel: ['stelde dit voor', 'stelde dit voor'], ja: ['zei ja', 'zei ja'], nee: ['zei nee', 'zei nee'], tegenbod: ['stelde iets anders voor', 'stelde iets anders voor'], intrekken: ['trok het in', 'trok het in'], chefgoed: ['', 'vond het goed'], chefnee: ['', 'vond het niet goed'] };
function verloop(v) {
  const wie = (id) => id === 'chef' ? groot(chef()) : id === ikId() ? 'Jij' : wieNaam([v.t.van, v.t.aan].concat(v.t.biedingen.map((b) => b.van)).find((p) => p && p.id === id) || { naam: 'Je collega' });
  return h('ol.verloop', null, v.t.verloop.map((s) => { const jij = s.wie === ikId(), t = s.wat === 'kies' ? jij ? `koos ${wieNaam(v.ander)}` : 'koos jou' : (HOE[s.wat] || ['deed iets', 'deed iets'])[jij ? 0 : 1]; return h('li', null, h('span', null, `${wie(s.wie)} ${t}`), h('small', null, wanneer(s.op))); }));
}
function openRuil(id) {
  openBlad(() => KOP(zoek(id)), () => {
    const v = zoek(id); if (!v) return null; const { t } = v, open = t.status === 'open', l = [tafelVan(v), h('p.gevolg', null, zin(v))];
    if (loopt(t) && (v.geef || v.krijg) && !v.oproep) l.push(h('p', null, gevolg(v.geef, v.krijg, wieNaam(v.ander))));
    if (praat(v)) l.push(praat(v)); if (loopt(t) && (!v.oproep || !v.eigen)) l.push(checks(v.geef, v.krijg, v.ander));
    const k = h('div.knoppen.onder1'), trek = (t2, vraag) => knop(t2, '.knop.licht', () => zeker(k, vraag, 'Ja, trek in', (b) => trekIn(b, v)));
    if (open && v.oproep && !v.eigen) { // hem gewoon overnemen, of er een dienst van jou voor teruggeven
      const over = !bezwaren(null, t.geef, v.ander).hard, ruil = Slim.staatNog(MR.weken(), v.ander.naam, t.geef, sl) !== false && mijne().some((d) => !waaromNiet(d, t.geef, v.ander)), al = v.bod && !v.bod.krijg;
      if (over && !al) k.append(knop('Ik neem hem over', v.bod ? '.knop.licht' : '.knop', () => sluitBlad().then(() => beginBod(v, true)), { 'data-k': 'over' }));
      if (ruil) k.append(knop(v.bod && !al ? 'Geef een andere dienst' : 'Ik wil ruilen', v.bod || over ? '.knop.licht' : '.knop', () => sluitBlad().then(() => beginBod(v)), { 'data-k': 'ruil' }));
    }
    if (open && v.bod) k.append(trek('Trek je reactie in', 'Zeker weten? Je reactie gaat dan weg.'));
    else if (open && v.doet && t.beurt !== ikId()) k.append(trek('Trek in', v.oproep ? 'Zeker weten? Je oproep gaat dan weg.' : `Zeker weten? Je voorstel aan ${wieNaam(v.ander)} gaat dan weg.`));
    else if (open && v.oproep && v.eigen) k.append(trek('Trek je oproep in', 'Zeker weten? Ook de reacties gaan dan weg.'));
    if (t.status === 'wacht' && !pastNiet(v) && (t.mail === 'fout' || Date.now() - new Date(laatste(t).op) > 864e5)) k.append(knop(t.mail === 'fout' ? 'Stuur de mail opnieuw' : `Herinner ${chef()}`, t.mail === 'fout' ? '.knop' : '.knop.licht', (b) => opnieuw(b, v))); // een dag wachten met herinneren
    if (t.status === 'wacht') k.append(trek('Trek in', 'Zeker weten? Dan gaat de ruil niet door.'));
    if (t.status === 'goed' && v.krijg && MR.weken().some((w) => w.dagen.some((d) => d.datum === v.krijg.datum))) k.append(knop('Bekijk in je rooster', '.knop.licht', () => sluitBlad().then(() => MR.naarDag(v.krijg.datum))));
    if (k.childNodes.length) l.push(k); if (v.doet) l.push(verloop(v)); return l;
  });
}
// Een reactie op jouw oproep: eerst goed bekijken, dan kiezen.
function toonBod(id, bodId) {
  openBlad(() => 'Reactie op je oproep', () => {
    const v = zoek(id), b = v && v.t.status === 'open' && v.t.biedingen.find((x) => x.id === bodId); if (!b) return null; const wie = wieNaam(b.van), kan = !bezwaren(v.geef, b.krijg, b.van).hard;
    return [h('h3', null, b.krijg ? `${wie} wil hem ruilen` : `${wie} neemt hem over`), tafel(['Jij geeft', kaartje(v.geef, { mijn: true, label: 'Jij geeft' })], ['Jij krijgt', b.krijg ? kaartje(b.krijg, { label: 'Jij krijgt' }) : leeg('Niets', { label: 'Jij krijgt' })], b.krijg ? 'ruil' : 'rechts'),
      h('p.gevolg', null, gevolg(v.geef, b.krijg, wie)), checks(v.geef, b.krijg, b.van),
      !kan ? h('p.letop', null, 'Zo kan het niet. Kies iemand anders, of wacht op een andere reactie.') : h('div.knoppen.onder1', null, knop(`Kies ${wie}`, '.knop', (x) => doe(x, 'kies', { id, rev: v.t.rev, bod: bodId }, { al: isWacht(id), toon: () => b.krijg && wissel($('.tafel', blad.inhoud)), goed: () => { sluitBlad(); MR.sein(`Afgesproken met ${wie}. ${groot(chef())} krijgt een mail en beslist.`); } })))];
  });
}

/* ---------- Een voorstel maken ---------- */
// F = { soort: 'nieuw'|'tegen'|'bod', t, pad: [stappen], geef, krijg, aan, persoon, alle, weg, niets, wil, meer, zoek, bericht }
// geef en krijg zijn hier altijd van jou uit gezien. alle = oproep, weg = jij krijgt niets terug, niets = jij geeft niets. persoon = zelf uit de namenlijst gekozen, dan zie je alleen diegene.
let laagWeg = null;
function laagBij() {
  if (F && opRuil() && !laagWeg) laagWeg = MR.laag(() => { laagWeg = null; if (bezig) laagBij(); else terug(); });
  if (!F && laagWeg) { const w = laagWeg; laagWeg = null; w(); }
}
const stapNu = () => F.pad[F.pad.length - 1];
function begin(f) { if (opRuil()) allesGezien(); F = Object.assign({ pad: [], geef: null, krijg: null, aan: null, persoon: null, alle: false, weg: false, niets: false, wil: '', meer: 8, zoek: '', bericht: '' }, f); if (opRuil()) { teken(true); } else MR.naar('ruilen'); }
function beginNieuw(d) { begin({ soort: 'nieuw', geef: d ? keurDienst(d) : null, pad: [d ? 'krijg' : 'geef'] }); }
const beginTegen = (v) => begin({ soort: 'tegen', t: v.t, geef: v.geef, krijg: v.krijg, aan: v.ander, weg: !v.krijg, niets: !v.geef, pad: ['klaar'] });
const beginBod = (v, over) => begin({ soort: 'bod', t: v.t, krijg: v.krijg, aan: v.ander, niets: !!over, pad: [over ? 'klaar' : 'geef'] });
function stop() { F = null; laagBij(); if (opRuil()) teken(true); aantalBij(); }
function ga(s, bron) { const i = F.pad.indexOf(s), van = bron && bron.getBoundingClientRect(), k = bron && bron.dataset.kant; F.pad = i < 0 ? F.pad.concat(s) : F.pad.slice(0, i + 1); teken(true); if (van) vlieg($(`.mat .kant:${k === 'l' ? 'first' : 'last'}-child .rk`), van); }
// Weer kiezen wat je terug wilt: de rechterkant is dan leeg en de hele lijst staat er weer. Koos je zelf iemand, dan blijft die staan, behalve met iedereen = true.
function rechtsLeeg(iedereen) { if (iedereen) { F.persoon = null; F.meer = 8; } Object.assign(F, { krijg: null, aan: F.persoon, alle: false, weg: false }); }
function terug() {
  if (!F || bezig) return; const nieuw = F.soort === 'nieuw';
  if (nieuw && F.persoon && stapNu() === 'krijg') rechtsLeeg(true); else { if (F.pad.length < 2) { stop(); return; } F.pad.pop(); if (nieuw && stapNu() !== 'geef') rechtsLeeg(stapNu() === 'wie'); }
  teken(true); laagBij();
}
const verder = () => !F.geef && !F.niets ? 'geef' : !F.krijg && !F.alle && !F.weg ? 'krijg' : 'klaar';
$('#ruilterug').onclick = terug;

const mijne = () => Slim.komende(MR.weken(), ikNaam(), MR.nuKlok(), sl);
// Staat je naam in geen enkel rooster? Dan heb je geen diensten, en dat ligt dan meestal aan de naam bij je code.
const naamMist = () => MR.namen().length > 0 && !MR.namen().some((n) => sl(n) === sl(ikNaam()));
const naamHulp = () => `Je eigen code staat op naam van ${ikNaam()}, maar die naam staat niet in het rooster. ${S().ik.eigenaar ? 'Zet je naam in het hulpje precies zoals hij in het rooster staat.' : 'Klopt je naam niet helemaal? Vraag dan een nieuwe code, met je naam zoals in het rooster.'}`;
// Waarom jouw dienst d niet tegenover de dienst krijg van die ander kan. Leeg = het past.
function waaromNiet(d, krijg, ander) {
  const W = MR.weken(); if (vast(ikId(), d)) return 'Zit al in een ruil'; if (!ander) return '';
  return Slim.kan(W, ander.naam, d, krijg, sl).botst ? `${wieNaam(ander)} werkt dan al` : zelfde(d, krijg) || (krijg && Slim.kan(W, ikNaam(), krijg, d, sl).botst) ? 'Past niet' : '';
}
// Kaarten die je op tafel kunt leggen: je eigen diensten.
function hand() {
  const W = MR.weken(), l = mijne(); if (!l.length) return [h('p.leeg.ruim', null, naamMist() ? naamHulp() : 'Je hebt geen diensten die nog moeten komen. Staat er een nieuw rooster in, dan kun je weer ruilen.')];
  const kies = (d) => (b) => { F.geef = keurDienst(d); F.niets = false; if (F.krijg && F.soort === 'nieuw' && Slim.kan(W, F.aan.naam, F.geef, F.krijg, sl).botst) rechtsLeeg(); b.dataset.kant = 'l'; ga(verder(), b); };
  const mag = F.soort === 'tegen' && F.t.van.id !== ikId(), ander = F.soort !== 'nieuw' && F.aan; // mag = je kunt ook niets teruggeven
  return [h('div.hand', null, mag && leeg('Niets', { k: 'niets', doe: (b) => { F.geef = null; F.niets = true; b.dataset.kant = 'l'; ga('klaar', b); } }), l.map((d) => {
    const niet = waaromNiet(d, F.krijg, ander), noot = niet || (ander && Slim.kan(W, ander.naam, d, F.krijg, sl).vrij ? `${wieNaam(ander)} is dan vrij` : '');
    return kaartje(d, { mijn: true, uit: !!niet, let: noot, k: 'h' + d.datum + d.begin, doe: niet ? () => {} : kies(d) });
  }))];
}
// Diensten van anderen om te vragen, beste eerst. Alleen van collega's met een eigen code.
function aanbod() {
  const W = MR.weken(), nu = MR.nuKlok(), mensen = F.aan ? [F.aan] : S().namen.filter((p) => p.id !== ikId());
  if (F.geef) return Slim.voorstellen(W, ikNaam(), F.geef, mensen, nu, sl).filter((x) => !vast(x.id, x) && !zelfde(x, F.krijg));
  return mensen.flatMap((p) => Slim.komende(W, p.naam, nu, sl).map((x) => { const k = Slim.kan(W, ikNaam(), x, null, sl), r = [k.vrij && 'Jij hebt dan vrij gevraagd', k.werktAl.length > 0 && 'Jij werkt dan ook al'].filter(Boolean); return k.botst || vast(p.id, x) || zelfde(x, F.krijg) ? null : Object.assign(x, { id: p.id, naam: p.naam, goed: !r.length, redenen: r.map((t) => ({ soort: 'let', tekst: t })) }); })).filter(Boolean);
}
function aanbodRij(x) {
  const [wd, nr, mnd] = kort(x).split(' '), red = x.redenen.filter((r) => r.soort !== 'kan' && r.soort !== 'dag').map((r) => r.tekst); // "zelfde dag" staat al in het kopje
  const b = h('button', { 'data-k': 'a' + x.id + x.datum + x.begin }, h('span.tegel', { 'aria-hidden': 'true' }, wd, h('b', null, nr), mnd), h('span', null, h('strong', null, wieNaam(x)), h('span.wn', null, h('span.sr', null, ', ' + dag(x) + ', '), h('span.tj', null, MR.van(x)), h('span', null, duurVan(x))), red.length > 0 && h('small', { klas: x.goed ? '' : 'let' }, (x.goed ? red : x.redenen.filter((r) => ['vrij', 'onbekend', 'dubbel', 'let'].includes(r.soort)).map((r) => r.tekst)).join(' · '))), icoon('rechts', 'pijltje'));
  b.onclick = () => { Object.assign(F, { krijg: keurDienst(x), aan: keurWie(x), alle: false, weg: false }); const t = $('.tegel', b); t.dataset.kant = 'r'; ga('klaar', t); }; return h('li', null, b);
}
function vraagTerug() {
  const l = aanbod(), anderen = S().namen.length > 1, wie = F.aan && wieNaam(F.aan), nieuw = F.soort === 'nieuw', dezelfde = (x) => !!F.geef && !x.dagen;
  let plek = F.meer; const stuk = (kop, x) => { const t = x.slice(0, Math.max(0, plek)); plek -= x.length; return t.length > 0 && [h('h3.tussen', null, kop), h('ul.kaart.aanbod', null, t.map(aanbodRij))]; };
  const kiesWie = (wil) => { F.wil = wil; F.zoek = ''; ga('wie'); }, weg = () => { Object.assign(F, { weg: true, krijg: null, alle: false }); ga('klaar'); };
  return [nieuw && !F.aan && h('div.wegen.drie', null, knop([icoon('zoek'), 'Kies iemand'], '.pilknop', () => kiesWie('dienst'), { 'data-k': 'w1' }), knop([icoon('team'), 'Vraag iedereen'], '.pilknop', () => { Object.assign(F, { alle: true, krijg: null, weg: false }); ga('klaar'); }, { 'data-k': 'w2' }), knop([icoon('rechts'), 'Geef hem weg'], '.pilknop', () => kiesWie('weg'), { 'data-k': 'w3' })),
    F.aan && (nieuw || F.t.van.id === ikId()) && h('div.wegen', null, nieuw && knop([icoon('kruis'), wie], '.pilknop.om', () => { rechtsLeeg(true); teken(true); }, { 'data-k': 'w4', 'aria-label': `${wie}, laat weer iedereen zien` }), knop('Vraag niets terug', '.pilknop', weg, { 'data-k': 'w5' })),
    !anderen && nieuw && h('p.letop', null, 'Nog niemand anders heeft een eigen code. Zodra collega\'s er een hebben, kun je met ze ruilen.'),
    stuk(F.aan ? `Diensten van ${wie}` : 'Deze passen goed', l.filter((x) => x.goed && !dezelfde(x))), stuk('Zelfde dag, andere tijd', l.filter((x) => x.goed && dezelfde(x))), stuk('Kan ook, maar let op', l.filter((x) => !x.goed)),
    anderen && !l.length && h('p.leeg.ruim', null, F.aan ? `${wie} heeft geen ${F.krijg ? 'andere ' : ''}dienst die hierbij past.` : 'Er is nu geen dienst van een ander die hierbij past. Vraag het aan iedereen, of geef hem weg.'), l.length > F.meer && knop('Laat meer zien', '.knop.licht.vol', () => { const y = F.meer; F.meer += 12; teken(); const b = $$('.aanbod button')[y]; if (b) b.focus({ preventScroll: true }); }, { 'data-k': 'meer' })].flat(2).filter(Boolean);
}
const plat = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Alle namen op alfabet. Wie nog geen eigen code heeft, staat erbij maar is niet te kiezen.
function wieLijst() {
  const met = new Map(S().namen.filter((p) => p.id !== ikId()).map((p) => [sl(p.naam), p])), alle = [...met.values()].concat(MR.namen().filter((n) => !met.has(sl(n)) && sl(n) !== sl(ikNaam())).map((naam) => ({ id: '', naam }))).sort((a, b) => wieNaam(a).localeCompare(wieNaam(b), 'nl'));
  const W = MR.weken(), rij = (p) => {
    const k = F.wil === 'weg' && p.id && Slim.kan(W, p.naam, F.geef, null, sl), noot = !p.id ? '' : k && k.botst ? 'werkt dan al' : k && k.vrij ? 'heeft dan vrij gevraagd' : k && k.werktAl.length ? 'werkt die dag ook al' : '', uit = !p.id || (k && k.botst);
    const b = h('button', { 'data-zoek': plat(p.naam), klas: uit ? 'uit' : '', 'aria-disabled': uit ? 'true' : null, 'data-k': 'n' + (p.id || p.naam) }, h('span', null, wieNaam(p)), noot && h('small', null, noot));
    b.onclick = () => { if (uit) return; F.aan = keurWie(p); F.meer = 8; if (F.wil === 'weg') { Object.assign(F, { weg: true, krijg: null, alle: false }); ga('klaar'); } else { F.persoon = F.aan; ga('krijg'); } }; return h('li', null, b);
  }, kan = alle.filter((p) => p.id), niet = alle.filter((p) => !p.id), ul = h('div', null, kan.length > 0 && h('ul.kaart.namen', null, kan.map(rij)), niet.length > 0 && [h('h3.tussen', null, 'Nog geen eigen code'), h('ul.kaart.namen', null, niet.map(rij))]);
  const i = h('input', { type: 'search', placeholder: 'Zoek een naam', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', 'data-k': 'zoek' }), geen = h('p.stil.ruim', { role: 'status' }); i.value = F.zoek;
  const zoekIn = () => { const q = plat((F.zoek = i.value).trim()); let n = 0; $$('button', ul).forEach((b) => { const past = b.dataset.zoek.includes(q); b.parentElement.hidden = !past; if (past) n++; }); $$('ul,h3', ul).forEach((e) => { const l = e.tagName === 'H3' ? e.nextElementSibling : e; e.hidden = !$('li:not([hidden])', l); }); geen.textContent = n ? '' : 'Die naam staat niet in het rooster.'; geen.hidden = !!n; };
  i.addEventListener('input', zoekIn); zoekIn();
  return [alle.length > 8 && h('label.zoek', null, h('span.sr', null, 'Zoek een naam'), icoon('zoek'), i), ul, geen].filter(Boolean);
}
// Nog precies het voorstel van de ander? Dan valt er niets te versturen.
const isGelijk = (f) => { if (f.soort !== 'tegen') return false; const v = blik(f.t); return zelfde(v.geef, f.geef) && zelfde(v.krijg, f.krijg); };
// Klopt dit? De laatste blik voordat het weggaat.
function nakijken() {
  const f = F, wie = f.aan && wieNaam(f.aan), b = bezwaren(f.geef, f.krijg, f.aan), nieuw = f.soort === 'nieuw', open = S().ruilen.map(blik).filter((v) => v.t.status === 'open' && (!f.t || v.t.id !== f.t.id));
  const gelijk = isGelijk(f), oud = f.t && (() => { const v = zoek(f.t.id); return !v || v.t.status !== 'open' || (f.soort === 'tegen' && v.t.rev !== f.t.rev); })();
  const al = f.krijg && open.find((v) => v.t.beurt === ikId() && !v.oproep && zelfde(v.geef, f.geef) && zelfde(v.krijg, f.krijg)); // die ander stelde precies dit al aan jou voor
  // Dezelfde dienst mag je aan meer mensen vragen, maar dan moet je dat wel weten.
  const zelfdeGeef = f.geef ? open.filter((v) => v.doet && zelfde(v.geef, f.geef) && (v.oproep || v.t.beurt !== ikId())) : [], gevraagd = [...new Set(zelfdeGeef.filter((v) => !v.oproep).map((v) => wieNaam(v.ander)))];
  const ook = [gevraagd.length > 0 && `Je hebt ${lijstje(gevraagd)} ook al gevraagd voor deze dienst. Wie het eerst ja zegt, krijgt hem.`, zelfdeGeef.some((v) => v.oproep) && 'Je hebt voor deze dienst ook al een oproep staan.'].filter(Boolean).map((t) => h('li', null, icoon('letop'), h('span', null, t)));
  const veld = nieuw && !al && !b.hard && h('label.bericht', null, h('span', null, 'Bericht erbij ', h('small', null, '(hoeft niet)')), h('textarea', { rows: 2, maxlength: 200, 'data-k': 'bericht', placeholder: f.alle ? 'Bijvoorbeeld: ik heb die dag een feestje' : `Bijvoorbeeld: ${wie}, kun jij?`, enterkeyhint: 'done' }));
  if (veld) { const t = $('textarea', veld); t.value = f.bericht; t.addEventListener('input', () => { f.bericht = t.value; }); }
  const wat_ = oud ? '' : nieuw ? f.alle ? 'Vraag het iedereen' : f.weg ? `Vraag ${wie}` : `Stel voor aan ${wie}` : f.soort === 'tegen' ? 'Stel dit voor' : f.geef ? 'Stel deze ruil voor' : 'Ja, ik neem hem over', fout = h('p.codefout', { id: 'ruilfout', role: 'alert' });
  return [h('p.gevolg', null, f.alle ? `Iedereen met een eigen code ziet dat je ${dag(f.geef)} kwijt wilt. Wie wil, reageert. Daarna kies jij.` : gevolg(f.geef, f.krijg, wie)), !f.alle ? checks(f.geef, f.krijg, f.aan, ook) : b.l.length + ook.length > 0 && h('ul.checks', null, letLijst(b.l), ook),
    f.alle && S().namen.length < 2 && h('p.letop', null, 'Nog niemand anders heeft een eigen code, dus nu ziet nog niemand dit.'), veld,
    oud && h('p.letop', null, 'Dit voorstel is intussen veranderd. Ga terug en kijk hoe het er nu voor staat.'),
    al && h('p.letop', null, `${wie} heeft dit zelf ook aan jou voorgesteld. Je hoeft alleen nog ja te zeggen.`), al && knop('Bekijk dat voorstel', '.knop.vol', stop), fout, !al && !oud && !gelijk && (b.hard ? h('p.letop', null, 'Zo kan het niet. Tik hierboven op een kaart en kies iets anders.') : knop(wat_, '.knop.vol', verstuur, { 'data-k': 'stuur' })), !al && oud && knop('Naar het overzicht', '.knop.vol', stop)].filter(Boolean);
}
function verstuur(b) {
  const f = F, wie = f.aan && wieNaam(f.aan), mis = (t, r) => { const p = $('#ruilfout'); if (F !== f || !p) { MR.sein(t); return; } p.textContent = r.fout === 'bezet' ? 'Een van deze diensten zit al in een andere ruil. Kies een andere kaart.' : t; p.scrollIntoView({ block: 'nearest' }); };
  const na = (id, zeg) => () => { if (F === f) { F = null; laagBij(); allesGezien(); if (opRuil()) teken(true); } const m = $(`#ruilinhoud [data-id="${CSS.escape(id())}"]`); if (m) { const r = m.getBoundingClientRect(); if (r.bottom > innerHeight - 90) scrollBy(0, r.top - innerHeight / 3); an(m, [{ transform: 'scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], 620, 60, { easing: VEER }); } MR.sein(zeg); };
  $('#ruilfout').textContent = '';
  if (f.soort === 'nieuw') {
    let id = ''; const is = (t) => t.status === 'open' && t.van.id === ikId() && zelfde(t.geef, f.geef) && zelfde(t.krijg, f.krijg) && (t.aan ? t.aan.id : '') === (f.alle ? '' : f.aan.id);
    doe(b, 'voorstel', { aan: f.alle ? null : f.aan.id, geef: f.geef, krijg: f.krijg, bericht: f.bericht.trim() }, { mis, al: () => S().ruilen.some(is), goed: (r) => { id = r.id || (S().ruilen.find(is) || { id: '' }).id; na(() => id, P ? 'Verstuurd.' : f.alle ? 'Je oproep staat erin. Laat het de anderen ook even weten.' : `Verstuurd. Laat het ${wie} ook even weten.`)(); } });
  } else if (f.soort === 'tegen') {
    const eigen = f.t.van.id === ikId(), geef = eigen ? f.geef : f.krijg, krijg = eigen ? f.krijg : f.geef;
    doe(b, 'tegenbod', { id: f.t.id, rev: f.t.rev, geef, krijg }, { mis, al: () => { const v = zoek(f.t.id); return !!v && zelfde(v.t.geef, geef) && zelfde(v.t.krijg, krijg) && v.t.beurt !== ikId(); }, goed: na(() => f.t.id, `Verstuurd. Nu is ${wie} aan de beurt.`) });
  } else doe(b, 'bod', { id: f.t.id, rev: f.t.rev, krijg: f.geef }, { mis, al: () => { const v = zoek(f.t.id); return !!v && !!v.bod && zelfde(v.bod.krijg, f.geef); }, goed: na(() => f.t.id, `Verstuurd. Nu kiest ${wie}.`) });
}
const VRAAG = {
  geef: () => F.soort === 'nieuw' ? ['Welke dienst wil je ruilen?'] : F.soort === 'bod' ? ['Wat geef jij ervoor terug?', 'Leg er een dienst van jou tegenover.'] : ['Wat wil jij geven?'],
  krijg: () => [F.soort === 'nieuw' ? 'Wat wil je ervoor terug?' : 'Wat wil jij krijgen?'], wie: () => [F.wil === 'weg' ? 'Wie neemt hem over?' : 'Met wie wil je ruilen?'], klaar: () => isGelijk(F) ? ['Wat wil je veranderen?', 'Tik op een van de twee kaarten.'] : [F.soort === 'tegen' ? `Jouw voorstel aan ${wieNaam(F.aan)}` : F.alle ? 'Vraag het iedereen' : F.aan ? KOP({ geef: F.geef, krijg: F.krijg, ander: F.aan }) : 'Klopt dit?']
};
function voorstelScherm() {
  const s = stapNu(), [vraag, uitleg] = VRAAG[s](), wijzig = s === 'klaar', L = 'Jij geeft', R = 'Jij krijgt';
  const l = F.geef ? kaartje(F.geef, { mijn: true, label: L, k: 'tl', doe: wijzig || (s !== 'geef' && F.soort === 'nieuw') ? () => ga('geef') : null }) : F.niets ? leeg('Niets', { label: L, k: 'tl', doe: wijzig ? () => ga('geef') : null }) : leeg('Kies een kaart', { label: L, wacht: s === 'geef' });
  const magR = wijzig && F.soort !== 'bod', kiesR = () => { if (F.soort === 'nieuw') rechtsLeeg(); ga('krijg'); }, r = F.krijg ? kaartje(F.krijg, { label: R, k: 'tr', doe: magR ? kiesR : null }) : F.alle || F.weg ? leeg(F.alle ? 'Wie biedt?' : 'Niets', { label: R, k: 'tr', doe: magR ? kiesR : null }) : leeg(s === 'geef' ? '' : 'Kies hieronder', { label: R, wacht: s !== 'geef' });
  const inhoud = { geef: hand, krijg: vraagTerug, wie: wieLijst, klaar: nakijken }[s]();
  return h('div.ruilblad.maak', { 'data-stap': s }, h('section.mat', null, tafel([L, l], [R, r], F.weg ? 'rechts' : F.niets ? 'links' : 'ruil')), h('h2.vraag', { tabindex: '-1' }, vraag), uitleg && h('p.onderkop', null, uitleg), inhoud);
}

/* ---------- Inloggen met je eigen code ---------- */
function inlogScherm() {
  const i = h('input', { id: 'inlog', type: 'text', placeholder: 'sem1234', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', maxlength: 2000, 'aria-describedby': 'inlogfout', 'data-1p-ignore': true, 'data-lpignore': 'true' }), p = h('p.codefout', { id: 'inlogfout', role: 'alert' }, inlogTip), b = h('button.knop.vol', { type: 'submit' }, h('span', null, 'Log in'), h('i.loop'));
  const f = h('form.code.eigen', { novalidate: true, autocomplete: 'off' }, h('label', { for: 'inlog' }, 'Je eigen code'), i, p, b), zeg = (t) => { p.textContent = t; if (t) { i.setAttribute('aria-invalid', 'true'); i.focus({ preventScroll: true }); p.scrollIntoView({ block: 'nearest' }); an(i, [{ transform: 'none' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], 300, 0, { easing: 'ease-out' }); } };
  // Een heel bericht geplakt? Dan pakt hij de code eruit.
  i.addEventListener('input', () => { i.removeAttribute('aria-invalid'); p.textContent = ''; if (/\s/.test(i.value.trim()) && i.value.length > 15) i.value = MR.zoekEigen(i.value) || i.value; });
  f.addEventListener('submit', (e) => {
    e.preventDefault(); if (bezig) return; const c = i.value.trim();
    if (!c) { zeg('Vul eerst je eigen code in.'); return; }
    if (/^[a-z0-9]{4}([\s-])[a-z0-9]{4}\1[a-z0-9]{4}$/i.test(c)) { zeg('Dit is de app-code. Je eigen code is je naam met 4 cijfers, zoals sem1234.'); return; }
    if (!/^[\p{L}'’\s.-]+\d{4}$/u.test(c)) { zeg('Een eigen code is je naam met 4 cijfers, zoals sem1234.'); return; }
    p.textContent = '';
    logIn(b, c, (t, r) => zeg(r.fout === 'inlog' ? 'Deze code klopt niet. Kijk hem nog eens goed na.' : r.fout === 'wacht' ? `Te vaak geprobeerd. Wacht nog ${duur(r.over || 900)}, of vraag een nieuwe code.` : r.fout === 'verzoek' ? 'Een eigen code is je naam met 4 cijfers, zoals sem1234.' : t.replace(' Er is niets verstuurd.', '')));
  });
  return h('div.ruilblad.inlog', null, h('section.mat.begin', null, tafel(['', h('div.rk.om.nep')], ['', h('div.rk.nep')], 'ruil'), h('h2', null, 'Ruil met je collega\'s'), h('p', null, 'Log in met je eigen code. Dan weet iedereen zeker dat een voorstel echt van jou komt.')), F && F.geef && h('p.stil', null, `Daarna ga je verder met je dienst van ${dag(F.geef)}.`), f, h('p.stil', null, 'Nog geen eigen code? Vraag hem aan degene die jou de app gaf.'));
}
function logIn(b, inlog, mis) {
  const was = MR.ik();
  return doe(b, 'aanmelden', { inlog }, { mis, goed: () => {
    inlogTip = ''; gehaald = Date.now(); allesGezien(!opRuil()); const wie = ikNaam(), zelf = !was || sl(was) === sl(wie); MR.zetIk(wie);
    if (F && F.geef && Slim.staatNog(MR.weken(), wie, F.geef, sl) !== true) F = null; // die dienst was van de naam die er eerst stond
    teken(true); if (!bewaar()) { MR.waarschuw(MR.NIET_BEWAARD); return; }
    MR.sein(naamMist() ? `Je bent ingelogd als ${MR.toonNaam(wie)}, maar die naam staat niet in het rooster.` : zelf ? `Hoi ${MR.toonNaam(wie)}, je bent ingelogd.` : `Je bent ingelogd als ${MR.toonNaam(wie)}. Je ziet nu ook dat rooster.`);
  } });
}
// Stond je eigen code in hetzelfde bericht als de app-code? Dan log je meteen in. Lukt dat niet, dan kan het later gewoon bij Ruilen.
MR.op('inlog', ({ code, door }) => { if (B.sleutel) door(); else logIn(null, code, () => { inlogTip = 'Inloggen met de code uit je bericht lukte niet. Vul hem hier nog eens in.'; }).then(door, door); });
function logUit(tip) { B = LEEG(); M = null; codes.clear(); bewaar(); inlogTip = tip || ''; storing = ''; sluitBlad(); MR.zetIk(null); if (opRuil()) teken(true); aantalBij(); }

/* ---------- Tekenen ---------- */
const bericht = (kop, t, ...rest) => h('section.kaart.straks', null, h('h2', null, kop), h('p', null, t), rest);
let hier = '';
function maakScherm() {
  const kan = MR.magRuilen();
  if (kan === 'bestanden') return ['uit', bericht('Ruilen kan hier nog niet', 'Dat werkt alleen als je rooster vanzelf uit de mail komt.')];
  if (kan === 'code') return ['uit', bericht(MR.appCode() ? 'Ruilen lukt nu niet' : 'Vul eerst de app-code in', 'Dan weet de app bij welk rooster je hoort.', h('button.knop.vol', { 'data-doe': 'code' }, 'Vul de app-code in'))];
  if (kan === 'uit') return ['uit', bericht('Ruilen staat nog niet aan', 'Zodra het aanstaat, kun je hier een dienst ruilen met een collega. Je rooster werkt gewoon.')];
  if (!P && !B.sleutel) return ['inlog', inlogScherm()];
  if (!S()) return ['laden', bericht(storing || 'Even laden...', storing ? 'Probeer het straks nog eens.' : 'Je ruilen worden opgehaald.', storing && knop('Probeer opnieuw', '.knop.licht', haal))];
  return F ? ['maak', voorstelScherm()] : ['lijst', overzicht()];
}
const TITEL = { nieuw: 'Nieuwe ruil', tegen: 'Ander voorstel', bod: 'Reageren' };
// nieuw = een ander scherm of een andere stap: van boven beginnen en met beweging. Anders rustig bijwerken op dezelfde plek.
function teken(nieuw) {
  const vak = $('#ruilinhoud'), focus = document.activeElement, had = vak.contains(focus) && focus.dataset.k, [wat_, el] = maakScherm(), ander = nieuw || hier !== wat_;
  if (!ander && wat_ === 'inlog') return; // daar typ je misschien net iets
  const oud = vak.firstElementChild, open = $('details.oud[open]', vak); if (open && $('details.oud', el)) $('details.oud', el).open = true;
  if (!ander && oud && oud.isEqualNode(el)) return;
  const kop = $('#ruiltitel'), t = wat_ === 'maak' ? TITEL[F.soort] : 'Ruilen'; if (kop.textContent !== t) kop.textContent = t; $('#ruilterug').hidden = wat_ !== 'maak';
  const anker = !ander && scrollY > 0 && $$('[data-id]', vak).find((e) => e.getBoundingClientRect().bottom > 100), y = anker && anker.getBoundingClientRect().top, sel = had && /^(TEXTAREA|INPUT)$/.test(focus.tagName) ? [focus.selectionStart, focus.selectionEnd] : null, rev = new Map($$('article[data-id]', vak).map((e) => [e.dataset.id, e.dataset.rev]));
  vak.replaceChildren(el); hier = wat_; laagBij();
  if (ander) {
    if (!opRuil()) return; scrollTo(0, 0); $$('.ruilblad>*', vak).slice(0, 14).forEach((e, k) => { if (!(wat_ === 'maak' && k === 0)) an(e, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], 380, k * 22); });
    if (wat_ === 'maak') $('.vraag', vak).focus({ preventScroll: true });
    else if (focus && !focus.isConnected) $('#ruiltitel').focus({ preventScroll: true });
    if (wat_ === 'lijst') onthul();
    return;
  }
  const n = anker && $(`[data-id="${CSS.escape(anker.dataset.id)}"]`, vak); if (n) scrollBy(0, n.getBoundingClientRect().top - y);
  if (had) { const b = $(`[data-k="${CSS.escape(had)}"]`, vak) || $('#ruiltitel'); b.focus({ preventScroll: true }); if (sel) b.setSelectionRange(...sel); }
  // Veranderde er net iets aan een voorstel, dan werken de knoppen even niet. Anders zeg je per ongeluk ja tegen iets anders.
  $$('article[data-id]', vak).forEach((e) => { if (rev.has(e.dataset.id) && rev.get(e.dataset.id) !== e.dataset.rev) { const k = $('.knoppen', e); if (k) { k.inert = true; setTimeout(() => { k.inert = false; }, 1200); } an(e, [{ transform: 'scale(.975)' }, { transform: 'none' }], 520, 0, { easing: VEER }); } });
  onthul();
}
// Een goedgekeurde ruil die je voor het eerst ziet: de kaarten wisselen voor je ogen van plek.
const onthuld = new Set();
function onthul() { if (!opRuil() || document.hidden) return; indeling().nieuws.filter((v) => v.t.status === 'goed' && !onthuld.has(v.t.id)).forEach((v) => { onthuld.add(v.t.id); wissel($(`[data-id="${CSS.escape(v.t.id)}"] .tafel`), true); }); }
// Er is iets veranderd: scherm, venster, bolletje en de knop in het rooster.
// zelf = meteen na iets wat jij deed. Anders blijft een vraag als "Zeker weten?" gewoon staan tot je kiest.
function ververs(zelf) {
  if (bezig) return; // doe() ververst zelf als hij klaar is
  const mag = (vak) => zelf || !$('.vraagje', vak);
  if (opRuil() && mag($('#ruilinhoud'))) teken(); if (blad.venster.open && bladVan && mag(blad.inhoud)) vulBlad();
  aantalBij(); vakken.forEach(vulDag); if (MR.scherm() === 'inst') instBij();
}

/* ---------- In het rooster: de knop "Ruil deze dienst" ---------- */
let vakken = [];
// Brengt je bij de bovenste van deze ruilen in het overzicht, en laat hem even veren.
function wijs(ids) {
  const m = $$('#ruilinhoud [data-id]').find((e) => ids.includes(e.dataset.id)); if (!m) return;
  const r = m.getBoundingClientRect(); if (r.top < 90 || r.bottom > innerHeight - 100) scrollBy(0, r.top - 90);
  an(m, [{ transform: 'scale(.96)' }, { transform: 'none' }], 620, 60, { easing: VEER }); if (m.tagName === 'ARTICLE') m.tabIndex = -1; m.focus({ preventScroll: true });
}
function vulDag(x) {
  if (!binnenIn()) return;
  const oud = [...x.el.childNodes], nieuw = x.knoppen.flatMap((k, i) => {
    const v = S().ruilen.filter(loopt).map(blik).filter((y) => y.doet && y.geef && zelfde(y.geef, x.diensten[i])), w = v.find((y) => y.t.status === 'wacht'); if (!v.length) return [k];
    const n = v.length, een = w || v[0], t = w ? `Deze dienst zit in een ruil met ${wieNaam(w.ander)}. Wacht op ${chef()}.` : n > 1 ? `Je hebt ${n} voorstellen voor deze dienst.` : een.oproep ? 'Je zoekt iemand voor deze dienst.' : een.t.beurt === ikId() ? `${wieNaam(een.ander)} wil deze dienst met je ruilen.` : `Je hebt ${wieNaam(een.ander)} gevraagd voor deze dienst.`;
    const b = h('button.knop.licht', null, icoon('ruil'), n > 1 && !w ? 'Bekijk je voorstellen' : 'Bekijk de ruil'); b.onclick = () => { MR.naar('ruilen'); if ((n < 2 || w) && een.t.beurt !== ikId()) openRuil(een.t.id); else wijs(v.map((y) => y.t.id)); };
    return [h('p.uitleg.stil', null, t), b];
  });
  if (oud.length !== nieuw.length || oud.some((e, i) => !e.isEqualNode(nieuw[i]))) x.el.replaceChildren(...nieuw); // niets anders? dan blijft ook de focus staan
}
MR.op('dag', (x) => { const n = { el: x.el, diensten: x.diensten, knoppen: $$('button', x.el) }; vakken = vakken.filter((y) => y.el.isConnected).slice(-3).concat(n); vulDag(n); });
MR.op('ruil', (d) => beginNieuw(d));

/* ---------- Instellingen ---------- */
let instEl = null; const typt = { adres: '', cijfers: '' };
MR.op('inst', (el) => { instEl = el; instBij(true); });
const datum = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : MR.datumTekst(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); };
function instBij(vers) {
  const el = instEl; if (!el || (!vers && !el.isConnected)) return; if (P || MR.magRuilen() !== 'aan') { el.replaceChildren(); return; }
  if (!B.sleutel || !S()) { el.replaceChildren(h('section.vakje.kaart', null, h('div.rijtje', null, h('span', null, h('strong', null, 'Ruilen'), h('small', null, 'Log in met je eigen code')), knop('Log in', '.tekstknop', () => MR.naar('ruilen'))))); return; }
  const f = document.activeElement, k = el.contains(f) && f.dataset.k, ik = S().ik, n = h('section.vakje.kaart.ruilinst', null, h('h2', null, 'Ruilen'), h('div.mailstuk', null, mailStuk(ik)),
    ik.eigenaar && h('div.rijtje', null, h('span', null, h('strong', null, 'Collega\'s'), h('small', null, S().namen.length === 1 ? 'Alleen jij hebt een eigen code' : `${S().namen.length} mensen hebben een eigen code`)), knop('Beheer', '.tekstknop', openMensen, { 'data-k': 'mensen', 'aria-label': 'Beheer collega\'s' })));
  if (el.firstElementChild && el.firstElementChild.isEqualNode(n)) return;
  el.replaceChildren(n); if (k) { const b = $(`[data-k="${CSS.escape(k)}"]`, el); if (b) b.focus({ preventScroll: true }); }
}
// Uitloggen staat naast je naam bovenaan Instellingen (app.js maakt die regel).
MR.op('uitlog', (r) => {
  r.className = 'vraagt'; zeker(r, 'Uitloggen op dit apparaat? Je hebt je eigen code nodig om weer in te loggen.', 'Log uit', async (b) => {
    if (bezig) return; draai(b, true); slot(true); if (navigator.onLine !== false) await vraagHulp('afmelden'); slot(false);
    if (B.sleutel) logUit(); if (MR.scherm() === 'inst') $('#instellingen h1').focus({ preventScroll: true }); MR.sein('Je bent uitgelogd.');
  }, () => { r.className = 'rijtje'; });
});
function mailStuk(ik) {
  const kop = (t) => h('span', null, h('strong', null, 'Mail bij een ruil'), h('small', null, t)), fout = h('p.codefout', { role: 'alert' }), mis = (t, r) => { if (r.nieuw) { S().ik.mailWacht = ''; instBij(true); } const p = $('.mailstuk .codefout', instEl); if (p) p.textContent = r.fout === 'cijfers' ? r.nieuw ? 'Deze cijfers werken niet meer. Vraag nieuwe aan.' : 'Deze cijfers kloppen niet. Kijk nog eens in de mail.' : r.fout === 'wacht' ? 'Je hebt vandaag al drie keer cijfers gevraagd. Morgen kan het weer.' : r.fout === 'verzoek' ? 'Dit mailadres klopt niet.' : r.fout === 'later' ? 'De mail kon niet weg. Probeer het later nog eens.' : t; };
  const veld = (naam, label, eig) => { const i = h('input.lijn', Object.assign({ 'aria-label': label, 'data-k': 'v' + naam }, eig)); i.value = typt[naam]; i.addEventListener('input', () => { typt[naam] = i.value; fout.textContent = ''; }); return i; };
  const vorm = (i, t, f) => { const b = h('button.knop', { type: 'submit' }, h('span', null, t), h('i.loop')), v = h('form.regel', { novalidate: true }, i, b); v.addEventListener('submit', (e) => { e.preventDefault(); f(b); }); return v; };
  if (ik.mail) return [h('div.rijtje', null, kop(`Gaat naar ${ik.mail}`), knop('Zet uit', '.tekstknop', (b) => doe(b, 'mailuit', {}, { zeg: 'Je krijgt geen mail meer bij een ruil.' }), { 'data-k': 'mailuit' }))];
  if (ik.mailWacht) return [h('div.rijtje', null, kop(`Vul de 6 cijfers in die naar ${ik.mailWacht} zijn gemaild. Kijk ook in Spam.`)), vorm(veld('cijfers', 'De 6 cijfers uit de mail', { inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '123456', maxlength: 12 }), 'Klaar', (b) => {
    if (typt.cijfers.replace(/\D/g, '').length !== 6) { fout.textContent = 'Het zijn 6 cijfers.'; return; } doe(b, 'mailcode', { cijfers: typt.cijfers }, { mis, goed: () => { typt.cijfers = typt.adres = ''; }, zeg: 'Gelukt. Je krijgt voortaan mail bij een ruil.' }); }), fout, knop('Ander adres', '.tekstknop', () => { S().ik.mailWacht = ''; typt.cijfers = ''; instBij(true); $('[data-k=vadres]', instEl).focus(); }, { 'data-k': 'anderadres' })];
  return [h('div.rijtje', null, kop('Krijg een mail als er iets gebeurt met een ruil van jou. Alleen wie de app beheert kan je adres zien.')), vorm(veld('adres', 'Je mailadres', { type: 'email', inputmode: 'email', autocomplete: 'email', autocapitalize: 'none', placeholder: 'Je mailadres' }), 'Zet aan', (b) => {
    if (!/^\S+@\S+\.\S+$/.test(typt.adres.trim())) { fout.textContent = typt.adres.trim() ? 'Dit mailadres klopt niet.' : 'Vul eerst je mailadres in.'; return; } doe(b, 'mail', { adres: typt.adres.trim() }, { mis, goed: () => { typt.cijfers = ''; }, zeg: 'Er is een mail met 6 cijfers onderweg.' }); }), fout];
}

/* ---------- Collega's: codes maken en uitdelen (alleen de eigenaar) ---------- */
const appAdres = () => location.origin + location.pathname.replace(/index\.html$/, '');
// Wie de app nog niet heeft, plakt het hele bericht: app.js haalt er dan beide codes uit.
const uitnodiging = (naam, code) => `Hoi ${naam}! Je kunt nu diensten ruilen in de rooster-app.\n\nHeb je de app al? Open hem, tik op Ruilen en vul je eigen code in: ${code}\n\nHeb je hem nog niet? Open ${appAdres()} en plak daar dit hele bericht. Of vul de app-code in: ${MR.appCode()}\n\nJe eigen code is alleen voor jou.`;
async function kopieer(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (_) {
    const a = h('textarea.sr', { readonly: true }); a.value = t; blad.inhoud.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (__) { /* lukt niet */ } a.remove(); return ok;
  }
}
function alleMensen() {
  const met = new Map((M || []).map((p) => [sl(p.naam), p])); MR.namen().forEach((n) => { if (!met.has(sl(n))) met.set(sl(n), { id: '', naam: n, heeftCode: false, gebruikt: '' }); });
  return [...met.values()].sort((a, b) => wieNaam(a).localeCompare(wieNaam(b), 'nl'));
}
function openMensen() {
  if (!M) vraagHulp('mensen').then((r) => { if (!r.ok) storingM = foutTekst(r); if (bladVan) vulBlad(); });
  let storingM = ''; openBlad(() => 'Collega\'s', () => {
    if (!M) return [h('p.stil', { role: 'status' }, storingM || 'Even laden...')]; const l = alleMensen(), n = l.filter((p) => p.heeftCode).length;
    return [h('p.stil', null, `Geef iedereen een eigen code. ${n} van de ${l.length} hebben er één.`), h('ul.kaart.mensen', null, l.map((p) => h('li', null, knop([h('span', null, h('strong', null, wieNaam(p), p.eigenaar && h('span.jij', null, 'jij')), h('small', null, !p.heeftCode ? 'Nog geen code' : p.gebruikt ? 'Logde in op ' + datum(p.gebruikt) : 'Nog niet ingelogd')), p.heeftCode ? icoon('vink') : h('span.pil', null, 'Maak code'), icoon('rechts', 'pijltje')], '', (b) => p.heeftCode ? openMens(p.naam) : maakCode(b, p.naam), { 'data-k': 'm' + p.naam }))))];
  });
}
// Maakt een code en laat hem meteen zien.
const maakCode = (b, naam, mis) => doe(b, 'maakcode', { naam }, { mis, goed: (r) => { codes.set(sl(naam), r.inlog); openMens(naam); } });
function openMens(naam) {
  const zoekM = () => alleMensen().find((p) => sl(p.naam) === sl(naam)), fout = h('p.codefout', { role: 'alert' }), mis = (t) => { const p = $('.codefout', blad.inhoud); if (p) p.textContent = t; else MR.sein(t); }; let zegt = '';
  openBlad(() => MR.toonNaam(naam), () => {
    const p = zoekM(), toon = MR.toonNaam(naam), code = codes.get(sl(naam)), k = h('div.knoppen.onder1'); if (!p || (!p.heeftCode && !code)) return null;
    const terugK = knop([icoon('links'), 'Alle collega\'s'], '.tekstknop.terugk', openMensen);
    if (code) {
      const t = uitnodiging(toon, code), st = h('p.codefout', { role: 'status' }, zegt), zeg = (x) => { zegt = x; st.textContent = x; }, kop = knop('Kopieer het bericht', navigator.share ? '.knop.licht' : '.knop', async () => zeg(await kopieer(t) ? `Gekopieerd. Plak het in een bericht aan ${toon}.` : 'Kopiëren lukt hier niet. Schrijf de code over.')), volgende = alleMensen().find((x) => !x.heeftCode && wieNaam(x).localeCompare(toon, 'nl') > 0) || alleMensen().find((x) => !x.heeftCode);
      if (navigator.share) k.append(knop([icoon('deel'), 'Deel met ' + toon], '.knop', () => navigator.share({ text: t }).catch(() => {}))); k.append(kop);
      return [h('p', null, `Dit is de eigen code van ${toon}. Je ziet hem maar één keer, dus stuur hem meteen door.`), h('p.groteCode', null, code), k, st, h('div.naast', null, terugK, volgende && knop('Volgende: ' + wieNaam(volgende), '.tekstknop', (b) => maakCode(b, volgende.naam, mis), { 'data-k': 'volgende' }))];
    }
    const nieuw = () => zeker(k, p.eigenaar ? 'Een nieuwe code voor jezelf? Je oude werkt dan niet meer. Op deze telefoon blijf je ingelogd.' : `Een nieuwe code voor ${toon}? De oude werkt dan niet meer, en ${toon} moet opnieuw inloggen.`, 'Maak een nieuwe code', (b) => maakCode(b, naam, mis));
    k.append(knop('Maak een nieuwe code', '.knop.licht', nieuw)); if (!p.eigenaar) k.append(knop('Haal de code weg', '.knop.licht', () => zeker(k, `${toon} kan dan niet meer ruilen, maar ziet het rooster nog wel. Gaat ${toon} weg? Maak dan in het hulpje ook een nieuwe app-code.`, 'Haal weg', (b) => doe(b, 'wegcode', { id: p.id }, { goed: openMensen, mis }))));
    return [h('p', null, p.gebruikt ? `Heeft een eigen code en logde in op ${datum(p.gebruikt)}. Kwijt? Maak dan een nieuwe.` : 'Heeft een eigen code, maar is nog niet ingelogd. Kwijt? Maak dan een nieuwe.'), k, fout, terugK];
  });
}

/* ---------- De chef: goedkeuren of afwijzen vanuit de mail ---------- */
// Werkt zonder code en zonder rooster. Openen beslist niets: dat gebeurt pas na een tik op de knop.
MR.op('chef', async ({ id, bewijs, keus }) => {
  const vak = $('#chefinhoud'), toon = (...x) => { vak.replaceChildren(...x.flat(2).filter(Boolean)); MR.binnen(0, vak); }; let reden = '';
  const wie = (p) => p ? p.naam : 'iemand', haalOp = async () => { const r = await MR.roepHulp('chefzien', { id, bewijs }); if (r.ok && r.ruil) laat(r); else mis(r.fout); };
  const mis = (f) => f === 'mag niet' || f === 'verzoek' ? toon(bericht('Deze link klopt niet meer', 'Misschien is hij niet helemaal goed geopend. Tik nog een keer op de knop in de mail.')) : f === 'instellen' || f === 'oud' || f === 'geen' ? toon(bericht('Ruilen staat uit', 'Er is niets veranderd. Je hoeft niets te doen.'))
    : toon(bericht(f === 'offline' ? 'Je hebt geen internet' : 'Het lukt nu niet', 'Er is niets veranderd. Probeer het zo nog eens.', knop('Probeer opnieuw', '.knop.vol', () => { toon(bericht('Even laden...', '')); haalOp(); })));
  const stukken = (r) => [r.geef && [r.geef, r.aan, r.van], r.krijg && [r.krijg, r.van, r.aan]].filter(Boolean).sort((a, b) => a[0].datum < b[0].datum || (a[0].datum === b[0].datum && a[0].begin < b[0].begin) ? -1 : 1);
  function laat(d) {
    const r = d.ruil, ok = keurDienst(r.geef); if (!ok) { mis('later'); return; } const af = r.status !== 'wacht', A = wie(r.van), Z = wie(r.aan), goed = r.status === 'goed';
    const tf = h('ul.chefrij', null, stukken(r).map(([x, nu, was]) => h('li', null, kaartje(x, { klein: false }), h('p', null, h('strong', null, af && !goed ? wie(was) : wie(nu)), h('span', null, af && !goed ? 'blijft werken' : `werkt, in plaats van ${wie(was)}`)))));
    const vb = d.voorbeeld && h('p.letop', null, 'Dit is een voorbeeld. Er wordt niets echt geruild.');
    if (af) {
      const al = d.al, T = goed ? [al ? 'Al goedgekeurd' : 'Goedgekeurd', `${A} en ${Z} zien het nu in de app.`, 'Pas het Excel\u2011bestand zelf nog aan.'] : r.status === 'nee' ? [al ? 'Al afgewezen' : 'Afgewezen', `${A} en ${Z} zien dat het niet doorgaat. Het rooster blijft zoals het was.`] : r.status === 'ingetrokken' ? ['Niet meer nodig', 'De ruil is door een van beiden ingetrokken. Je hoeft niets te doen.'] : r.status === 'verlopen' ? ['Te laat', 'De eerste dienst is al begonnen. Het rooster blijft zoals het was.'] : ['Deze ruil gaat niet door', 'Je hoeft niets te doen.'];
      const s = h('span.stempel', { klas: goed ? 'om' : '', 'aria-hidden': 'true' }, icoon(goed ? 'vink' : 'kruis')); toon(vb, h('section.mat.eind', null, s, h('h2', { tabindex: '-1' }, T[0]), h('p', null, T[1]), T[2] && h('p.nogdoen', null, T[2]), r.status === 'nee' && r.reden && h('blockquote', null, r.reden), tf), h('p.stil.midden', null, 'Je kunt deze pagina sluiten.')); an(s, [{ scale: '.3', opacity: 0 }, { scale: '1', opacity: 1 }], 520, 80, { easing: VEER }); $('h2', vak).focus({ preventScroll: true }); return;
    }
    const ja = keus !== 'nee', fout = h('p.codefout', { role: 'alert' }), stuur = async (b) => { if (bezig) return; draai(b, true); slot(true); fout.textContent = ''; const a = await MR.roepHulp('chefkeus', { id, bewijs, keus: ja ? 'goed' : 'nee', reden: ja ? '' : reden.trim() }); draai(b, false); slot(false); if (a.ok && a.ruil) laat(a); else if (a.fout === 'offline' || a.fout === 'later') fout.textContent = a.fout === 'offline' ? 'Je hebt geen internet. Er is nog niets verstuurd.' : 'Het lukte niet. Probeer het zo nog eens.'; else mis(a.fout); };
    const veld = !ja && h('label.bericht', null, h('span', null, 'Waarom niet? ', h('small', null, '(hoeft niet)')), h('textarea', { rows: 2, maxlength: 200, placeholder: 'Bijvoorbeeld: dan zijn er te weinig mensen' })); if (veld) { const t = $('textarea', veld); t.value = reden; t.addEventListener('input', () => { reden = t.value; }); }
    toon(vb, h('section.mat', null, h('h2', { tabindex: '-1' }, r.krijg ? `${A} en ${Z} willen ruilen` : `${Z} wil een dienst van ${A} overnemen`), h('p', null, h('strong', null, 'Nog 1 tik, dan is het klaar.'), ja ? ' Zo wordt het rooster:' : ' Dit gaat dan niet door:'), tf), veld, fout, h('div.knoppen.onder1', null, knop(ja ? 'Ja, goedkeuren' : 'Ja, afwijzen', '.knop', stuur), knop(ja ? 'Toch afwijzen' : 'Toch goedkeuren', '.tekstknop', () => { keus = ja ? 'nee' : 'goed'; laat(d); }))); $('h2', vak).focus({ preventScroll: true });
  }
  haalOp();
});

/* ---------- Voorbeeld ---------- */
function neemProef(r) { if (!P) return; P.stand = keurStand(r) || P.stand; if (r.wissels && JSON.stringify(r.wissels) !== P.ws) { P.ws = JSON.stringify(r.wissels); MR.zetProefWissels(r.wissels); } }
function proefBij() {
  const ik = MR.magRuilen() === 'voorbeeld' ? MR.ik() : null; if ((P && P.ik) === ik && (!P || P.van === MR.ruweWeken())) return;
  if (P) P.hulp.stop(); const was = P; P = null; F = was || ik ? null : F; if (!ik || typeof window.maakProefRuil !== 'function' || !MR.ruweWeken().length) { if (was) ververs(); return; }
  P = { ik, van: MR.ruweWeken(), gezien: {}, ws: '[]', stand: null, hulp: null }; const p = P; P.hulp = window.maakProefRuil(MR.ruweWeken(), ik, MR.nuKlok(), sl, () => { if (P !== p) return; neemProef(p.hulp.doe('stand')); ververs(); });
  neemProef(P.hulp.doe('stand')); ververs();
}

/* ---------- Bijblijven ---------- */
MR.naamLigtVast(B.sleutel && B.stand ? B.stand.ik.naam : '');
MR.op('kan', () => { proefBij(); ververs(); if (MR.magRuilen() === 'aan' && B.sleutel && Date.now() - gehaald > 5000) haal(); });
MR.op('ik', (ik) => { proefBij(); if (!P && B.sleutel && B.stand && !MR.st.voorbeeld && ik && !MR.isIk(B.stand.ik.naam)) MR.zetIk(B.stand.ik.naam); });
MR.op('weken', () => { proefBij(); ververs(); });
let wasRuil = false;
MR.op('scherm', (n) => {
  if (wasRuil && n !== 'ruilen') { if (!F) allesGezien(); laagWeg = null; } // een ander scherm haalt de stappen van de terugknop zelf weg
  if (n === 'wie' && !MR.ik() && !MR.st.voorbeeld && B.sleutel && B.stand) { setTimeout(() => { MR.zetIk(B.stand.ik.naam); MR.naar('mijn'); }); }
  wasRuil = n === 'ruilen'; if (wasRuil) { laagWeg = null; proefBij(); teken(true); if (Date.now() - gehaald > 5000) haal(); } aantalBij();
});
MR.op('weer', (t) => { if (t === 'ruilen' && F && !bezig && !F.bericht.trim()) stop(); });
MR.op('klok', () => { if (Date.now() - gehaald > (opRuil() || blad.venster.open ? 50000 : 5 * 60000)) haal(); });
MR.op('wis', () => { B = LEEG(); F = null; M = null; codes.clear(); typt.adres = typt.cijfers = ''; inlogTip = ''; bewaar(); MR.naamLigtVast(''); aantalBij(); });
addEventListener('pagehide', () => { if (opRuil() && !F) allesGezien(); });
addEventListener('online', () => { if (storing) haal(); });
// Ook in een ander tabblad open: neem de nieuwe stand of het in- en uitloggen over.
addEventListener('storage', (e) => { if (e.key !== PLEK || MR.scherm() === 'chef') return; const was = B.sleutel; B = lees(); if (was !== B.sleutel) { M = null; F = null; MR.zetIk(B.stand ? B.stand.ik.naam : null); if (opRuil()) teken(true); } ververs(); });
})();
