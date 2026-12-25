/* ============================================================
   app.js — state, feed loops, ESPN/NBA merge (fastest wins),
   scoring events, market calibration, routing, demo fallback
   ============================================================ */

const STATE = { todayKey: '', dateKey: '', dates: [], games: new Map(), list: [], box: new Map(), statAt: new Map(), pbp: new Map(), standings: null, focus: null, loaded: false, gen: 0 };

const APP = (() => {
  const timers = [];
  let running = false;
  const inArtifact = () => !!window.claude || /claude\.ai|claudeusercontent|anthropic/.test(location.hostname);

  function progress(state, period, clockSec, total) {
    const r = state === 'pre' ? 0 : state === 'in' ? 1 : 2;
    return r * 1e9 + (period || 0) * 1e6 + (period ? (720 - (clockSec ?? 720)) * 100 : 0) + (total || 0);
  }

  function makeGame(p) {
    const dateKey = U.etDateKey(new Date(p.date));
    const g = { ...p, dateKey, kkey: KALSHI.gameKey(U.kalshiDateCode(dateKey), p.away.code, p.home.code), events: [], shots: [], lastScoreAt: 0, pre: null, wp: null, kp: null, eval: null };
    g.ls = MODEL.liveState(g);
    return g;
  }

  function applyScore(g, hs, as, src, extra = {}) {
    const dh = hs - g.home.score, da = as - g.away.score;
    if (dh === 0 && da === 0) return;
    const prevMargin = g.home.score - g.away.score;
    g.home.score = hs; g.away.score = as;
    if (dh < 0 || da < 0 || !STATE.loaded || g.state === 'pre') return; // corrections / first load: no fx
    const now = Date.now();
    g.lastScoreAt = now;
    const el = U.minutesElapsed(g.period, g.clockSec);
    const newMargin = hs - as;
    const lead = (prevMargin > 0 && newMargin < 0) || (prevMargin < 0 && newMargin > 0);
    for (const [side, d] of [['home', dh], ['away', da]]) {
      if (d <= 0) continue;
      g.events.push({ t: now, side, pts: d, el });
      UI.scoreFx(g, side, Math.min(d, 3), { leadChange: lead });
    }
    if (g.events.length > 200) g.events.splice(0, g.events.length - 200);
    computeRun(g);
  }
  function computeRun(g) {
    const el = U.minutesElapsed(g.period, g.clockSec);
    const win = g.events.filter((e) => el - e.el <= 4.5);
    const h = U.sum(win.filter((e) => e.side === 'home').map((e) => e.pts)), a = U.sum(win.filter((e) => e.side === 'away').map((e) => e.pts));
    g.run = h >= a ? { side: 'home', pts: h, opp: a } : { side: 'away', pts: a, opp: h };
  }

  function mergeEspn(list) {
    for (const p of list) {
      let g = STATE.games.get(p.id);
      if (!g) { g = makeGame(p); STATE.games.set(p.id, g); continue; }
      const cur = progress(g.state, g.period, g.clockSec, g.home.score + g.away.score);
      const inc = progress(p.state, p.period, p.clockSec, p.home.score + p.away.score);
      if (p.odds !== undefined || p.name) Object.assign(g, { odds: p.odds || g.odds, espnWP: p.espnWP ?? g.espnWP, lastPlay: p.lastPlay && (!g.lastPlay || inc >= cur) ? p.lastPlay : g.lastPlay, broadcast: p.broadcast || g.broadcast, nat: p.nat?.length ? p.nat : g.nat, note: p.note || g.note, venue: p.venue?.name ? p.venue : g.venue });
      for (const side of ['home', 'away']) { g[side].record = p[side].record || g[side].record; if (p[side].logo) g[side].logo = p[side].logo; }
      if (inc >= cur) {
        Object.assign(g, { state: p.state, statusName: p.statusName, detail: p.detail, shortDetail: p.shortDetail, period: p.period, clockSec: p.clockSec, displayClock: p.displayClock, completed: p.completed });
        const n = (x) => x.line.length; if (n(p.home) >= n(g.home) || p.state !== 'in') { g.home.line = p.home.line; g.away.line = p.away.line; }
        const [hs, as] = p.state === 'in' ? LIVE.floor(g, p.home.score, p.away.score) : [p.home.score, p.away.score]; applyScore(g, hs, as, 'espn'); LIVE.quarters(g);
      }
    }
  }
  function mergeNba(sb) {
    if (!sb) return;
    for (const n of sb.games) {
      const g = STATE.list.find((x) => x.home.code === n.home.code && x.away.code === n.away.code && Math.abs(x.date - n.timeUTC) < 20 * 3600e3) || [...STATE.games.values()].find((x) => x.home.code === n.home.code && x.away.code === n.away.code && x.dateKey === STATE.todayKey);
      if (!g) continue;
      g.nbaId = n.gameId;
      const st = n.status === 2 ? 'in' : n.status === 3 ? 'post' : 'pre';
      const cur = progress(g.state, g.period, g.clockSec, g.home.score + g.away.score);
      const inc = progress(st, n.period, n.clockSec, n.home.score + n.away.score);
      if (inc > cur || (inc === cur && st !== 'pre')) {
        const was = g.state;
        g.state = st; g.period = n.period || g.period;
        if (n.clockSec != null) g.clockSec = n.clockSec;
        if (st === 'in') {
          const txt = n.statusText || '';
          g.statusName = /half/i.test(txt) ? 'STATUS_HALFTIME' : /end/i.test(txt) ? 'STATUS_END_PERIOD' : 'STATUS_IN_PROGRESS';
          if (g.clockSec === 0 && !/half|end/i.test(txt) && n.period < 4) g.statusName = 'STATUS_END_PERIOD';
        }
        if (st === 'post') { g.statusName = 'STATUS_FINAL'; g.detail = n.statusText || 'Final'; }
        if (n.home.line.length) g.home.line = n.home.line;
        if (n.away.line.length) g.away.line = n.away.line;
        applyScore(g, n.home.score, n.away.score, 'nba'); LIVE.quarters(g);
        if (was !== st) g.srcFlip = Date.now();
      }
    }
  }

  function resort() {
    const rank = { in: 0, pre: 1, post: 2 };
    STATE.list = [...STATE.games.values()].sort((a, b) => rank[a.state] - rank[b.state] || a.date - b.date);
    KALSHI.setGames(STATE.list);
  }

  // ---------- derived numbers per game ----------
  function derive(g) {
    g.ls = MODEL.liveState(g);
    const mk = KALSHI.marketsFor(g.kkey);
    const rec = INTEL.get(g.id);
    // pregame consensus: once the game tips, freeze the last pregame snapshot (live Kalshi
    // prices must not leak into the "pregame" anchor); if we never saw pregame, use book + BPI only
    if (g.state === 'pre') { g.pre = MODEL.pregame(g, rec?.summary, mk); g.preSnap = g.pre; }
    else g.pre = g.preSnap || MODEL.pregame(g, rec?.summary, []);
    const mlH = mk.find((m) => m.kind === 'ml' && !m.seg && m.side === 'home'), mlA = mk.find((m) => m.kind === 'ml' && !m.seg && m.side === 'away');
    let kp = KALSHI.mid(mlH); if (kp == null && KALSHI.mid(mlA) != null) kp = 1 - KALSHI.mid(mlA);
    g.kp = kp;
    const now = Date.now();
    if (g.state === 'in') {
      // calibrate strength to the market only when it is settled (no scoring in the last 20s)
      const quiet = !g.lastScoreAt || now - g.lastScoreAt > 20000;
      // late in games the strength inversion amplifies noise (÷τ), so only calibrate with >~10 min left
      if (kp != null && quiet && g.ls.tau > 0.2 && (mlH || mlA).seenAt > now - 15000) {
        const sm = MODEL.impliedSpread(g.ls, kp);
        const smc = U.clamp(sm, g.pre.spread - 8, g.pre.spread + 8);
        g.sMkt = g.sMkt == null ? smc : g.sMkt * 0.85 + smc * 0.15;
      }
      const tl = mk.filter((m) => m.kind === 'total' && !m.seg && m.th).map((m) => ({ line: m.th.line, p: MODEL.mid(m) }));
      if (quiet && tl.length && g.ls.rem > 3) {
        const sd = MODEL.SIG_T * Math.sqrt(g.ls.tau);
        let s = 0, w = 0; for (const r of tl) { if (r.p == null || r.p < 0.05 || r.p > 0.95) continue; const mu = r.line + sd * U.normInv(r.p); const wt = r.p * (1 - r.p); s += mu * wt; w += wt; }
        if (w) {
          const rm = U.clamp((s / w - g.ls.total) / Math.max(0.5, MODEL.remPace(g.ls)), 3.4, 6.0);
          g.rMkt = g.rMkt == null ? rm : g.rMkt * 0.85 + rm * 0.15;
        }
      }
    }
    // Phase 2.3 fatigue differential (home − away), half weight: the consensus already prices part of rest/travel
    if (rec && INTEL.reportLoaded(rec)) { g.fat = { home: INTEL.fatigue(rec, g, 'home'), away: INTEL.fatigue(rec, g, 'away') }; g.fatAdj = 0.5 * (g.fat.home.marginPts - g.fat.away.marginPts); }
    else g.fatAdj = 0;
    g.sEff = (g.sMkt != null ? 0.5 * g.pre.spread + 0.5 * g.sMkt : g.pre.spread) + g.fatAdj;
    g.tEff = g.pre.total;
    g.wp = g.state === 'pre' ? g.pre.pHome : MODEL.pHomeWin(g.ls, g.sEff);
    if (g.state !== 'pre') {
      const H = g.wpHist || (g.wpHist = []), el = g.ls.elapsed, last = H[H.length - 1];
      if (!last || el - last.el >= 0.15 || Math.abs(g.wp - last.wp) >= 0.01) { H.push({ el, wp: g.wp, kp: g.kp }); if (H.length > 700) H.splice(1, 1); }
    }
    if (g.plays?.length) fromPlays(g);
    if (g.state === 'in') computeRun(g);
  }

  // ---------- loops ----------
  function every(ms, fn, gen) {
    const run = async () => {
      if (gen !== STATE.gen) return;
      const t0 = Date.now();
      try { if (!document.hidden) await fn(); } catch (e) { console.warn(e); }
      if (gen !== STATE.gen) return;
      const d = typeof ms === 'function' ? ms() : ms;
      timers.push(setTimeout(run, Math.max(50, d - (Date.now() - t0))));
    };
    run();
  }
  const anyLive = () => STATE.list.some((g) => g.state === 'in' || (g.state === 'pre' && g.date - Date.now() < 5 * 60e3 && g.date - Date.now() > -30 * 60e3));
  const soon = () => STATE.list.some((g) => g.state === 'pre' && g.date - Date.now() < 3 * 3600e3);

  async function pollScores() {
    const keys = [...new Set([STATE.todayKey, STATE.dateKey, ...MYB.dateKeys()])];
    const res = await Promise.allSettled(keys.map((k) => ESPN.scoreboard(k)));
    let ok = false;
    for (const r of res) if (r.status === 'fulfilled') { mergeEspn(r.value); ok = true; }
    if (ok) { resort(); STATE.loaded = true; if (STATE.down) { STATE.down = false; if (!NET.isDemo()) UI.banner(''); } }
    return ok;
  }
  async function pollNba() {
    const sb = await NBA.scoreboard();
    mergeNba(sb);
  }

  // the open game plus every game with an open bet or a parlay-builder leg gets the fast live feed
  async function pollFocus() {
    const ids = [...new Set([STATE.focus, ...MYB.watch()].filter(Boolean))];
    await Promise.all(ids.map((id) => { const g = STATE.games.get(id); return g ? pollGame(g).catch(() => { }) : null; }));
  }
  // the open live game: the small feed each second, the full box and plays the moment something changes
  const mergeOne = (L) => { mergeEspn(L); const g = STATE.games.get(L[0]?.id); if (g) mergeOne.score(g); };
  mergeOne.score = (g) => { const f = g.floor; if (g.state === 'in' && f && Date.now() - f.t < 15e3) applyScore(g, Math.max(g.home.score, f.hs), Math.max(g.away.score, f.as), 'box'); LIVE.quarters(g); };
  mergeOne.box = (g, b, src) => { setBox(g, b, src); };
  const espnSrc = (g) => !g.nbaId || (g._boxFail || 0) > 2; // the league's own feed blocks browsers on most hosts
  async function pollOpen() { const g = STATE.focus && STATE.games.get(STATE.focus); if (!g || NET.isDemo() || !espnSrc(g) || !INTEL.get(g.id)) return; if (g.state === 'in' || (g.state === 'post' && Date.now() - g.date < 5 * 3600e3 && !g._fin)) { await LIVE.poll(g, mergeOne); if (g.state === 'post' && (g.plays || []).some((p) => /^end of game/i.test(p.raw))) g._fin = 1; } }
  async function pollGame(g) {
    const live = g.state === 'in';
    const tasks = [];
    if (live || g.state === 'post') {
      if (g.nbaId && (!g._boxAt || Date.now() - g._boxAt > (live ? 2000 : 30000))) {
        g._boxAt = Date.now();
        tasks.push(NBA.box(g.nbaId).then((b) => setBox(g, b, 'nba')).catch(() => { g._boxFail = (g._boxFail || 0) + 1; }));
      }
      if (g.nbaId && (!g._pbpAt || Date.now() - g._pbpAt > (live ? 3000 : 60000))) {
        g._pbpAt = Date.now();
        tasks.push(NBA.pbp(g.nbaId).then((a) => setPbp(g, a)).catch(() => { }));
      }
    }
    const rec = INTEL.get(g.id);
    const propsWaiting = rec && !rec.loading && rec.players.size === 0 && Date.now() - (g._intelAt || 0) > 5000 && KALSHI.marketsFor(g.kkey).some((m) => m.kind === 'prop');
    const own = g.id === STATE.focus && live && espnSrc(g) && !NET.isDemo(), espnLive = live && espnSrc(g) && !own; // own: LIVE.poll brings the box and plays
    if (!rec || propsWaiting || Date.now() - (g._intelAt || 0) > (live ? (espnLive ? 3000 : 15000) : 90000)) {
      g._intelAt = Date.now();
      tasks.push(INTEL.ensure(g, { props: true, focus: true, fast: espnLive }).then((r) => {
        if (espnSrc(g) && g.state !== 'pre' && r.summary && r.summary !== g._sumSeen) { g._sumSeen = r.summary; if (!own || !STATE.box.get(g.id)) LIVE.take(g, r.summary, setBox); }
        STATE.liveAt = Date.now();
      }));
    } else if (rec && Date.now() - rec.projAt > 30000) INTEL.project(g, rec);
    await Promise.all(tasks);
  }

  function setBox(g, b, src) {
    if (!b) return;
    const rec = INTEL.get(g.id);
    const byEspn = new Map();
    for (const p of b.players) {
      if (src === 'espn') { byEspn.set(p.espnId, p); continue; }
      let id = null;
      if (rec) {
        for (const q of rec.players.values()) if (U.nameScore(q.name, p.name) >= 0.9) { id = q.espnId; break; }
        if (!id) for (const side of ['home', 'away']) for (const q of rec.rosters[side] || []) if (!id && U.nameScore(q.name, p.name) >= 0.9) id = q.espnId;
      }
      if (id) { p.espnId = id; byEspn.set(id, p); }
    }
    // remember when each player's stats last changed (drives per-prop stale-quote detection)
    const prev = STATE.box.get(g.id);
    if (prev) {
      const now = Date.now();
      for (const [id, p] of byEspn) {
        const o = prev.byEspn.get(id); if (!o) continue;
        for (const k of ['pts', 'reb', 'ast', 'fg3m', 'stl', 'blk']) if ((p[k] || 0) > (o[k] || 0)) STATE.statAt.set(`${id}:${k}`, now);
      }
    }
    STATE.box.set(g.id, { players: b.players, byEspn, at: Date.now(), src });
  }
  function setPbp(g, acts) {
    if (!acts) return;
    g.hasPbp = true; let poss = null; LIVE.fromNba(g, acts);
    const last = acts[acts.length - 1];
    if (last?.poss) { const tid = String(last.poss); poss = acts.find((a) => String(a.teamId) === tid)?.team; }
    g.poss = poss ? (poss === g.home.code ? 'home' : 'away') : null;
  }

  // the plays know every basket: momentum and runs read them
  function fromPlays(g) { if (g._evSig === g.plays) return; g._evSig = g.plays; const ev = []; let ph = 0, pa = 0; for (const p of g.plays) { if (p.hs == null || p.as == null) continue; const el = U.minutesElapsed(p.per, p.clk ?? 0); if (p.hs > ph) ev.push({ t: p.at || 0, side: 'home', pts: p.hs - ph, el }); if (p.as > pa) ev.push({ t: p.at || 0, side: 'away', pts: p.as - pa, el }); ph = Math.max(ph, p.hs); pa = Math.max(pa, p.as); } if (ev.length) { g.events = ev.slice(-200); computeRun(g); } }

  // background: deep data + boxes for games that matter soon, so the ticker can include props
  let bgBusy = false;
  async function background() {
    if (bgBusy) return; bgBusy = true;
    try {
      const cands = STATE.list.filter((g) => g.state === 'in' || (g.state === 'pre' && (g.date - Date.now() < 6 * 3600e3 || g.dateKey === STATE.dateKey)));
      for (const g of cands) {
        if (g.id === STATE.focus) continue;
        const rec = INTEL.get(g.id);
        const hasProps = KALSHI.marketsFor(g.kkey).some((m) => m.kind === 'prop');
        const needProps = rec && !rec.loading && rec.players.size === 0 && Date.now() - (g._bgAt || 0) > 10000;
        if (!rec || needProps || Date.now() - (g._bgAt || 0) > (g.state === 'in' ? 60000 : INTEL.ttl(g))) {
          g._bgAt = Date.now();
          await INTEL.ensure(g, { props: true, deep: true }); // logs load even without Kalshi props (model picks)
          break; // one game per cycle to stay gentle
        }
        if (g.state === 'in' && g.nbaId && hasProps && (!g._boxAt || Date.now() - g._boxAt > 8000)) {
          g._boxAt = Date.now();
          await NBA.box(g.nbaId).then((b) => setBox(g, b, 'nba')).catch(() => { });
        }
      }
    } finally { bgBusy = false; }
  }

  let evalAt = new Map();
  function evaluateAll() {
    const now = Date.now();
    for (const g of STATE.list) {
      derive(g);
      // the open game re-prices every tick (0.5s), other live games every ~0.9s
      const every = g.id === STATE.focus && g.state === 'in' ? 0 : g.state === 'in' || g.id === STATE.focus ? 900 : 4000;
      if (!evalAt.get(g.id) || now - evalAt.get(g.id) >= every) {
        evalAt.set(g.id, now);
        g.eval = PICKS.evaluate(g); // always: Kalshi, sportsbook and model-only picks
      }
    }
  }

  let vAt = 0, dayAt = 0;
  function uiTick() {
    if (Date.now() - dayAt > 15e3) { dayAt = Date.now(); rollover(); }
    evaluateAll();
    UI.renderGames();
    UI.renderTicker();
    UI.updateFinder(false);
    RADAR.tick();
    MYB.tick();
    COACH.tick();
    if (Date.now() - vAt > 1800) { vAt = Date.now(); VIEWS.render(false); VISION.track(); }
    UI.renderFeeds();
  }

  const today = () => (NET.isDemo() ? U.etDateKey() : U.dayKey());
  /** a new basketball day: yesterday's games, picks and tickets leave the app */
  function rollover() {
    const k = today(); if (NET.isDemo() || !STATE.todayKey || k === STATE.todayKey) return false; const was = STATE.todayKey, keep = new Set([STATE.focus, ...MYB.watch()]);
    STATE.todayKey = k; STATE.dates = Array.from({ length: 7 }, (_, i) => U.addDaysKey(k, i)); if (STATE.dateKey < k || STATE.dateKey === was) STATE.dateKey = k;
    for (const [id, g] of STATE.games) if (g.dateKey < k && !keep.has(id)) { STATE.games.delete(id); STATE.box.delete(id); evalAt.delete(id); }
    got.clear(); resort(); UI.renderDates(); UI.renderGames(); pollScores().then(() => { UI.renderGames(); return KALSHI.discover(); }).catch(() => { }); setTimeout(() => loadDate(STATE.dates[1]).catch(() => { }), 5000); return true;
  }
  async function boot() {
    U.setGold(!!U.store.get('gold', false));
    STATE.gen++;
    const gen = STATE.gen;
    timers.forEach(clearTimeout); timers.length = 0;
    STATE.games.clear(); got.clear(); STATE.list = []; STATE.box.clear(); STATE.statAt.clear(); STATE.loaded = false;
    STATE.todayKey = today();
    if (!STATE.dateKey || STATE.dateKey < STATE.todayKey) STATE.dateKey = STATE.todayKey;
    STATE.dates = Array.from({ length: 7 }, (_, i) => U.addDaysKey(STATE.todayKey, i));
    UI.renderDates();
    UI.renderGames();
    const first = await Promise.allSettled([pollScores(), pollNba()]);
    if (gen !== STATE.gen) return;
    const espnOk = first[0].status === 'fulfilled' && first[0].value;
    if (!espnOk && !NET.isDemo()) {
      if (inArtifact()) { startDemo(true); return; }
      UI.banner(`<b>Can't reach the live feeds from this page.</b> It keeps retrying by itself. Check your connection, or <button class="gel" id="bDemo">run the demo</button>.`, 'warn'); STATE.down = true;
      document.getElementById('bDemo')?.addEventListener('click', () => startDemo());
    }
    resort();
    UI.renderGames();
    KALSHI.discover().catch(() => { });
    every(() => (anyLive() ? (NET.isDemo() ? 1000 : 3000) : 15000), pollScores, gen); // the slate feed itself only changes every ~10 s
    every(1000, pollOpen, gen);
    // NBA CDN blocks browsers on proxy-less hosts: after repeated failures check only every 2 min (ESPN covers live data)
    every(() => (NET.health('nba').level === 'down' && NET.state.nba.fail >= 3 ? 120000 : anyLive() ? 1000 : 30000), () => pollNba().catch(() => { }), gen);
    every(250, () => { const f = STATE.focus && STATE.games.get(STATE.focus); KALSHI.tick({ anyLive: anyLive(), soon: soon(), focusKey: f?.kkey, focusLive: f?.state === 'in' }); }, gen);
    every(1000, pollFocus, gen);
    every(3000, background, gen);
    every(500, uiTick, gen);
    every(20e3, () => CLOUD.tick(anyLive()), gen);
    every(4000, FAVS.tick, gen);
    timers.push(setTimeout(() => loadDate(STATE.dates[1]).catch(() => { }), 9000)); // tomorrow's card, for night-before picks
    route();
  }

  function startDemo(auto) {
    NET.setDemo(true);
    UI.banner(`<b>Demo simulation</b> — real teams and arenas, fictional players, simulated scores and Kalshi-style prices with deliberate lag.${auto ? ' claude.ai blocks live sports data inside artifacts; open the hosted app for real ESPN, NBA and Kalshi feeds.' : ''} <button class="gel" id="bLive">Try live feeds</button>`, 'demo');
    document.getElementById('bLive')?.addEventListener('click', startLive);
    boot();
  }
  function startLive() { NET.setDemo(false); UI.banner(''); boot(); }

  function route() {
    const m = location.hash.match(/^#game-(\d+)/);
    if (m) { if (!UI.openFinder(m[1])) setTimeout(route, 600); }
    else UI.closeFinder();
  }

  function focus(id) {
    STATE.focus = id;
    if (id) { const g = STATE.games.get(id); if (g) { g._intelAt = 0; pollFocus(); } }
  }
  const got = new Set();
  const hasDate = (k) => got.has(k) || k === STATE.dateKey || k === STATE.todayKey;
  async function loadDate(k) { got.add(k); try { mergeEspn(await ESPN.scoreboard(k)); resort(); } catch (e) { got.delete(k); throw e; } }
  function setDate(k) { STATE.dateKey = k; UI.renderDates(); pollScores().then(() => { resort(); UI.renderGames(); }); UI.renderGames(); }

  // newest build straight from the repo: a static host that serves an old copy can no longer pin the app to it
  const born = Date.now(); let ready = null;
  async function freshen() {
    if (location.protocol !== 'https:' || inArtifact() || !window.__CEV || ready || !('caches' in window)) return;
    const m = location.hostname === 'raw.githack.com' && location.pathname.match(/^(.+\/)index\.html$/), base = m ? 'https://raw.githubusercontent.com' + m[1] : new URL('./', location.href).href;
    try {
      const get = async (f) => { const r = await fetch(base + f, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); return r.text(); };
      const v = ((await get('sw.js')).match(/'ce-([0-9a-f]{10})'/) || [])[1]; if (!v || v === window.__CEV) return;
      const h = await get('app.html'); if (!h.includes(`__CEV='${v}'`) || !/<\/html>\s*$/.test(h)) return;
      await (await caches.open('ce-live')).put(new URL('./index.html', location.href).href, new Response(h, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
      ready = v; let tried = null; try { tried = sessionStorage.getItem('ce-up'); sessionStorage.setItem('ce-up', v); } catch { }
      const go = () => { if (navigator.serviceWorker?.controller) location.reload(); else location.replace(location.pathname + '?v=' + v + location.hash); };
      if (tried === v) return; // already tried once in this tab: never loop
      if (Date.now() - born < 12000 && !VIEWS.touched()) return go();
      UI.banner('<b>A newer version is ready.</b> <button class="gel" id="bNew">Update now</button>'); document.getElementById('bNew')?.addEventListener('click', go);
    } catch { }
  }

  function start() {
    if (running) return; running = true;
    // installable app: cache the shell for instant launch from the home screen
    if ('serviceWorker' in navigator && location.protocol === 'https:' && !inArtifact()) navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => { });
    setTimeout(freshen, 1500); setInterval(freshen, 20 * 60e3);
    if (/debug/.test(location.hash)) window.__ESPN = ESPN.parseSummary, window.__CE = { COACH, STATE, KALSHI, PICKS, MODEL, INTEL, NET, U, DEMO, PARLAY, SCOUT, MYB, UIX: UI, VISION, FAVS, RADAR, BUDDY, CLOUD, TV, ROTA, VIEWS, APP, LIVE, COURT };
    VIEWS.init();
    UI.init();
    MYB.init();
    COACH.init();
    document.fonts?.ready?.then(() => COURT.invalidate());
    window.addEventListener('hashchange', route);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && STATE.loaded) { if (!rollover()) pollScores(); pollNba().catch(() => { }); freshen(); } });
    if (/demo/.test(location.hash) || new URLSearchParams(location.search).has('demo')) startDemo();
    else boot();
  }

  return { start, focus, setDate, loadDate, hasDate, startDemo, startLive, restart: boot };
})();
