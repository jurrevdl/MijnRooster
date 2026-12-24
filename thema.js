// Zet licht of donker voordat er iets getekend wordt, zodat het scherm niet flitst.
(function (g) {
  'use strict';
  const SLEUTEL = 'mijnrooster.thema', KEUZES = ['licht', 'donker', 'telefoon'], KLEUR = { light: '#ededf0', dark: '#0a0a0b' };
  const donker = matchMedia('(prefers-color-scheme: dark)');
  let keuze = 'telefoon';
  function lees() {
    try { const k = localStorage.getItem(SLEUTEL); keuze = KEUZES.includes(k) ? k : 'telefoon'; } catch (_) { /* geen opslag */ }
  }
  const isDonker = () => keuze === 'donker' || (keuze === 'telefoon' && donker.matches);
  function toepassen() {
    const t = isDonker() ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = KLEUR[t];
    if (g.Thema.wijzig) g.Thema.wijzig();
  }
  g.Thema = {
    SLEUTEL, isDonker, toepassen, wijzig: null,
    keuze: () => keuze,
    zet(k) { keuze = k; try { localStorage.setItem(SLEUTEL, k); } catch (_) { /* dan alleen nu */ } toepassen(); },
    herlees() { lees(); toepassen(); }
  };
  lees(); toepassen();
  donker.addEventListener('change', toepassen);
})(window);
