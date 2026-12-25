/* ============================================================
   rh.js — Robinhood's own quotes, matched to the same contract on
   Kalshi. Kalshi's two-sided price is the forecast; Robinhood's ask
   plus Robinhood's fees is what a bet costs. Shared by the app and
   the cloud watcher. A contract Robinhood does not list is never
   offered as a pick.
   ============================================================ */

const RH = (() => {
  const URL = 'https://robinhood.com/us/en/prediction-markets/mens-pro-basketball/events/', FRESH = 12 * 60, LIVE = 150;
  const who = (s) => U.normName(s || ''), idOf = (g, kind, seg, side, stat, w, k) => [g, kind, seg || '', side || '', stat || '', w || '', k || ''].join('|');
  const flip = (g) => g.slice(0, 7) + g.slice(10, 13) + g.slice(7, 10);
  /** snapshot part → {ask(id), has(game family)}; the same bet listed by two exchanges keeps the cheaper ask */
  function index(rh) {
    const by = new Map(), kx = new Map(), fam = new Set(), games = new Set(); if (!rh?.rows) return { at: 0, by, kx, fam, games, full: false };
    for (const r of rh.rows) {
      const pg = rh.pages[r[11]] || ['', 0], q = { bid: r[7], ask: r[8], size: r[9], t: r[10], at: pg[1], ev: pg[0], src: r[12], row: r };
      if (r[13]) { kx.set(r[13], q); const p = r[13].split('-'); fam.add(p[1].slice(0, 13) + '|' + p[0]); games.add(p[1].slice(0, 13)); continue; }
      const id = idOf(r[0], r[1], r[2], r[3], r[4], who(r[5]), r[6]), o = by.get(id); fam.add([r[0], r[1], r[2] || '', r[4] || ''].join('|')); games.add(r[0]);
      if (!o || (q.ask ?? 9) < (o.ask ?? 9)) by.set(id, { ...q, id, alt: o || null }); else o.alt = q;
    }
    return { at: rh.at || 0, by, kx, fam, games, full: !!rh.full, props: new Set([...fam].filter((f) => f.split('|')[1] === 'prop').map((f) => f.split('|')[0])) };
  }
  /** c: {ticker, g: '26DEC25SASNYK', kind, seg, side: code|'tie', stat, player, k} → {q, state: 'on' | 'off' (not listed) | 'soon' (not opened yet) | 'none' (no reading)} */
  function find(ix, c) {
    if (!ix?.at || Date.now() - ix.at > 20 * 60e3) return { state: 'none' };
    let q = ix.kx.get(c.ticker) || null; for (const g of [c.g, flip(c.g)]) { const x = ix.by.get(idOf(g, c.kind, c.seg, c.side, c.stat, who(c.player), c.kind === 'ml' ? '' : c.k)); if (x && (!q || (x.ask ?? 9) < (q.ask ?? 9))) q = q ? { ...x, alt: q } : x; else if (x && q) q = { ...q, alt: x }; }
    if (q) return { state: 'on', q };
    const G = [c.g, flip(c.g)];
    if (G.some((g) => ix.fam.has([g, c.kind, c.seg || '', c.stat || ''].join('|')) || ix.fam.has(g + '|' + String(c.ticker).split('-')[0]))) return { state: 'off' };
    if (!ix.full) return { state: 'none' }; return { state: G.some((g) => ix.props.has(g)) ? 'off' : 'soon' }; // props open on game day; before that everything is still to come
  }
  /** is this quote good enough to pay right now? live games need a price from the last couple of minutes */
  const ok = (q, live, now = Date.now() / 1000) => !!q && now - q.at < (live ? LIVE : FRESH) && (!live || now - q.t < LIVE);
  return { URL, index, find, ok, idOf, who, flip, link: (q) => (q?.ev ? URL + q.ev + '/' : '') };
})();
