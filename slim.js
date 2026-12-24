// Rekent met de weekroosters: volgende dienst, met wie je werkt, wat er veranderde, en ruilen.
// Alleen rekenen: geen scherm, geen klok, geen opslag. Wat erin gaat, wordt nooit veranderd.
// sl  = Lezer.naamSleutel: maakt van een naam een sleutel, zodat een typfout dezelfde persoon blijft.
// nu  = { datum: '2026-12-23', minuut: 615 }, de tijd op de telefoon.
// Blok = { datum, begin, eind, afdeling, diensten: [regels uit Excel] }: diensten van een persoon die elkaar raken of
//        overlappen zijn samen een dienst. afdeling is die van de eerste regel. Een blok mag overal waar "dienst" staat.
(function (g) {
  'use strict';
  const MAAND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const dagNr = (s) => Date.UTC(+s.slice(0, 4), s.slice(5, 7) - 1, +s.slice(8)) / 864e5;
  const weekNr = (s) => Math.floor((dagNr(s) + 3) / 7); // telt weken vanaf maandag, ook over nieuwjaar heen
  const kort = (s) => +s.slice(8) + ' ' + MAAND[s.slice(5, 7) - 1];
  const overlap = (a, b) => Math.max(0, Math.min(a.eind, b.eind) - Math.max(a.begin, b.begin));
  const isVrij = (d) => d.status === 'vrij';
  // Wel ingepland, maar de tijd is niet te lezen (dezelfde regel als vaag() in app.js).
  const isVaag = (d) => d.status === 'onbekend' && (d.begin !== null || d.eind !== null || /^In Excel staat/.test(d.notitie || ''));
  // Staat er wel, maar is gewoon niet ingepland.
  const isLeeg = (d) => d.status === 'onbekend' && !isVaag(d) && !d.notitie;
  const regels = (dag, naam, sl) => { const k = sl(naam || ''); return dag && k ? dag.diensten.filter((d) => sl(d.naam) === k) : []; };
  const zoekDag = (weken, datum) => { for (const w of weken) for (const d of w.dagen) if (d.datum === datum) return d; return null; };

  // Maakt blokken van iemands regels op een dag.
  function blokken(ds, datum) {
    const uit = [];
    ds.filter((d) => d.status === 'werk').sort((a, b) => a.begin - b.begin || b.eind - a.eind).forEach((d) => {
      const v = uit[uit.length - 1];
      if (v && d.begin <= v.eind) { v.eind = Math.max(v.eind, d.eind); v.diensten.push(d); }
      else uit.push({ datum, begin: d.begin, eind: d.eind, afdeling: d.afdeling, diensten: [d] });
    });
    return uit;
  }
  // De regels die samen precies deze dienst zijn, of null.
  function precies(ds, x) {
    const in_ = ds.filter((d) => d.status === 'werk' && d.begin >= x.begin && d.eind <= x.eind), b = blokken(in_);
    return b.length === 1 && b[0].begin === x.begin && b[0].eind === x.eind ? in_ : null;
  }
  const zonder = (ds, x) => { const weg = x && precies(ds, x); return weg ? ds.filter((d) => !weg.includes(d)) : ds; };
  // Werkminuten; een blok langer dan 5,5 uur heeft een half uur pauze.
  const minuten = (ds, pauze) => blokken(ds).reduce((s, b) => s + b.eind - b.begin - (pauze && b.eind - b.begin > 330 ? 30 : 0), 0);

  // Alle diensten van iemand die nog niet begonnen zijn, op volgorde: [Blok + { week, dag }].
  function komende(weken, naam, nu, sl) {
    const uit = [];
    weken.forEach((week) => week.dagen.forEach((dag) => {
      if (dag.datum < nu.datum) return;
      blokken(regels(dag, naam, sl), dag.datum).forEach((b) => { if (dag.datum > nu.datum || b.begin > nu.minuut) uit.push(Object.assign(b, { week, dag })); });
    }));
    return uit.sort((a, b) => a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : a.begin - b.begin);
  }

  // De dienst waar je nu in zit of die als eerste komt, of null: { week, dag, dienst: Blok, begonnen, minutenTot, dagenTot, vaag }.
  function volgende(weken, ik, nu, sl) {
    let uit = null;
    const vaag = [];
    weken.forEach((week) => week.dagen.forEach((dag) => {
      if (dag.datum < nu.datum) return;
      const ds = regels(dag, ik, sl), dienst = blokken(ds, dag.datum).find((b) => dag.datum > nu.datum || b.eind > nu.minuut);
      if (ds.some(isVaag)) vaag.push(dag.datum);
      if (dienst && (!uit || dag.datum < uit.dag.datum)) uit = { week, dag, dienst };
    }));
    if (!uit) return null;
    uit.dagenTot = dagNr(uit.dag.datum) - dagNr(nu.datum);
    uit.begonnen = !uit.dagenTot && uit.dienst.begin <= nu.minuut;
    uit.minutenTot = uit.begonnen ? uit.dienst.eind - nu.minuut : uit.dagenTot * 1440 + uit.dienst.begin - nu.minuut;
    uit.vaag = vaag.filter((d) => d < uit.dag.datum).sort(); // dagen ervoor waarop je wel staat, maar zonder duidelijke tijd
    return uit;
  }

  // Wie er tegelijk met jou werkt, langst samen eerst: [{ naam, begin, eind, afdeling, overlap }].
  function samen(dag, ik, sl) {
    const mijn = blokken(regels(dag, ik, sl)), mij = sl(ik || ''), per = new Map(), uit = [];
    if (!mijn.length) return uit;
    const metMij = (x) => mijn.reduce((s, m) => s + overlap(m, x), 0), langst = (l) => l.reduce((a, b) => metMij(b) > metMij(a) ? b : a);
    dag.diensten.forEach((d) => { const k = sl(d.naam); if (k !== mij) per.set(k, (per.get(k) || []).concat(d)); });
    per.forEach((ds) => {
      const bl = blokken(ds), totaal = bl.reduce((s, b) => s + metMij(b), 0);
      if (!totaal) return;
      const b = langst(bl), d = langst(b.diensten); // twee diensten op een dag: laat die zien waarin je het langst samen bent
      uit.push({ naam: d.naam, begin: b.begin, eind: b.eind, afdeling: d.afdeling, overlap: totaal });
    });
    return uit.sort((a, b) => b.overlap - a.overlap || a.begin - b.begin || a.naam.localeCompare(b.naam, 'nl'));
  }

  // Wat er voor jou anders is in het nieuwe rooster: [{ datum, soort, oud: Blok|null, nieuw: Blok|null, wasVrij }].
  function verschil(oudeWeek, nieuweWeek, ik, sl) {
    const uit = [];
    if (!oudeWeek || !nieuweWeek) return uit;
    // Een dienst zonder duidelijke tijd telt mee als blok met vaag: true, anders lijkt het of je dienst weg is.
    const alles = (ds, datum) => blokken(ds, datum).concat(ds.filter(isVaag).map((d) => ({ datum, begin: d.begin, eind: d.eind, afdeling: d.afdeling, diensten: [d], vaag: true })));
    const afd = (b) => [...new Set(b.diensten.map((d) => d.afdeling))].sort().join();
    const lijkt = (a, b) => a.vaag || b.vaag ? 0 : overlap(a, b) * 2000 - Math.abs(a.begin - b.begin);
    nieuweWeek.dagen.forEach((dag) => {
      const datum = dag.datum, eerder = oudeWeek.dagen.find((d) => d.datum === datum);
      if (!eerder) return;
      const toen = regels(eerder, ik, sl), nu = regels(dag, ik, sl), b = alles(nu, datum), had = alles(toen, datum), a = [], deze = [];
      const heeftNu = b.length > 0, wasVrij = !had.length && toen.some(isVrij), nuVrij = !heeftNu && nu.some(isVrij);
      const zeg = (soort, oud, nieuw) => deze.push({ datum, soort, oud, nieuw, wasVrij: soort === 'nieuw' && wasVrij });
      had.forEach((x) => {
        const i = b.findIndex((y) => y.begin === x.begin && y.eind === x.eind);
        if (i < 0) { a.push(x); return; }
        const y = b.splice(i, 1)[0];
        if (afd(x) !== afd(y)) zeg('afdeling', x, y);
      });
      while (a.length && b.length) { // wat het meest op elkaar lijkt, is dezelfde dienst met een andere tijd
        let best = [0, 0];
        a.forEach((x, i) => b.forEach((y, j) => { if (lijkt(x, y) > lijkt(a[best[0]], b[best[1]])) best = [i, j]; }));
        zeg('tijd', a.splice(best[0], 1)[0], b.splice(best[1], 1)[0]);
      }
      a.forEach((x, i) => zeg(nuVrij && !i ? 'vrij' : 'weg', x, null));
      b.forEach((y) => zeg('nieuw', null, y));
      if (!had.length && !heeftNu && wasVrij !== nuVrij) zeg(nuVrij ? 'vrij' : 'nietvrij', null, null);
      const start = (x) => (x.nieuw || x.oud || {}).begin || 0;
      uit.push(...deze.sort((x, y) => start(x) - start(y)));
    });
    return uit;
  }

  // Staat de eerste stap van rij al in Excel? rij = die stap en latere stappen met dezelfde dienst. null = zo kan het niet zijn gegaan.
  // Zoekt welke stappen de chef gedaan moet hebben om uit te komen op wie de dienst nu heeft (iedereen kan dezelfde tijden hebben).
  function verwerkt(rij, heeft) {
    const eerst = new Map();
    rij.forEach((s) => { if (!eerst.has(s.van_)) eerst.set(s.van_, 1); if (!eerst.has(s.naar_)) eerst.set(s.naar_, 0); });
    const kanZo = (m) => {
      const wie = new Map(eerst);
      rij.forEach((s, j) => { if (m >> j & 1) { wie.set(s.van_, wie.get(s.van_) - 1); wie.set(s.naar_, wie.get(s.naar_) + 1); } });
      return [...wie].every(([k, v]) => v === (heeft(k, rij[0]) ? 1 : 0));
    };
    // Heeft iemand een latere, langere dienst al helemaal, dan is die ruil verwerkt. Anders gaat "nog niets verwerkt" voor.
    const langer = rij.some((s) => (s.begin < rij[0].begin || s.eind > rij[0].eind) && heeft(s.naar_, s));
    if (!langer && kanZo(0)) return false;
    for (let m = (1 << rij.length) - 1; m >= 0; m--) if (kanZo(m)) return !!(m & 1);
    return null;
  }

  // Zet goedgekeurde ruilen in het rooster: { weken: nieuwe weken, los: [id's die niet (meer) passen] }.
  // Per stap: "van" heeft de dienst nog = verzetten. "van" niet en "naar" wel = de chef deed het al. Anders past de hele ruil niet.
  // Een verzette regel houdt zijn afdeling en krijgt geruild: id van de ruil.
  function wissel(weken, wissels, sl) {
    const dagen = new Map(), los = [];
    weken.forEach((w) => w.dagen.forEach((d) => dagen.set(d.datum, d)));
    const lijst = (Array.isArray(wissels) ? wissels : []).filter((w) => w && Array.isArray(w.stappen)).map((w) => ({ id: w.id,
      stappen: w.stappen.filter(Boolean).map((s) => ({ datum: s.datum, begin: s.begin, eind: s.eind, naar: s.naar, van_: sl(s.van), naar_: sl(s.naar) })) })).filter((w) => w.stappen.every((s) => s.van_ && s.naar_));
    const van = (k, datum) => dagen.get(datum).diensten.filter((d) => sl(d.naam) === k);
    const binnen = (s, l) => l.datum === s.datum && l.begin <= s.begin && l.eind >= s.eind;
    const dekt = (ds, s) => blokken(ds).some((b) => b.begin <= s.begin && b.eind >= s.eind);
    lijst.forEach((w, i) => {
      const later = lijst.slice(i + 1), doen = [];
      let past = true;
      w.stappen.forEach((s) => {
        if (!dagen.has(s.datum)) return; // van die week is er geen rooster: niets te zien, de andere stap kan gewoon
        const heeft = (k, l) => dekt(van(k, l.datum), l), rijen = precies(van(s.van_, s.datum), s), straks = [];
        later.forEach((x) => x.stappen.forEach((l) => { if (binnen(s, l)) straks.push(l); }));
        if (verwerkt([s].concat(straks.slice(0, 9)), heeft)) return;
        // Op een dag geruild voor een langere dienst waar deze in valt, en dat is al verwerkt: dan is dit niet de oude dienst.
        if (heeft(s.naar_, s) && w.stappen.some((l) => l !== s && l.naar_ === s.van_ && binnen(s, l) && heeft(l.naar_, l) && !heeft(l.van_, l))) return;
        if (rijen) { doen.push(Object.assign({ rijen }, s)); return; }
        // "van" heeft hem niet meer: dan moet "naar" hem hebben, of degene aan wie "naar" hem later weer doorgaf.
        let wie = s.naar_, klaar = heeft(wie, s);
        straks.forEach((l) => { if (!klaar && l.van_ === wie) { wie = l.naar_; klaar = heeft(wie, s); } });
        if (!klaar) past = false;
      });
      if (!past) { los.push(w.id); return; }
      new Set(doen.map((s) => s.datum)).forEach((datum) => {
        const hier = doen.filter((s) => s.datum === datum), dag = dagen.get(datum), weg = (d) => hier.find((s) => s.rijen.includes(d));
        // Stond "naar" er al bij en "van" nog niet af, dan komt de dienst er niet dubbel in.
        hier.forEach((s) => { s.dubbel = dekt(van(s.naar_, datum).filter((d) => !weg(d)), s); });
        const diensten = [];
        dag.diensten.forEach((d) => {
          const s = weg(d);
          if (s) { if (!s.dubbel) diensten.push(Object.assign({}, d, { naam: s.naar, geruild: w.id })); }
          else if (!isLeeg(d) || !hier.some((x) => x.naar_ === sl(d.naam))) diensten.push(d); // wie nu werkt, is niet meer "niet ingepland"
        });
        dagen.set(datum, Object.assign({}, dag, { diensten }));
      });
    });
    return { los, weken: weken.map((w) => w.dagen.every((d) => dagen.get(d.datum) === d) ? w : Object.assign({}, w, { dagen: w.dagen.map((d) => dagen.get(d.datum)) })) };
  }

  // Kan "naar" deze dienst doen, als die "weg" (eigen dienst of null) weggeeft: { botst, werktAl: [Blok], vrij, onbekend, geenRooster }.
  function kan(weken, naar, dienst, weg, sl) {
    const dag = zoekDag(weken, dienst.datum), ds = regels(dag, naar, sl);
    const werktAl = blokken(weg && weg.datum === dienst.datum ? zonder(ds, weg) : ds, dienst.datum);
    return { botst: werktAl.some((b) => overlap(b, dienst) > 0), werktAl, vrij: ds.some(isVrij), onbekend: !dag || ds.some(isVaag), geenRooster: !dag };
  }

  // Jouw uren per week voor en na de ruil, in minuten: [{ id, week, voor, na }]. Alleen weken waarvan er een rooster is.
  function urenEffect(weken, ik, geef, krijg, pauze, sl) {
    const op = (x, dag) => x && x.datum === dag.datum ? x : null;
    return weken.filter((w) => w.dagen.some((d) => op(geef, d) || op(krijg, d))).map((w) => {
      let voor = 0, na = 0;
      w.dagen.forEach((dag) => {
        const ds = regels(dag, ik, sl), erbij = op(krijg, dag);
        voor += minuten(ds, pauze);
        na += minuten(zonder(ds, op(geef, dag)).concat(erbij ? { status: 'werk', begin: erbij.begin, eind: erbij.eind } : []), pauze);
      });
      return { id: w.id, week: w.week, voor, na };
    });
  }

  // Diensten van anderen om jouw dienst tegen te ruilen, beste eerst: [Blok + { id, naam, week, dag, goed, dagen, lengte, redenen, ik, ander }].
  // namen = [{ id, naam }] of [naam] met wie het mag; null = iedereen in het rooster. dagen en lengte (minuten) = verschil met jouw dienst.
  // redenen = [{ soort, tekst }], bezwaren eerst. ik en ander = wat kan() zegt over jou en over de ander. goed = geen enkel bezwaar.
  function voorstellen(weken, ik, dienst, namen, nu, sl) {
    const uit = [], mij = sl(ik || ''), wie = new Map();
    if (dienst.datum < nu.datum || (dienst.datum === nu.datum && dienst.begin <= nu.minuut)) return uit; // al begonnen of voorbij
    if (namen) namen.forEach((n) => { const p = typeof n === 'string' ? { naam: n } : n; if (p && p.naam) wie.set(sl(p.naam), p); });
    else weken.forEach((w) => w.dagen.forEach((d) => d.datum >= nu.datum && d.diensten.forEach((x) => { if (!wie.has(sl(x.naam))) wie.set(sl(x.naam), { naam: x.naam }); })));
    wie.delete(mij);
    wie.forEach((p) => komende(weken, p.naam, nu, sl).forEach((k) => {
      if (k.datum === dienst.datum && k.begin === dienst.begin && k.eind === dienst.eind) return; // precies dezelfde tijd: niets te ruilen
      const mijn = kan(weken, ik, k, dienst, sl), hun = kan(weken, p.naam, dienst, k, sl);
      if (mijn.botst || hun.botst) return;
      const redenen = [], zeg = (soort, tekst) => redenen.push({ soort, tekst }), hier = kort(dienst.datum), daar = kort(k.datum);
      if (hun.vrij) zeg('vrij', 'Heeft ' + hier + ' vrij gevraagd');
      if (mijn.vrij) zeg('vrij', 'Jij hebt ' + daar + ' vrij gevraagd');
      if (hun.onbekend) zeg('onbekend', hun.geenRooster ? 'Nog geen rooster van ' + hier : 'De tijd op ' + hier + ' is niet duidelijk');
      if (mijn.onbekend) zeg('onbekend', 'Jouw tijd op ' + daar + ' is niet duidelijk');
      if (hun.werktAl.length) zeg('dubbel', 'Werkt ' + hier + ' ook al');
      if (mijn.werktAl.length) zeg('dubbel', 'Jij werkt ' + daar + ' ook al');
      const goed = !redenen.length, dagen = dagNr(k.datum) - dagNr(dienst.datum), lengte = k.eind - k.begin - (dienst.eind - dienst.begin);
      if (goed) zeg('kan', 'Jullie kunnen allebei');
      if (!dagen) zeg('dag', 'Zelfde dag'); else if (weekNr(k.datum) === weekNr(dienst.datum)) zeg('week', 'Zelfde week');
      zeg('lengte', !lengte ? 'Even lang' : Math.abs(lengte) <= 60 ? 'Bijna even lang' : lengte > 0 ? 'Langere dienst' : 'Kortere dienst');
      const rang = ['vrij', 'onbekend', 'dubbel'].findIndex((s) => redenen.some((r) => r.soort === s));
      uit.push(Object.assign(k, { id: p.id === undefined ? null : p.id, naam: p.naam, goed, dagen, lengte, redenen, ik: mijn, ander: hun, rang: rang < 0 ? 0 : 3 - rang }));
    }));
    // Dezelfde dag kan, maar wie ruilt wil die dag meestal juist weg: die komen na de andere.
    const ver = (x) => [x.rang, x.dagen ? 0 : 1, weekNr(x.datum) === weekNr(dienst.datum) ? 0 : 1, Math.abs(x.dagen), Math.abs(x.lengte), dagNr(x.datum), x.begin];
    return uit.sort((a, b) => { const x = ver(a), y = ver(b), i = x.findIndex((v, j) => v !== y[j]); return i < 0 ? a.naam.localeCompare(b.naam, 'nl') : x[i] - y[i]; });
  }

  // Staat deze dienst nog zo bij deze persoon? true of false; null als er van die dag geen rooster is.
  function staatNog(weken, naam, dienst, sl) {
    const dag = zoekDag(weken, dienst.datum);
    return dag ? !!precies(regels(dag, naam, sl), dienst) : null;
  }

  g.Slim = { volgende, komende, samen, verschil, wissel, kan, urenEffect, voorstellen, staatNog };
})(typeof window !== 'undefined' ? window : this);
