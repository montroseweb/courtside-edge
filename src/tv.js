/* ============================================================
   tv.js — national-TV games (ABC, ESPN, NBC, Prime Video, Peacock)
   of 2025-26 and 2026-27 from ESPN's schedule, plus rivalry and
   landmark-game detection. Newer games come from the live feed.
   ============================================================ */

const TV = (() => {
  const RAW = '17f31f52.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.fd.3.10c.5.2.8.1.6.4.1.1.4.2.8.4.d.1.1.1.1.1.1.6a.6.1d.2.1.8.b.9.a.4.5.4.b.9.a.3.3.7.13.b.2.1.7.16.6.18.3.3.3.f.b.10.11.3.11.4.9.7.5.4.19.1.1.2.12.6.12.5.1.5.2.5.3.13.11.9.2.2.3.3.3.3.5.2.b.d.2.3.5.5.3.2.5.3.5.a.2.3.3.4.1.8.2.5.1.9.1.4.1.6.3.3.1.6.4.1.4.6.3.3.4.2.1.4.4.3.4.5.b.8.1.2.5.3.7.3.7.1.3.3.5.2.5.6.1.5.5.5.1.4.2.2.2.3.3.8.6.4.1.4.5.4.2.5.2.5.1.1.5.1.5.2.7.4.1.3.3.6.6.1.7.1.1.1.5.2.6.6.2.2.8.1c.6.3.5.1.1.7.12.4.9.1.1.3.3.5.2.2.7.2.1.e.a.2.1.6.8.1.3.7.2.3.5.8.b.6497.3.536.1.1.1.553c.1.1.1.1.1a83.1.1.1.1.1.97c.1.1.1.1.1.1.1.ae.1.1.3.2.2.1.2.1.1.2.1.1.1.2.2.1.1.2.1.1.1.1.1.1.1.2.1.1.1.1.1.1.1.1.2.1.1.1.1.6c6.1.1.1.1.1.2.1.1.1.a4.1.1.1.4.1.1.1.1.1.1.742.1.1.1.1.1.1.8a.1.1.1.8ba0.1.1.1.1.1.1.1.1.1.1.1.1.1.b3.5.4.5.2.6.6.4.3.1.1.3.5.1.7.75.1.1.1.3.1a6.2.4.7.1f.b.1c.4.2.7.1e.1.4.6.38.3.14.15.1.1.c.a.1f.1.8.5.690f.1.17'; // ESPN event ids, hex differences
  const ids = new Set(); { let v = 0; for (const x of RAW.split('.')) { v += parseInt(x, 16); ids.add(String(v)); } }
  const NAT = /^(ABC|ESPN|NBC|Prime Video|Peacock)$/;
  const natOf = (g) => (g.nat || []).filter((n) => NAT.test(n));
  const isBig = (g) => { const b = natOf(g).length > 0 || ids.has(String(g.id)); if (b) ids.add(String(g.id)); return b; };
  const RIVAL = new Set('BOS-LAL GSW-LAL BOS-NYK BOS-PHI LAC-LAL NYK-PHI DAL-SAS DAL-HOU HOU-SAS CHI-DET CLE-GSW DEN-MIN DEN-LAL LAL-PHX DEN-OKC MIA-NYK BKN-NYK GSW-HOU GSW-SAC BOS-MIA IND-NYK OKC-SAS LAL-SAS CLE-DET'.split(' '));
  const rival = (g) => RIVAL.has([g.home.code, g.away.code].sort().join('-'));
  /** what kind of stage this is: [{k, t}] */
  function stage(g) {
    const out = [], n = natOf(g), md = g.dateKey.slice(4);
    if (n.length) out.push({ k: 'tv', t: `National TV (${n.join(', ')})` });
    if (md === '1225') out.push({ k: 'day', t: 'Christmas Day showcase' });
    if (md === '0101') out.push({ k: 'day', t: 'New Year’s Day game' });
    { const d = new Date(Date.UTC(+g.dateKey.slice(0, 4), +md.slice(0, 2) - 1, +md.slice(2))); if (md.slice(0, 2) === '01' && d.getUTCDay() === 1 && +md.slice(2) >= 15 && +md.slice(2) <= 21) out.push({ k: 'day', t: 'MLK Day showcase' }); }
    if (rival(g)) out.push({ k: 'rival', t: `${g.away.name}–${g.home.name} rivalry` });
    if (g.note) out.push({ k: 'note', t: g.note });
    return out;
  }
  /** a player's own numbers on national TV vs other games (real box scores) */
  function split(games, stat) {
    const a = (games || []).filter((r) => ids.has(r.eventId)), b = (games || []).filter((r) => !ids.has(r.eventId));
    if (a.length < 3 || b.length < 5) return null;
    const f = (x) => U.mean(x.map((r) => MODEL.statVal(r, stat)));
    return { n: a.length, tv: f(a), other: f(b), minTv: U.mean(a.map((r) => r.min)), minOther: U.mean(b.map((r) => r.min)) };
  }
  return { ids, isBig, natOf, rival, stage, split };
})();
