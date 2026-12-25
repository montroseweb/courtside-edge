/* ============================================================
   rota.js — coaching rotations rebuilt from ESPN play-by-play:
   who is on the floor each quarter, when starters first sit,
   the closing five, and what the coach does in blowouts
   ============================================================ */

const ROTA = (() => {
  /** plays: [{period, clockSec, text, type, who:[ids], hs, as}] · starters: {home:[ids], away:[ids]}
   *  → Map(id → {q:[minutes per period], first: elapsed minute of first exit, close: on court for the last 3 minutes}) */
  function minutes(plays, starters, sideOf) {
    const out = new Map(), on = new Map(), nP = Math.max(4, ...plays.map((p) => p.period || 0));
    const rec = (id) => out.get(id) || out.set(id, { q: new Array(nP).fill(0), first: null, close: false, side: sideOf(id) }).get(id);
    const lenOf = (p) => (p <= 4 ? 12 : 5);
    for (const side of ['home', 'away']) for (const id of starters[side]) { rec(id); on.set(id, 12); }
    let cur = 1;
    const endPeriod = (p) => { for (const [id, since] of on) rec(id).q[p - 1] += Math.max(0, since); };
    for (const pl of plays) {
      const p = pl.period || cur;
      while (cur < p) { endPeriod(cur); cur++; for (const id of on.keys()) on.set(id, lenOf(cur)); }
      if (!/enters the game/i.test(pl.text) || pl.who.length < 2) continue;
      const t = (pl.clockSec ?? 0) / 60, [a, b] = pl.who;
      if (on.has(b)) { const r = rec(b); r.q[p - 1] += Math.max(0, on.get(b) - t); on.delete(b); if (r.first == null) r.first = (p - 1) * 12 + (lenOf(p) - t); }
      rec(a); if (!on.has(a)) on.set(a, t);
    }
    endPeriod(cur);
    for (const id of on.keys()) rec(id).close = true;
    return out;
  }
  /** one team's rotation from one raw ESPN summary: {id: {q, first, close, start, min, name, pos}}, plus the lead after three */
  function fromSummary(j, teamId) {
    const comp = j?.header?.competitions?.[0], H = String((comp?.competitors || []).find((c) => c.homeAway === 'home')?.team?.id || '');
    const box = ESPN.parseBox(j); if (!box.length || !(j.plays || []).length) return null;
    const side = new Map(box.map((p) => [p.espnId, p.teamId === H ? 'home' : 'away'])), my = teamId === H ? 'home' : 'away';
    const st = { home: [], away: [] }; for (const p of box) if (p.starter) st[side.get(p.espnId)].push(p.espnId);
    if (st[my].length !== 5) return null;
    const plays = j.plays.map((p) => ({ period: +p.period?.number || 0, clockSec: U.clockStr(p.clock?.displayValue), text: p.text || '', who: (p.participants || []).map((q) => String(q.athlete?.id || '')), hs: U.num(p.homeScore), as: U.num(p.awayScore) }));
    const m = minutes(plays, st, (id) => side.get(id));
    let q3 = 0; for (const p of plays) { if (p.period > 3) break; if (p.hs != null) q3 = p.hs - p.as; }
    const pl = {}; for (const p of box) if (p.teamId === teamId && p.min > 0) { const r = m.get(p.espnId); pl[p.espnId] = { name: p.name, pos: p.pos, min: p.min, start: p.starter, q: r ? r.q.slice(0, 4).map((x) => +x.toFixed(1)) : null, first: r?.first ?? null, close: !!r?.close }; }
    return { q3: my === 'home' ? q3 : -q3, pl };
  }
  /** combine several games into one coaching profile */
  function profile(games) {
    const G = games.filter(Boolean); if (!G.length) return null;
    const P = {};
    for (const g of G) for (const id in g.pl) { const x = g.pl[id], o = P[id] || (P[id] = { id, name: x.name, pos: x.pos, n: 0, min: 0, starts: 0, close: 0, first: [], q: [0, 0, 0, 0], nq: 0 }); o.n++; o.min += x.min; if (x.start) { o.starts++; if (x.first != null) o.first.push(x.first); } if (x.close) o.close++; if (x.q) { o.nq++; for (let i = 0; i < 4; i++) o.q[i] += x.q[i] || 0; } }
    const list = Object.values(P).map((o) => ({ ...o, min: o.min / o.n, q: o.q.map((x) => (o.nq ? x / o.nq : 0)), first: o.first.length ? U.mean(o.first) : null })).sort((a, b) => b.min * b.n - a.min * a.n);
    const deep = U.mean(G.map((g) => Object.values(g.pl).filter((x) => x.min >= 10).length));
    // blowouts seen: what the starters did in the fourth
    const st4 = (g) => U.mean(Object.values(g.pl).filter((x) => x.start && x.q).map((x) => x.q[3]));
    const blow = G.filter((g) => Math.abs(g.q3) >= 18), close = G.filter((g) => Math.abs(g.q3) < 12);
    return { n: G.length, list, deep, blow: blow.length ? { n: blow.length, q4: U.mean(blow.map(st4)) } : null, close: close.length ? { n: close.length, q4: U.mean(close.map(st4)) } : null };
  }
  // league norms measured on 453 games of 2026-27: starters' average fourth-quarter minutes by the lead after three
  const LG = { close: 7.6, b10: 6.95, b18: 5.35, b25: 2.7 };
  return { minutes, fromSummary, profile, LG };
})();
