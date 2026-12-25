/* ============================================================
   favs.js — saved picks. Each one is found in the player's next
   game and analysed automatically: chance, price, form, matchup,
   what helps, what hurts, a safer line and a partner leg.
   ============================================================ */

const FAVS = (() => {
  const SEED = [{ id: '4433136', n: 'Walker Kessler', stat: 'dd', k: 2 }, { id: '3975', n: 'Stephen Curry', stat: 'fg3m', k: 4 }];
  const KEY = () => 'favs' + (NET.isDemo() ? ':demo' : '');
  let list = null, mode = null; const team = new Map(), asked = new Map();
  function load() {
    if (list && mode === NET.isDemo()) { if (mode && !list.length && !U.store.get(KEY())) seedDemo(); return list; }
    mode = NET.isDemo(); list = U.store.get(KEY());
    if (!Array.isArray(list)) list = mode ? [] : SEED.map((x) => ({ ...x }));
    list = list.filter((f) => f && f.id && f.n && f.stat && +f.k > 0);
    if (mode && !list.length) seedDemo();
    return list;
  }
  // the demo has fictional players: save one double-double and one threes pick so the tab shows how it works
  function seedDemo() {
    const all = STATE.list.flatMap((g) => [...(INTEL.get(g.id)?.players.values() || [])]).filter((p) => p.proj);
    if (all.length < 12) return;
    const dd = [...all].sort((a, b) => (VISION.rawP(b.proj, 'dd', 2, b.ctx.season) || 0) - (VISION.rawP(a.proj, 'dd', 2, a.ctx.season) || 0))[0], th = [...all].sort((a, b) => b.proj.proj.fg3m.mu - a.proj.proj.fg3m.mu)[0];
    list = [{ id: dd.espnId, n: dd.name, stat: 'dd', k: 2 }, { id: th.espnId, n: th.name, stat: 'fg3m', k: Math.max(2, Math.round(th.proj.proj.fg3m.mu)) }]; save();
  }
  const save = () => U.store.set(KEY(), list);
  const same = (a, b) => a.id === b.id && a.stat === b.stat && +a.k === +b.k;
  const has = (x) => load().some((f) => same(f, x));
  function toggle(x) { load(); if (has(x)) list = list.filter((f) => !same(f, x)); else list = [...list, { id: x.id, n: x.n, stat: x.stat, k: +x.k }]; save(); return has(x); }
  const pinned = () => new Set(load().map((f) => f.id));
  const label = (f) => (f.stat === 'dd' ? 'Double-double' : f.stat === 'td' ? 'Triple-double' : `${f.k}+ ${MODEL.LABEL[f.stat]}`);

  async function findTeam(id) {
    if (team.has(id) || Date.now() - (asked.get(id) || 0) < 60e3) return; asked.set(id, Date.now());
    try { const j = await NET.get('espnweb', `/apis/common/v3/sports/basketball/nba/athletes/${id}`); const t = j?.athlete?.team; if (t?.id) team.set(id, String(t.id)); } catch { }
  }
  /** the game to analyse: one in progress, else the next one scheduled, else the latest finished */
  function gameOf(f) {
    let tid = team.get(f.id);
    if (!tid) for (const g of STATE.games.values()) { const r = INTEL.get(g.id); const s = r && ['home', 'away'].find((x) => (r.rosters[x] || []).some((p) => p.espnId === f.id)); if (s) { tid = g[s].id; team.set(f.id, tid); break; } }
    if (!tid) { findTeam(f.id); return null; }
    const G = [...STATE.games.values()].filter((g) => g.home.id === tid || g.away.id === tid).sort((a, b) => a.date - b.date);
    return G.find((g) => g.state === 'in') || G.find((g) => g.state === 'pre' && g.date > Date.now() - 4 * 3600e3) || G[G.length - 1] || null;
  }
  // look further ahead when a saved player has no game on the loaded dates, and keep his game's data warm
  let busy = false, scanAt = 0;
  async function tick() {
    if (busy || !STATE.loaded) return; load(); busy = true;
    try {
      const need = list.filter((f) => { const g = gameOf(f); return team.has(f.id) && (!g || g.state === 'post'); });
      if (need.length && Date.now() - scanAt > 20e3) { scanAt = Date.now(); for (const k of STATE.dates.slice(0, 6)) if (!APP.hasDate(k)) { await APP.loadDate(k); break; } }
      for (const f of list) {
        const g = gameOf(f); if (!g || g.state === 'post') continue;
        const rec = INTEL.get(g.id);
        if (!rec || (!rec.loading && Date.now() - (g._favAt || 0) > (g.state === 'in' ? 20e3 : 5 * 60e3)) || (rec && !rec.loading && !rec.players.has(f.id) && Date.now() - (g._favAt || 0) > 15e3)) { g._favAt = Date.now(); await INTEL.ensure(g, { props: true, deep: true }); break; }
      }
    } catch { } finally { busy = false; }
  }

  function analyse(f) {
    const g = gameOf(f), o = { f, g, label: label(f), bullets: [], verdict: 'LOADING', cls: '', p: null, price: null };
    if (!g) { o.note = team.has(f.id) || NET.isDemo() ? 'No game in the next few days.' : 'Finding his next game…'; o.verdict = team.has(f.id) ? 'NO GAME' : 'LOADING'; return o; }
    const rec = INTEL.get(g.id), p = rec?.players.get(f.id), side = p?.side || (g.home.id === team.get(f.id) ? 'home' : 'away'), opp = g[side === 'home' ? 'away' : 'home'];
    o.side = side; o.opp = opp; o.pl = p; const B = (k, t) => o.bullets.push({ k, t }), S = MODEL.LABEL[f.stat], P = (x) => Math.round(x * 100) + '%', C = (x) => Math.round(x * 100) + '¢';
    const st = p?.st || (rec && INTEL.reportLoaded(rec) ? INTEL.statusFor(rec, g, side, f.id, f.n) : null); o.st = st;
    const nt = CLOUD.injury(f.n);
    if (st && st.ok === false && g.state === 'pre') { o.verdict = st.code === 'UNVERIFIED' ? 'LOADING' : 'SIT'; o.cls = 'no'; B('bad', `${st.code === 'UNVERIFIED' ? 'Injury report not loaded yet' : `Listed ${st.code.toLowerCase()}`}${nt?.c ? `: ${nt.c}` : ''}`); return o; }
    if (!p?.proj) { o.note = 'Loading his game logs…'; return o; }
    const pk = PICKS.priceSide({ m: VISION.mkt(p, f.stat, f.k), yes: true, pside: side }, g); o.pick = pk;
    const games = p.proj.games, h = MODEL.hitHistory(games, f.stat, f.k, p.ctx.season); o.h = h; o.last = games.slice(0, 10).map((r) => MODEL.statVal(r, f.stat) >= f.k);
    o.p = pk.fair; o.price = pk.price; const ev = pk.price != null && pk.fair != null ? pk.fair - pk.price - U.fee(pk.price) : null;
    if (pk.status === 'hit' || pk.status === 'lost') { o.verdict = pk.status === 'hit' ? 'HIT' : 'MISSED'; o.cls = pk.status === 'hit' ? 'yes' : 'no'; B(pk.status === 'hit' ? 'good' : 'bad', pk.note); return o; }
    if (o.p == null) { o.note = pk.note; return o; }
    const buy = Math.max(0.01, pk.price == null && g.state === 'pre' ? pk.buyMax : pk.buyMax); o.buy = buy;
    if (g.state === 'in') { o.verdict = 'LIVE'; o.cls = o.p >= 0.6 ? 'yes' : o.p < 0.35 ? 'no' : 'fair'; B(o.p >= 0.5 ? 'good' : 'bad', `${pk.note}. Chance now ${P(o.p)}.`); }
    else if (ev != null) { if (ev >= PICKS.need(p, f.stat, g)) { o.verdict = 'PLAY'; o.cls = 'yes'; } else if (ev >= -0.02) { o.verdict = 'FAIR PRICE'; o.cls = 'fair'; } else { o.verdict = 'TOO PRICEY'; o.cls = 'no'; } }
    else { o.verdict = o.p >= 0.62 ? 'LIKELY' : o.p >= 0.4 ? 'COIN FLIP' : 'LONG SHOT'; o.cls = o.p >= 0.62 ? 'yes' : o.p >= 0.4 ? 'fair' : 'no'; }
    if (g.state === 'pre') B(ev == null ? 'info' : ev >= PICKS.need(p, f.stat, g) ? 'good' : ev >= -0.02 ? 'info' : 'bad', pk.price != null ? `True chance ${P(o.p)}, ${pk.px === 'rh' ? 'Robinhood' : 'Kalshi'} asks ${C(pk.price)}. Worth buying at ${C(buy)} or less.` : `True chance ${P(o.p)}. Kalshi has not listed it yet: ${pk.buyMax >= 0.03 ? `buy at ${C(buy)} or less` : 'wait for its price, since a rotation player was just ruled out and Kalshi reprices that better than we do'}.`);
    const ssn = h.season.n ? `${h.season.h} of ${h.season.n} this season` : 'no games yet this season';
    B(h.l10.h / Math.max(1, h.l10.n) >= 0.6 ? 'good' : h.l10.h / Math.max(1, h.l10.n) < 0.4 ? 'bad' : 'info', `Hit in ${h.l10.h} of his last ${h.l10.n}, ${ssn}${Math.abs(h.streak) >= 3 ? `, ${h.streak > 0 ? 'hit' : 'missed'} ${Math.abs(h.streak)} straight` : ''}.`);
    const mu = f.stat === 'dd' ? `${['pts', 'reb', 'ast'].map((s) => p.proj.proj[s].mu.toFixed(1) + ' ' + MODEL.SHORT[s].toLowerCase()).join(', ')}` : `${p.proj.proj[f.stat].mu.toFixed(1)} ${S}`;
    B('info', `Projects ${mu} in ${p.proj.minProj.toFixed(0)} minutes vs ${opp.abbr}.`);
    const an = VISION.anatomy(p, f.stat, f.k), up = an.filter((x) => x.v > 0.01).slice(0, 2), dn = an.filter((x) => x.v < -0.01).slice(0, 2);
    if (up.length) B('good', `Helps: ${up.map((x) => `${x.t} (+${(x.v * 100).toFixed(0)} pts)`).join('; ')}.`);
    if (dn.length) B('bad', `Hurts: ${dn.map((x) => `${x.t} (−${Math.abs(x.v * 100).toFixed(0)} pts)`).join('; ')}.`);
    if (!up.length && !dn.length) B('info', 'Nothing about this matchup moves him off his usual level.');
    if (st?.code && st.code !== 'ACTIVE') B('bad', `Injury report: ${st.code.toLowerCase()}${nt?.c ? `. ${nt.c}` : ''}`);
    const b = VISION.blowout(g); if (b.p >= 0.25 && g.state === 'pre') B('bad', `Blowout risk ${P(b.p)}: his fourth quarter could disappear.`);
    const tv = TV.isBig(g) && f.stat !== 'dd' ? TV.split(games, f.stat) : null; if (tv && tv.n >= 5) B('info', `National TV: averages ${tv.tv.toFixed(1)} ${S} in ${tv.n} TV games, ${tv.other.toFixed(1)} otherwise.`);
    // a safer rung, and the best partner in the same game
    const R = VISION.read(g);
    if (f.stat !== 'dd' && o.p < 0.62) { const s = R.legs.filter((l) => l.pl.espnId === f.id && l.stat === f.stat && l.k < f.k && l.fair >= 0.62).sort((a, b2) => b2.k - a.k)[0]; if (s) B('info', `Safer line: ${s.k}+ at ${P(s.fair)}${s.price != null ? ` (asks ${C(s.price)})` : ''}.`); }
    const me = PARLAY.legOf(pk, g), mate = R.picks.filter((l) => l.pl.espnId !== f.id && l.solid && (l.ev == null || l.ev > -0.02)).map((l) => ({ l, r: PARLAY.relation(me, PARLAY.legOf(l.p, g)).r })).filter((x) => x.r > -0.02).sort((a, b2) => (b2.r + b2.l.fair) - (a.r + a.l.fair))[0];
    if (mate && g.state === 'pre') { o.mate = mate.l; B('info', `Pairs best with ${mate.l.p.label} (${P(mate.l.fair)}).`); }
    const nw = CLOUD.news([f.n], 1, 36)[0]; if (nw) o.news = nw;
    return o;
  }
  return { list: load, has, toggle, pinned, label, analyse, gameOf, tick, seedDemo };
})();
