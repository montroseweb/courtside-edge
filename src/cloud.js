/* ============================================================
   cloud.js — reads the research feed the GitHub job publishes
   every minute: web headlines, league injury notes, each game's
   odds history and every contract's opening price
   ============================================================ */

const CLOUD = (() => {
  const S = { hist: null, open: null, intel: null, at: {}, busy: {} };
  async function load(name, key, ttl) {
    if (NET.isDemo() || S.busy[key] || Date.now() - (S.at[key] || 0) < ttl) return;
    S.busy[key] = true; S.at[key] = Date.now();
    try { const j = await KALSHI.cloudFile(name); if (j?.at) S[key] = j; } catch { S.at[key] = Date.now() - ttl + 30e3; } finally { S.busy[key] = false; }
  }
  function tick(live) { load('intel.json', 'intel', 5 * 60e3); load('hist.json', 'hist', live ? 75e3 : 3 * 60e3); load('open.json', 'open', 15 * 60e3); }
  const key = (s) => U.normName(s);
  let injMap = null, injAt = 0;
  /** latest league injury note for a player: {st, code, c (note), at} — code comes from the note when it names a game status */
  function injury(name) {
    if (!S.intel) return null;
    if (injAt !== S.intel.at) { injMap = new Map((S.intel.inj || []).map((x) => [key(x.n), x])); injAt = S.intel.at; }
    const x = injMap.get(key(name)); if (!x) return null;
    const t = String(x.c || '').toLowerCase();
    let code = null;
    if (/\b(?:is|remains|listed as|been) (?:listed as )?probable\b/.test(t)) code = 'PROBABLE';
    else if (/\b(?:is|remains|listed as|been) (?:listed as )?questionable\b|game-time decision/.test(t)) code = 'QUESTIONABLE';
    else if (/\b(?:is|remains|listed as|been) (?:listed as )?doubtful\b/.test(t)) code = 'DOUBTFUL';
    else if (/ruled out|won't play|will not play|is out for|will miss/.test(t)) code = 'OUT';
    else if (/\b(?:is available|will play|been cleared to play|is expected to play)\b/.test(t)) code = 'ACTIVE';
    return { ...x, code };
  }
  /** headlines mentioning any of the terms (newest first) */
  function news(terms, n = 5, maxH = 60) {
    const T = terms.filter(Boolean).map((t) => String(t).toLowerCase()); if (!T.length || !S.intel) return [];
    const cut = Date.now() - maxH * 3600e3;
    return S.intel.items.filter((x) => (!x.at || x.at > cut) && T.some((t) => (x.t + ' ' + (x.d || '')).toLowerCase().includes(t))).slice(0, n);
  }
  /** [{t(ms), p(home win price)}] from Kalshi's own history */
  function odds(g) {
    if (!S.hist) return [];
    for (const m of KALSHI.marketsFor(g.kkey)) if (m.kind === 'ml' && !m.seg && !m.prot && S.hist.m[m.ticker]) { const sgn = m.side === 'home'; return S.hist.m[m.ticker].map(([t, v]) => ({ t: t * 60e3, p: sgn ? v / 1000 : 1 - v / 1000 })); }
    return [];
  }
  const opened = (ticker) => { const x = S.open?.m?.[ticker]; return x ? { t: x[0] * 60e3, p: x[1] / 1000 } : null; };
  return { tick, injury, news, odds, opened, S };
})();
