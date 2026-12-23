// Voorbeeldrooster met verzonnen namen, rond de huidige week.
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
})(typeof window !== 'undefined' ? window : this);
