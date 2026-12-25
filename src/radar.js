/* ============================================================
   radar.js — odds history, the expected and projected lines, and
   the comeback radar. The comeback odds are fitted on 453 real
   2026-27 games and checked on games held out of the fit
   (said 25% / 35% / 45% / 60% → happened 25% / 38% / 43% / 62%).
   ============================================================ */

const RADAR = (() => {
  const ST = new Map(), EV = [], lg = (p) => Math.log(p / (1 - p)), sg = (z) => 1 / (1 + Math.exp(-z));
  // measured on the same 453 games: an alert gives a median 6 minutes of warning; 54% of alerted teams took the lead, 30% won
  const RECORD = { alerts: 454, led: 54, won: 30, warn: 6 };
  let on = U.store.get('radar', true), push = U.store.get('radarPush', false);
  /** chance the trailing team takes the lead at some point before the end */
  function leadChance(g) {
    const ls = g.ls; if (!ls || ls.pre || ls.post || !ls.margin || ls.elapsed < 4) return null;
    const side = ls.margin < 0 ? 'home' : 'away', D = Math.abs(ls.margin), pw = side === 'home' ? g.wp : 1 - g.wp;
    return { side, D, win: pw, lead: U.clamp(sg(1.724 + 0.788 * lg(U.clamp(pw, 0.004, 0.99)) - 0.394 * D / Math.sqrt(ls.rem + 0.5)), pw, 0.97) };
  }
  function seedHistory(g, S) { // replay the scoring so far, so opening the app mid-game still knows the biggest deficits
    if (S.seeded === (g.events?.length || 0) || !g.events?.length) return; const first = !S.seeded; S.seeded = g.events.length; if (!first) return;
    let m = 0; for (const e of g.events) { m += e.side === 'home' ? e.pts : -e.pts; S.max.home = Math.max(S.max.home, -m); S.max.away = Math.max(S.max.away, m); }
  }
  function tick() {
    const now = Date.now();
    for (const g of STATE.list) {
      if (g.state === 'post') continue;
      let S = ST.get(g.id); if (!S) { S = { max: { home: 0, away: 0 }, low: { home: null, away: null }, fired: {}, clock: [], swing: [], n: 0 }; ST.set(g.id, S); }
      // clock history of the win price and the model (works before tip-off too)
      const p = g.kp ?? null, w = g.wp ?? null, last = S.clock[S.clock.length - 1];
      if ((p != null || w != null) && (!last || now - last.t > (g.state === 'in' ? 10e3 : 60e3) || Math.abs((last.w ?? 0) - (w ?? 0)) > 0.015)) { S.clock.push({ t: now, p, w }); if (S.clock.length > 1500) S.clock.splice(0, 300); }
      if (g.state !== 'in') continue;
      seedHistory(g, S);
      const m = g.ls.margin; S.max.home = Math.max(S.max.home, -m); S.max.away = Math.max(S.max.away, m);
      const c = leadChance(g); S.now = c;
      if (c) {
        const s = c.side;
        if (S.max[s] >= 8) S.low[s] = S.low[s] == null ? c.lead : Math.min(S.low[s], c.lead);
        const up = S.low[s] != null ? c.lead - S.low[s] : 0; S.up = up;
        if (S.max[s] >= 8 && up >= 0.12 && c.D >= 3 && g.ls.elapsed <= 44 && !S.fired[s]) { S.fired[s] = now; fire(g, { k: 'come', side: s, t: `${g[s].name} comeback building`, d: `Down ${c.D} (was ${S.max[s]}). ${Math.round(c.lead * 100)}% to take the lead, ${Math.round(c.win * 100)}% to win.`, lead: c.lead }); }
        if (up < 0.03 && S.fired[s] && now - S.fired[s] > 8 * 60e3) S.fired[s] = 0; // the push died; a new one may be reported
      }
      // big swing: win probability moved 14+ points within three game minutes
      const el = g.ls.elapsed; S.swing.push({ el, w }); while (S.swing.length && el - S.swing[0].el > 3) S.swing.shift();
      const b = S.swing[0], d = b ? w - b.w : 0;
      if (Math.abs(d) >= 0.14 && now - (S.fired.swing || 0) > 6 * 60e3 && g.ls.rem > 1) { S.fired.swing = now; const s = d > 0 ? 'home' : 'away'; fire(g, { k: 'swing', side: s, t: `Big shift to ${g[s].name}`, d: `Win chance moved ${Math.round(Math.abs(d) * 100)} points in ${Math.max(1, Math.round(el - b.el))} game minute${Math.max(1, Math.round(el - b.el)) > 1 ? 's' : ''}${g.run?.side === s && g.run.pts >= 7 ? ` on a ${g.run.pts}–${g.run.opp} run` : ''}.` }); }
    }
  }
  function fire(g, e) {
    const x = { ...e, g: g.id, at: Date.now(), clock: `${U.periodShort(g.ls.period)} ${U.fmtClock(g.ls.clockSec)}`, n: `${g.away.abbr}@${g.home.abbr}` };
    EV.unshift(x); if (EV.length > 40) EV.pop();
    if (!on || !STATE.loaded) return;
    VIEWS.alert(x); try { navigator.vibrate?.([60, 60, 140]); } catch { }
    if (push && typeof Notification !== 'undefined' && Notification.permission === 'granted') { const o = { body: `${x.n} ${x.clock}: ${x.d}`, icon: './icons/icon-192.png', tag: g.id + e.k }; navigator.serviceWorker?.getRegistration?.().then((r) => (r ? r.showNotification(x.t, o) : new Notification(x.t, o))).catch(() => { }); }
  }
  async function setPush(v) { if (v && typeof Notification !== 'undefined' && Notification.permission !== 'granted') { try { v = (await Notification.requestPermission()) === 'granted'; } catch { v = false; } } if (typeof Notification === 'undefined') v = false; push = v; U.store.set('radarPush', v); return v; }
  function setOn(v) { on = v; U.store.set('radar', v); }

  // ---------- lines for the odds chart ----------
  /** before tip-off: the path the win price takes if the game follows the spread exactly */
  function expected(g) {
    const sp = g.pre?.spread ?? 2, out = [];
    for (let el = 0; el <= 48; el += 2) { const m = sp * el / 48; out.push({ el, p: MODEL.pHomeWin({ pre: false, post: false, margin: m, elapsed: Math.max(el, 0.01), rem: 48 - el, tau: (48 - el) / 48, period: Math.min(4, 1 + Math.floor(el / 12)), clockSec: 0 }, sp) }); }
    out[out.length - 1].p = sp >= 0 ? 1 : 0; return out;
  }
  /** from now: the middle path and the range two out of three games stay inside */
  function projected(g) {
    const ls = g.ls; if (!ls || ls.pre || ls.post) return null;
    const mid = [], hi = [], lo = [], end = ls.elapsed + ls.rem, D = MODEL.marginDist(ls, g.sEff);
    for (let i = 0; i <= 12; i++) {
      const f = i / 12, el = ls.elapsed + ls.rem * f, rem = Math.max(0.01, ls.rem * (1 - f)), mu = ls.margin + (D.mu - ls.margin) * f, sd = D.sd * Math.sqrt(f) * 0.97;
      const pr = (m) => (i === 12 ? (m > 0 ? 1 : 0) : MODEL.pHomeWin({ pre: false, post: false, margin: m, elapsed: el, rem, tau: rem / 48, period: 4, clockSec: 1 }, g.sEff));
      mid.push({ el, p: pr(mu) }); hi.push({ el, p: pr(mu + sd) }); lo.push({ el, p: pr(mu - sd) });
    }
    return { mid, hi, lo, end, mu: D.mu };
  }
  /** clock-time price history: Kalshi's cloud history joined with what this device saw */
  function clock(g, hours) {
    const from = hours ? Date.now() - hours * 3600e3 : 0, a = CLOUD.odds(g).filter((x) => x.t >= from), mine = (ST.get(g.id)?.clock || []).filter((x) => x.t >= from);
    const lastT = a.length ? a[a.length - 1].t : 0, K = [...a, ...mine.filter((x) => x.p != null && x.t > lastT).map((x) => ({ t: x.t, p: x.p }))];
    return { k: K, m: mine.filter((x) => x.w != null).map((x) => ({ t: x.t, p: x.w })) };
  }
  /** how loud the radar is for a game: 0–100, with its reasons (context, from the live box score) */
  function gauge(g) {
    const S = ST.get(g.id), c = g.state === 'in' ? leadChance(g) : null; if (!c || c.D < 4) return null;
    const box = STATE.box.get(g.id)?.players || [], T = (s) => box.filter((p) => (p.ha || (String(p.teamId) === String(g.home.id) ? 'home' : 'away')) === s), sum = (s, k) => U.sum(T(s).map((p) => p[k] || 0)), o = c.side === 'home' ? 'away' : 'home', why = [];
    if (g.run?.side === c.side && g.run.pts - g.run.opp >= 5) why.push(`on a ${g.run.pts}–${g.run.opp} run`);
    const a3 = sum(o, 'fg3a'), m3 = sum(o, 'fg3m'), b3 = sum(c.side, 'fg3a'), n3 = sum(c.side, 'fg3m');
    if (a3 >= 12 && m3 / a3 >= 0.45) why.push(`${g[o].abbr} is hot from three (${m3}/${a3}), hard to keep up`); if (b3 >= 12 && n3 / b3 <= 0.27) why.push(`${g[c.side].abbr} is cold from three (${n3}/${b3})`);
    const ft = T(o).filter((p) => p.pf >= 4 && p.min >= 12).map((p) => VISION.last(p.name)); if (ft.length && g.ls.period <= 3) why.push(`${ft.slice(0, 2).join(' and ')} in foul trouble`);
    if (g.sEff * (c.side === 'home' ? 1 : -1) >= 3) why.push(`${g[c.side].abbr} is the stronger team by the spread`);
    return { ...c, up: S?.up || 0, max: S?.max[c.side] || c.D, why, hot: !!S?.fired[c.side] };
  }
  return { tick, leadChance, expected, projected, clock, gauge, events: EV, RECORD, setPush, setOn, get on() { return on; }, get push() { return push; }, ST };
})();
