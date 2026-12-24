// Voorbeeldrooster met verzonnen namen, rond de huidige week. Onderaan: ruilen in het voorbeeld.
(function (g) {
  'use strict';
  const T = (u) => Math.round(u * 60);
  // afdeling, naam, per dag: [begin, eind] | 'vrij' | null
  const VAST = [
    ['MT', 'Esther', [[8.5, 17.5], [13, 20], [8.5, 17.5], null, [8.5, 17.5], [8.5, 17], null]],
    ['Balie', 'Ruben', [null, [8.5, 17], [9, 17], [8.5, 13], [8.5, 17], null, null]],
    ['Kassa', 'Fatima', ['vrij', [9, 18], [9, 18], [9, 18], null, null, null]],
    ['Kassa', 'Joke', [[9, 15], [9, 13], null, null, [9, 17], [9, 17], null]],
    ['HBT', 'Marco', [[13, 20], [9, 17.5], [9, 17.5], [13, 20], [9, 17], [8.5, 17], null]],
    ['HBT', 'Yara', [null, null, [17, 20], null, [17, 20], 'vrij', [11.5, 17]]],
    ['Algemeen', 'Bram', [[9, 17.5], [9, 17.5], [13, 20], [9, 17.5], [9, 17.5], null, 'vrij']],
    ['Algemeen', 'Sam', [[15, 20], [13, 20], null, [13, 18], 'vrij', null, [12, 17]]],
    ['Algemeen', 'Lotte', [[17, 20], null, [17, 20], [17, 20], null, [9, 17], null]],
    ['Algemeen', 'Deniz', [null, [17, 20], 'vrij', [16, 19.5], [17, 20], [11, 17], [12, 17]]],
    ['Montage', 'Wim', [null, null, [9, 16], null, null, null, null]]
  ];
  const draai = { 1: { Sam: ['vrij', 'vrij', [17, 20], [13, 20], null, [9, 17], null], Bram: [[9, 17.5], null, [13, 20], [9, 13], [9, 17.5], 'vrij', null] },
    2: { Sam: [[17, 20], [13, 20], null, [13, 18], null, 'vrij', 'vrij'], Lotte: [null, [17, 20], [12, 20], 'vrij', 'vrij', 'vrij', null] } };
  function isoWeek(d) {
    const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
    const jaar = x.getUTCFullYear();
    return { jaar, week: Math.ceil(((x - Date.UTC(jaar, 0, 1)) / 864e5 + 1) / 7) };
  }
  g.maakVoorbeeld = function (nu) {
    const m = new Date(nu || new Date()); m.setHours(12, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
    return [0, 1, 2].map((w) => {
      const ma = new Date(m); ma.setDate(m.getDate() + w * 7); const iso = isoWeek(ma);
      return { id: iso.jaar + '-W' + String(iso.week).padStart(2, '0'), jaar: iso.jaar, week: iso.week, bestand: 'Voorbeeld', ingelezen: new Date(nu || new Date()).toISOString(), meldingen: [],
        dagen: [0, 1, 2, 3, 4, 5, 6].map((i) => {
          const d = new Date(ma); d.setDate(ma.getDate() + i);
          return { datum: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'),
            opmerking: w === 0 && i === 5 ? 'Inventaris: extra drukte verwacht' : '', telling: null,
            diensten: VAST.map(([afdeling, naam, dagen]) => {
              const v = ((draai[w] || {})[naam] || dagen)[i]; if (!v) return null;
              const vrij = v === 'vrij';
              return { afdeling, naam, begin: vrij ? null : T(v[0]), eind: vrij ? null : T(v[1]), status: vrij ? 'vrij' : 'werk', markering: vrij ? 'geel' : null, afwijkend: false, notitie: '' };
            }).filter(Boolean) };
        }) };
    });
  };

  // Ruilen in het voorbeeld: een nagemaakt hulpje dat dezelfde vragen kent als het echte (zie Code.gs), maar dan zonder internet.
  // De verzonnen collega's en de chef antwoorden na een paar tellen vanzelf. wijzig() wordt dan aangeroepen.
  // weken = het voorbeeldrooster, ik = de naam die je koos, nu = { datum, minuut }, sl = maakt een sleutel van een naam.
  g.maakProefRuil = function (weken, ik, nu, sl, wijzig) {
    const mensen = VAST.map((v, i) => ({ id: 'p' + (i + 1), naam: v[1] })), mij = mensen.find((p) => sl(p.naam) === sl(ik)) || { id: 'p0', naam: ik }, CHEF = 'Robin';
    let ruilen = [], teller = 0, beurt = 0, had = false, klokken = [];
    const op = (min) => new Date(Date.now() - (min || 0) * 6e4).toISOString(), kaal = (d) => d && { datum: d.datum, begin: d.begin, eind: d.eind }, zelfde = (a, b) => a === b || (!!a && !!b && a.datum === b.datum && a.begin === b.begin && a.eind === b.eind);
    const nuW = () => g.Slim.wissel(weken, wissels(), sl).weken, komt = (p) => g.Slim.komende(nuW(), p.naam, nu, sl), goede = (p, d, met) => g.Slim.voorstellen(nuW(), p.naam, d, met, nu, sl).filter((x) => x.goed && x.dagen);
    const straks = (ms, f) => { const k = setTimeout(() => { klokken = klokken.filter((x) => x !== k); f(); wijzig(); }, ms); klokken.push(k); };
    const stap = (r, wie, wat, metDiensten) => { r.rev++; r.veranderd = op(); r.verloop.push(Object.assign({ wie, wat, op: op() }, metDiensten && { geef: r.geef, krijg: r.krijg })); };
    const klaar = (r, status, reden) => Object.assign(r, { status, beurt: null, reden: reden || null });
    const stappen = (r) => !r.aan ? [] : [{ van: r.van, naar: r.aan, d: r.geef }].concat(r.krijg ? { van: r.aan, naar: r.van, d: r.krijg } : []);
    const wissels = () => ruilen.filter((r) => r.status === 'goed').map((r) => ({ id: r.id, stappen: stappen(r).map((s) => ({ van: s.van.naam, naar: s.naar.naam, datum: s.d.datum, begin: s.d.begin, eind: s.d.eind })) })).reverse();
    const bezet = (wie, d) => ruilen.some((r) => ['wacht', 'goed'].includes(r.status) && stappen(r).some((s) => s.van.id === wie.id && zelfde(s.d, d)));
    function maak(van, aan, geef, krijg, bericht, min) {
      const r = { id: 'r' + ++teller, rev: 0, soort: !aan ? 'oproep' : krijg ? 'ruil' : 'geef', van, aan, geef: kaal(geef), krijg: kaal(krijg), bericht: bericht || '', status: 'open', beurt: aan ? aan.id : null, biedingen: [], gemaakt: op(min), veranderd: op(min), mail: null, reden: null, verloop: [] };
      stap(r, van.id, 'voorstel', true); r.veranderd = r.verloop[0].op = op(min); ruilen.unshift(r); return r;
    }
    function eens(r) { // allebei akkoord: de chef kijkt ernaar, en wat dezelfde dienst gebruikt vervalt
      Object.assign(r, { status: 'wacht', beurt: null, mail: 'ok' });
      ruilen.filter((x) => x.status === 'open').forEach((x) => { if (stappen(r).some((s) => (x.van.id === s.van.id && zelfde(x.geef, s.d)) || (x.krijg && x.aan && x.aan.id === s.van.id && zelfde(x.krijg, s.d)))) { klaar(x, 'vervallen', 'Een van deze diensten zit al in een andere ruil.'); x.rev++; } });
      straks(4200, () => { if (r.status === 'wacht') { stap(r, 'chef', 'chefgoed'); klaar(r, 'goed'); } });
    }
    // Een collega denkt even na. Vanaf de tweede keer komt er een keer een ander voorstel terug, zodat je dat ook eens ziet.
    function antwoordt(r) {
      straks(2600, () => {
        if (r.status !== 'open' || r.beurt === mij.id) return; const wie = r.beurt === r.van.id ? r.van : r.aan;
        const anders = ++beurt > 1 && !had && r.aan === wie && r.krijg && goede(mij, r.geef, [wie]).find((x) => !zelfde(x, r.krijg) && !bezet(wie, x));
        if (anders) { had = true; r.krijg = kaal(anders); r.beurt = mij.id; stap(r, wie.id, 'tegenbod', true); } else { stap(r, wie.id, 'ja'); eens(r); }
      });
    }
    function biedt(r) {
      const W = nuW(), wil = mensen.filter((p) => p !== mij && !g.Slim.kan(W, p.naam, r.geef, null, sl).werktAl.length && komt(p).length), tegen = wil.slice(1).map((p) => [p, komt(p).find((k) => !g.Slim.kan(W, mij.naam, k, r.geef, sl).werktAl.length)]).find((x) => x[1]);
      const zet = (ms, p, krijg) => straks(ms, () => { if (r.status !== 'open') return; r.biedingen.push({ id: 'b' + ++teller, van: p, krijg: kaal(krijg) }); r.beurt = r.van.id; r.rev++; });
      if (wil[0]) zet(2600, wil[0], null); if (tegen) zet(5200, tegen[0], tegen[1]);
    }
    // Zo begint het: iemand wil met jou ruilen, en iemand zoekt een ander voor een dienst.
    const mijne = komt(mij);
    for (const d of mijne.slice(1).concat(mijne.slice(0, 1))) { const v = goede(mij, d)[0]; if (v) { maak(mensen.find((p) => p.naam === v.naam), mij, v, d, 'Ik heb die dag een feestje. Kun jij?', 50); break; } }
    for (const p of mensen.slice().reverse()) { const d = p !== mij && !ruilen.some((r) => r.van === p) && komt(p).find((k) => !g.Slim.kan(weken, mij.naam, k, null, sl).werktAl.length); if (d) { maak(p, null, d, null, 'Wie kan mij helpen?', 200); break; } }

    const stand = () => ({ ok: true, kan: ['ruil'], nu: op(), ik: { id: mij.id, naam: mij.naam, eigenaar: false, mail: '', mailWacht: '' }, chef: CHEF, namen: mensen.slice().sort((a, b) => a.naam.localeCompare(b.naam)),
      ruilen: JSON.parse(JSON.stringify(ruilen)), wissels: wissels() });
    const nee = (fout) => Object.assign(stand(), { ok: false, fout });
    const DOEN = {
      stand: () => stand(),
      voorstel(v) {
        const aan = v.aan ? mensen.find((p) => p.id === v.aan) : null; if (bezet(mij, v.geef) || (aan && v.krijg && bezet(aan, v.krijg))) return nee('bezet');
        const r = maak(mij, aan, v.geef, v.krijg, v.bericht); if (aan) antwoordt(r); else biedt(r); return Object.assign(stand(), { id: r.id });
      },
      antwoord(v, r) { stap(r, mij.id, v.keus); if (v.keus === 'ja') eens(r); else klaar(r, 'afgewezen'); return stand(); },
      tegenbod(v, r) { Object.assign(r, { geef: kaal(v.geef), krijg: kaal(v.krijg), soort: v.krijg ? 'ruil' : 'geef', beurt: r.van.id === mij.id ? r.aan.id : r.van.id }); stap(r, mij.id, 'tegenbod', true); antwoordt(r); return stand(); },
      bod(v, r) {
        r.biedingen = [{ id: 'b' + ++teller, van: mij, krijg: kaal(v.krijg) }]; r.rev++;
        straks(3200, () => { if (r.status !== 'open' || !r.biedingen.length) return; Object.assign(r, { aan: mij, krijg: r.biedingen[0].krijg }); stap(r, r.van.id, 'kies', true); eens(r); }); return stand();
      },
      kies(v, r) { const b = r.biedingen.find((x) => x.id === v.bod); if (!b) return nee('veranderd'); Object.assign(r, { aan: b.van, krijg: b.krijg }); stap(r, mij.id, 'kies', true); eens(r); return stand(); },
      intrekken(v, r) { if (r.van.id !== mij.id && !(r.aan && r.aan.id === mij.id)) { r.biedingen = []; r.rev++; } else { stap(r, mij.id, 'intrekken'); klaar(r, 'ingetrokken'); } return stand(); },
      herinner: () => nee('wacht')
    };
    return {
      doe(actie, v) { const r = v && v.id && ruilen.find((x) => x.id === v.id); return !DOEN[actie] ? nee('verzoek') : v && v.id && (!r || (v.rev !== undefined && v.rev !== r.rev)) ? nee('veranderd') : DOEN[actie](v || {}, r); },
      stop() { klokken.forEach(clearTimeout); klokken = []; }
    };
  };
})(typeof window !== 'undefined' ? window : this);
