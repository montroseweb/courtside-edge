/* ============================================================
   vision.js — the Visionary. For every game it reads the whole
   situation (stage, pace, rotations, injuries, blowout script,
   matchups, streaks, market movement), turns it into legs on
   Kalshi's own rungs, shows exactly where each edge comes from,
   and builds 3–5 leg same-game parlays. Only measured effects move
   a probability; everything else is labelled as context.
   ============================================================ */

const VISION = (() => {
  // the rungs Kalshi lists: points by 5s, rebounds and assists by 2s, threes / steals / blocks by 1s
  const MIN = PICKS.MIN; // 1¢ after fees
  const RUNGS = { pts: [10, 15, 20, 25, 30, 35, 40], reb: [2, 4, 6, 8, 10, 12, 14], ast: [2, 4, 6, 8, 10, 12], fg3m: [1, 2, 3, 4, 5, 6], stl: [1, 2, 3], blk: [1, 2, 3], dd: [2] };
  // walk-forward test on 453 real 2026-27 games (projections from earlier games only). [legs]: [said %, hit %, hit % in the December games the settings were not tuned on]
  // [chance given %, hit %, hit % on December games kept out of tuning, tickets]; sgp = one game, mix = legs from different games
  // PRICE: the same projections against Kalshi's real pre-game asks, fees paid (see docs/MASTER_PROMPT.md)
  const RECORD = { games: 453, price: { props: 56232, games: 365 }, risk: {
    sgp: { safe: { 3: [78, 80, 81, 437], 4: [69, 71, 70, 435], 5: [61, 64, 64, 423] }, balanced: { 3: [47, 50, 53, 434], 4: [35, 38, 43, 418], 5: [26, 30, 32, 390] }, bold: { 3: [29, 34, 33, 435], 4: [18, 21, 23, 425], 5: [11, 13, 12, 403] }, long: { 3: [14, 15, 13, 411], 4: [7, 7, 4, 370], 5: [3, 4, 2, 303] } },
    mix: { safe: { 3: [80, 83, 81, 212], 4: [73, 77, 79, 192], 5: [67, 72, 71, 167] }, balanced: { 3: [49, 55, 57, 210], 4: [37, 43, 43, 192], 5: [29, 29, 31, 167] }, bold: { 3: [30, 35, 34, 209], 4: [20, 24, 23, 191], 5: [13, 16, 17, 165] }, long: { 3: [15, 17, 15, 207], 4: [7, 9, 11, 183], 5: [4, 6, 4, 163] } },
  } };
  const P1 = (x) => Math.round(x * 100) + '%', C1 = (x) => Math.round(x * 100) + '¢', f1 = (x) => (+x).toFixed(1);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const last = (n) => { const a = String(n || '').split(' '); return a.length > 1 && /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(a[a.length - 1]) ? a.slice(1, -1).join(' ') : a.slice(1).join(' ') || n; };
  const other = (s) => (s === 'home' ? 'away' : 'home');

  // ---------- blowout model ----------
  /** chance each team leads by 18+ after three quarters (starters' fourth is cut), from the consensus spread */
  function blowout(g) {
    const sp = g.pre?.spread ?? 2, mu = sp * 0.75, sd = 11.9 * Math.sqrt(0.75);
    const ph = 1 - U.normCdf((18 - mu) / sd), pa = U.normCdf((-18 - mu) / sd);
    return { p: ph + pa, home: ph, away: pa, fav: sp >= 0 ? 'home' : 'away', sp: Math.abs(sp) };
  }

  // ---------- situational factors ----------
  /** [{k, icon, lvl 1-3, title, game, picks, who:[{n, d}], src}] — only what applies to this game */
  function factors(g) {
    const rec = INTEL.get(g.id), out = [];
    const add = (k, lvl, title, game, picks, x = {}) => out.push({ k, lvl, title, game, picks, ...x });
    if (!rec) return out;
    const pm = rec.poss || INTEL.possModel(g), pls = [...rec.players.values()].filter((p) => p.proj && p.st?.ok !== false);
    const pre = g.pre || {}, bl = blowout(g), ab = (s) => g[s].abbr;
    // stage
    const st = TV.stage(g);
    if (st.length) {
      const spl = pls.filter((p) => p.proj.minProj >= 24).map((p) => ({ p, s: TV.split(p.proj.games, 'pts') })).filter((x) => x.s && x.s.n >= 5).map((x) => ({ n: x.p.name, d: x.s.tv - x.s.other, nT: x.s.n, tv: x.s.tv })).sort((a, b) => b.d - a.d);
      const up = spl.filter((x) => x.d >= 2).slice(0, 3), dn = spl.filter((x) => x.d <= -2.5).slice(-2);
      add('stage', st.some((x) => x.k !== 'rival') ? 2 : 1, st.map((x) => x.t).join(' · '), 'Stars play full loads and both teams prepare for it. Measured on two seasons: scoring is about 5% LOWER on national TV because the opponents are better.',
        up.length || dn.length ? 'Each player’s own TV history gets a small, capped weight (10%) because it repeats weakly.' : 'No player here has a big enough TV history to matter.',
        { who: [...up, ...dn].map((x) => ({ n: x.n, d: `${U.signed(x.d, 1)} pts on TV (${f1(x.tv)} in ${x.nT} games)`, up: x.d > 0 })) });
    }
    // pace
    const dp = pm.poss - pm.lgPace;
    if (Math.abs(dp) >= 1.2) add('pace', Math.abs(dp) >= 3 ? 3 : 2, dp > 0 ? 'Fast game' : 'Slow, half-court game', `${f1(pm.poss)} possessions expected, league average ${f1(pm.lgPace)}. ${ab('away')} plays at ${f1(pm.paceA)}, ${ab('home')} at ${f1(pm.paceH)}.`,
      dp > 0 ? 'More shots for everyone: helps points, threes, assists and game totals Over.' : 'Fewer shots for everyone: be picky with points and assists; leans toward Under on totals.', { dir: dp > 0 ? 1 : -1 });
    // totals
    if (pre.total && STATE.standings?.lgPts) {
      const lg = STATE.standings.lgPts * 2, d = pre.total - lg, own = pm.poss * ((pm.h.ortg + pm.a.drtg) / 2 + (pm.a.ortg + pm.h.drtg) / 2) / 100;
      const gap = own - pre.total;
      if (Math.abs(d) >= 5 || Math.abs(gap) >= 5) add('total', Math.abs(gap) >= 7 ? 3 : 2, Math.abs(gap) >= 5 ? `Season numbers lean ${gap > 0 ? 'OVER' : 'UNDER'} the total` : d > 0 ? 'High-scoring matchup' : 'Low-scoring matchup',
        `Market total ${f1(pre.total)}. Pace × both offenses and defenses says ${f1(own)}.`, Math.abs(gap) >= 5 ? `The market usually knows why (injuries, rest). Total picks still need a real price edge before they are locked.` : d > 0 ? 'Points and assist rungs clear more often here.' : 'Prefer rebounds and role-player floors over big point lines.', { dir: gap > 0 ? 1 : -1 });
    }
    // blowout / close
    const profile = (s) => SCOUT.get(g[s].id)?.rota;
    if (bl.p >= 0.17) {
      const fv = profile(bl.fav), dg = profile(other(bl.fav));
      const seen = [fv?.blow && `${ab(bl.fav)} starters played ${f1(fv.blow.q4)} fourth-quarter min in ${fv.blow.n} recent blowout${fv.blow.n > 1 ? 's' : ''}`, dg?.blow && `${ab(other(bl.fav))} starters ${f1(dg.blow.q4)} min in ${dg.blow.n}`].filter(Boolean).join('; ');
      add('blow', bl.p >= 0.3 ? 3 : 2, `Blowout risk ${P1(bl.p)}`, `${ab(bl.fav)} favored by ${f1(bl.sp)}: ${P1(bl.p)} chance of an 18+ point gap after three quarters. League norm: starters drop from ${ROTA.LG.close} to ${ROTA.LG.b18} fourth-quarter minutes at 18+, and to ${ROTA.LG.b25} at 25+.${seen ? ' ' + seen + '.' : ''}`,
        'Take lines a starter can clear in three quarters. Avoid the top rungs. Bench players gain garbage time but not a safe line.', { dir: -1 });
    } else if (bl.sp <= 4) add('close', 2, 'Built to stay close', `Spread ${f1(bl.sp)}: only ${P1(bl.p)} blowout risk, so the closing five should play their full fourth quarter.`, 'Star minutes are safer than usual, which protects 3–5 leg tickets.', { dir: 1 });
    // injuries: who is out, who gains
    for (const s of ['home', 'away']) {
      const inj = INTEL.injuriesFor(rec, g, s), outs = inj.filter((x) => /OUT|DOUBTFUL/.test(x.code)), q = inj.filter((x) => /QUESTIONABLE|RESTRICTION/.test(x.code));
      const gain = pls.filter((p) => p.side === s && p.proj.usage?.opp && p.proj.usage.opp.min + p.proj.usage.opp.vu * 0.02 > 0.5).sort((a, b) => b.proj.usage.opp.min - a.proj.usage.opp.min).slice(0, 4);
      const key = outs.map((o) => { const L = rec.outLogs?.get(o.espnId)?.logs?.filter((r) => r.min > 0).slice(0, 25) || []; return { o, min: L.length ? U.mean(L.map((r) => r.min)) : 0, pts: L.length ? U.mean(L.map((r) => r.pts)) : 0 }; }).filter((x) => x.min >= 14).sort((a, b) => b.min - a.min);
      if (key.length) add('inj', gain.length ? 3 : 1, `${ab(s)} without ${key.slice(0, 3).map((x) => last(x.o.name)).join(', ')}`, key.slice(0, 4).map((x) => `${x.o.name} ${x.o.code.toLowerCase()} (${f1(x.min)} min, ${f1(x.pts)} pts a game)`).join('; ') + '.',
        gain.length ? 'Fresh opportunity that recent form does not show yet:' : 'He has been out long enough that recent form already includes it, so nothing extra is added.', { side: s, dir: 1, who: gain.map((p) => ({ n: p.name, up: true, d: `+${f1(p.proj.usage.opp.min)} min, +${(p.proj.usage.opp.pts * 100).toFixed(0)}% shots, +${(p.proj.usage.opp.ast * 100).toFixed(0)}% assists` })) });
      const bigOut = key.find((x) => INTEL.posGroup(x.o.pos) === 'C');
      if (bigOut) add('size', 2, `${ab(s)} missing size inside`, `${bigOut.o.name} is ${bigOut.o.code.toLowerCase()}.`, `${ab(other(s))} rim attempts and offensive boards are contested by a backup. Context only: the measured effect on opposing players is small.`, { side: other(s) });
      if (q.length) add('watch', 2, `Waiting on ${q.slice(0, 3).map((x) => last(x.name)).join(', ')} (${ab(s)})`, q.slice(0, 4).map((x) => `${x.name}: ${x.note || x.code.toLowerCase()}`).join(' '), 'Their own props carry the risk of not playing, and teammates’ numbers jump if they sit. Re-check after the final report.', { side: s });
    }
    // rest & travel
    for (const s of ['home', 'away']) {
      const f = rec.fat?.[s]; if (!f?.known) continue;
      const b2b = f.since === 1, bits = [];
      if (b2b) bits.push('second night of a back-to-back'); if (f.in4 >= 3) bits.push(`${f.in4 === 3 ? '3rd' : f.in4 + 'th'} game in 4 nights`); if (f.road7 >= 4) bits.push(`${f.road7} road games in a week`); if (f.tz >= 2) bits.push(`crossed ${f.tz} time zones`);
      if ((TEAMS.byCode[g.home.code]?.elev || 0) >= 4000 && s === 'away') bits.push('playing at altitude');
      if (bits.length) add('rest', b2b || f.in4 >= 3 ? 2 : 1, `${ab(s)}: ${bits.join(', ')}`, `Worth about ${f1(Math.abs(f.marginPts))} points on the final margin.`, b2b ? 'Measured this season: players who suit up on back-to-backs keep their usual minutes. The real risk is a late scratch, so check the final report.' : 'Small effect on shooting; watch the legs of high-minute players late.', { side: s, dir: -1 });
      else if (f.since >= 4) add('rest', 1, `${ab(s)} rested (${f.since - 1} days off)`, 'Fresh legs and extra practice time.', 'A small plus for the team side.', { side: s, dir: 1 });
    }
    // rotation profile
    for (const s of ['home', 'away']) {
      const r = profile(s); if (!r || r.n < 2) continue;
      const five = r.list.filter((x) => x.close >= Math.max(2, r.n * 0.6)).slice(0, 5), out5 = new Set(INTEL.injuriesFor(rec, g, s).filter((x) => /OUT/.test(x.code)).map((x) => x.espnId));
      const tight = r.deep <= 8.4, deep = r.deep >= 9.8;
      const horse = r.list.filter((x) => !out5.has(x.id) && x.min >= 35.5).slice(0, 3);
      if (tight || deep || horse.length) add('rota', horse.length ? 2 : 1, `${ab(s)} rotation: ${f1(r.deep)} men play 10+ minutes`, `${tight ? 'Tight bench, so the starters’ minutes are dependable.' : deep ? 'Deep bench, so minutes are shared and single lines are shakier.' : 'Standard rotation.'}${five.length ? ` Closes with ${five.map((x) => last(x.name)).join(', ')}.` : ''} (last ${r.n} games)`,
        horse.length ? 'Heavy minutes you can lean on:' : tight ? 'Favor starters here.' : 'Demand a higher hit rate from this team’s role players.', { side: s, who: horse.map((x) => ({ n: x.name, up: true, d: `${f1(x.min)} min · by quarter ${x.q.map((v) => v.toFixed(0)).join('/')}` })) });
    }
    // matchup edges by position / shot profile
    const mm = [];
    for (const p of pls) {
      if (p.proj.minProj < 22) continue; const sf = p.ctx?.scoutF; if (!sf?.have) continue;
      for (const k of ['pts', 'reb', 'ast', 'fg3m']) { const v = sf[k] - 1; if (Math.abs(v) >= 0.045) mm.push({ p, k, v }); }
    }
    mm.sort((a, b) => Math.abs(b.v) * b.p.proj.minProj - Math.abs(a.v) * a.p.proj.minProj);
    const pos = mm.filter((x) => x.v > 0).slice(0, 4), neg = mm.filter((x) => x.v < 0).slice(0, 3);
    const mw = (x) => ({ n: x.p.name, up: x.v > 0, d: `${U.signed(x.v * 100, 0)}% ${MODEL.LABEL[x.k]} vs ${ab(other(x.p.side))}${x.p.ctx.scoutF.dvp ? ` (${{ G: 'guards', F: 'forwards', C: 'centers' }[x.p.ctx.scoutF.dvp.G]})` : ''}` });
    if (pos.length) add('match', 1, 'Matchups that help', 'From what each defense gave up in its last four games: by position, shot zone, shot type and transition.', 'Good to know, not counted: replayed on 453 games, these splits added nothing the total does not already say.', { who: pos.map(mw), dir: 1 });
    if (neg.length) add('tough', 1, 'Matchups that hurt', 'These players face a defense that takes away what they do.', 'Good to know, not counted in the numbers:', { who: neg.map(mw), dir: -1 });
    // streaks that the projection supports
    const sk = [];
    for (const p of pls) { if (p.proj.minProj < 20) continue; for (const k of ['pts', 'reb', 'ast', 'fg3m']) for (const n of [...RUNGS[k]].reverse()) { const h = MODEL.hitHistory(p.proj.games, k, n, p.ctx.season); if (h && h.streak >= 6) { const mu = p.proj.proj[k].mu; if (mu >= n) sk.push({ p, k, n, s: h.streak, mu }); break; } } }
    sk.sort((a, b) => b.s * b.n - a.s * a.n);
    const seenP = new Set(), sk2 = sk.filter((x) => !seenP.has(x.p.espnId) && seenP.add(x.p.espnId)).slice(0, 4);
    if (sk2.length) add('streak', 2, 'Streaks with real support', 'Counted only when tonight’s projection is above the line. Measured this season: a streak by itself adds nothing beyond form and role.', 'Lines cleared in every recent game:', { who: sk2.map((x) => ({ n: x.p.name, up: true, d: `${x.n}+ ${MODEL.SHORT[x.k]} in ${x.s} straight, projects ${f1(x.mu)}` })), dir: 1 });
    // form
    for (const s of ['home', 'away']) { const L = (rec.summary?.lastFive?.[g[s].id] || []).slice(0, 5), w = L.filter((x) => x.result === 'W').length; if (L.length >= 5 && (w >= 5 || w === 0)) add('form', 1, `${ab(s)} ${w ? 'won' : 'lost'} five straight`, 'Team form is already in the spread.', 'Context only.', { side: s, dir: w ? 1 : -1 }); }
    // market movement since open
    const ml = KALSHI.marketsFor(g.kkey).find((m) => m.kind === 'ml' && !m.seg && m.side === 'home' && !m.prot), op = ml && CLOUD.opened(ml.ticker), now = MODEL.mid(ml);
    if (op && now != null && Math.abs(now - op.p) >= 0.04) { const s = now > op.p ? 'home' : 'away'; add('move', Math.abs(now - op.p) >= 0.08 ? 3 : 2, `Money moving to ${ab(s)}`, `${ab('home')} went from ${C1(op.p)} to ${C1(now)} since ${new Date(op.t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.`, 'Movement often means news. Check the injury card before betting against it.', { side: s }); }
    return out.sort((a, b) => b.lvl - a.lvl);
  }

  /** one-paragraph script of how the game should feel */
  function script(g) {
    const rec = INTEL.get(g.id); if (!rec?.poss || !g.pre) return '';
    const pm = rec.poss, sp = g.pre.spread, fav = sp >= 0 ? g.home : g.away, bl = blowout(g), dp = pm.poss - pm.lgPace;
    const top = (s) => [...rec.players.values()].filter((p) => p.side === s && p.proj && p.st?.ok !== false).sort((a, b) => b.proj.proj.pts.mu - a.proj.proj.pts.mu)[0];
    const h = top('home'), a = top('away');
    const pt = (g.pre.total + Math.abs(sp)) / 2;
    return `${Math.abs(sp) < 1.5 ? 'A coin flip' : `${fav.name} by ${f1(Math.abs(sp))}`}, about ${Math.round(pt)}–${Math.round(g.pre.total - pt)}, at a ${dp > 2 ? 'fast' : dp < -2 ? 'slow' : 'normal'} pace. ${bl.p >= 0.25 ? 'A runaway is a live possibility, so starters could sit late.' : bl.p <= 0.17 ? 'It should stay close enough for starters to play all four quarters.' : 'Some chance it gets away in the fourth.'}${h && a ? ` ${a.name} projects ${f1(a.proj.proj.pts.mu)} and ${h.name} ${f1(h.proj.proj.pts.mu)} points.` : ''}`;
  }

  // ---------- legs ----------
  const mkt = (p, stat, k) => ({ kind: 'prop', stat, player: p.name, espnId: p.espnId, seg: null, side: null, th: stat === 'dd' ? { op: '>=', line: 1.5, k: 2 } : { op: '>=', line: k - 0.5, k } });
  const rawP = (pp, stat, k, season) => { const r = MODEL.propPregameProb(pp, stat, { op: '>=', k }); return r ? (stat === 'dd' ? r.p : INTEL.calP(stat, r.p, season)) : null; };
  /** where the probability comes from: re-run the projection with one ingredient removed at a time (percentage points) */
  function anatomy(p, stat, k) {
    const ctx = p.ctx, S = ctx.season, base = rawP(p.proj, stat, k, S); if (base == null) return [];
    const alt = (c) => { const q = MODEL.projectPlayer(p.logs, { ...ctx, ...c }); return q ? base - rawP(q, stat, k, S) : 0; };
    const o = [], sf = ctx.scoutF, opp = ctx.opp, push = (kk, t, v) => { if (Math.abs(v) >= 0.008) o.push({ k: kk, t, v }); };
    const op = p.proj.usage?.opp;
    if (op) push('inj', `${op.det.slice(0, 2).map((d) => last(d.name)).join(' and ')} out: +${f1(op.min)} min${op.pts > 0.01 ? `, +${(op.pts * 100).toFixed(0)}% shots` : ''}`, alt({ outMates: [] }));
    push('pace', `${ctx.paceF > 1 ? 'Faster' : 'Slower'} game than usual (${f1(ctx.poss)} possessions) and ${ctx.marketF > 1 ? 'more' : 'fewer'} points expected`, alt({ paceF: 1, marketF: ctx.marketF != null ? Math.min(1, ctx.defF || 1) : null }));
    push('def', `${opp} defense ranks ${ctx.oppDefRank ? '#' + ctx.oppDefRank : 'n/a'}`, alt({ defF: 1, marketF: ctx.marketF != null ? Math.min(ctx.marketF, 1) : null }) * 0.5);
    if (sf?.have) push('match', `How ${opp} defends his position and shot spots`, alt({ scoutF: null }));
    if (p.matchup?.f && Math.abs(p.matchup.f - 1) > 0.004) push('man', `Likely defender ${last(p.matchup.name)}`, alt({ defenderF: 1 }));
    if (ctx.lineup) push('line', `Confirmed ${ctx.lineup === 'start' ? 'starter' : 'bench role'}`, alt({ lineup: null }));
    if (ctx.big) push('tv', 'His own national-TV history', alt({ big: null }));
    push('blow', `Blowout risk trims minutes (spread ${f1(Math.abs(ctx.spreadTeam || 0))})`, alt({ spreadTeam: 0 }));
    return o.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  }
  /** last line of defence: every fact behind a leg is re-derived from the raw box-score log and the live report. Any mismatch drops the leg. */
  function facts(l) {
    const p = l.pl, rec = INTEL.get(l.g.id), bad = [];
    if (!rec || rec.players.get(p.espnId) !== p) bad.push('not on tonight’s roster');
    if (p.side !== 'home' && p.side !== 'away') bad.push('no team');
    if (p.st?.ok === false || !p.st?.code) bad.push('status not confirmed');
    if (l.g.state === 'post') bad.push('game over');
    const G = p.proj.games || [], v = G.slice(0, 10).map((r) => (l.stat === 'dd' ? [r.pts, r.reb, r.ast, r.stl, r.blk].filter((x) => x >= 10).length : r[l.stat]));
    if (G.length < 10 || v.some((x) => typeof x !== 'number' || !isFinite(x))) bad.push('not enough real games');
    if (v.filter((x) => x >= l.k).length !== l.h.l10.h) bad.push('form does not match the log');
    if (new Set(G.slice(0, 10).map((r) => r.eventId)).size !== Math.min(10, G.length)) bad.push('duplicate games');
    if (G[0] && l.g.date - G[0].date > 45 * 864e5) bad.push('has not played in weeks');
    if (l.price != null) { const m = KALSHI.market(l.p.ticker); if (!m || m.kind !== 'prop' || m.th?.k !== l.k || m.stat !== l.stat) bad.push('price is for another line'); else if (!(m.yesBid > 0.005) || m.yesAsk - m.yesBid > 0.1 + 1e-9) bad.push('no real two-sided price'); else if (m.espnId ? m.espnId !== p.espnId : U.nameScore(m.player || '', p.name) < 0.8) bad.push('price is for another player'); }
    if (!(l.fair > 0 && l.fair < 1)) bad.push('no valid chance');
    return bad;
  }
  /** one player's line as a leg, with every check that decides whether it can be used */
  function mkLeg(g, p, stat, k, r, q0) {
    const live = !(g.ls || MODEL.liveState(g)).pre, games = p.proj.games, season = p.ctx.season;
    const starter = p.ctx.lineup ? p.ctx.lineup === 'start' : r ? r.starts / r.n >= 0.6 : p.proj.minProj >= 27;
    const m10 = games.slice(0, 10).map((x) => x.min), mAvg = U.mean(m10), mSd = Math.sqrt(U.mean(m10.map((x) => (x - mAvg) ** 2)));
    const pk = PICKS.priceSide({ m: mkt(p, stat, k), yes: true, pside: p.side }, g); if (!pk || pk.fair == null || pk.status === 'hit' || pk.status === 'lost' || pk.rh === 'off') return null; // a line you can't buy on Robinhood is not a pick
    const h = MODEL.hitHistory(games, stat, k, season), n = h.season.n;
    const l10 = h.l10.h / Math.max(1, h.l10.n), sea = n >= 5 ? h.season.h / n : l10;
    // checks: each one was measured on real games before it was allowed to count
    const ck = [
      { ok: starter, t: starter ? (p.ctx.lineup ? 'Confirmed starter' : 'Starts every night') : 'Comes off the bench', bad: 'bench role' },
      { ok: l10 >= 0.7, t: `Hit in ${h.l10.h} of last ${h.l10.n}` },
      { ok: sea >= 0.65, t: n >= 5 ? `Season ${Math.round(sea * 100)}% (${h.season.h}/${n})` : 'Few games this season' },
      { ok: mSd <= 7 && p.proj.minProj >= 22, t: `${f1(p.proj.minProj)} projected min (±${f1(mSd)})` },
      { ok: p.st?.code === 'ACTIVE', t: p.st?.code === 'ACTIVE' ? 'Clear on the injury report' : cap(String(p.st?.code || 'unverified').toLowerCase()) },
    ];
    const solid = ck.every((c) => c.ok), priced = pk.price != null, ev = priced ? pk.fair - pk.price - U.fee(pk.price) : null;
    const minus = priced && ev < 0, min = live ? MIN : PICKS.need(p, stat, g);
    const op = priced ? CLOUD.opened(pk.ticker) : null;
    return { p: pk, g, pl: p, stat, k, fair: pk.fair, price: pk.price, ev, h, l10, sea, ck, solid, starter, live, mSd, open: op, min,
      state: !solid ? 'watch' : !priced ? 'wait' : minus || (!live && ev < min) ? 'priced' : 'lock', raw: pk.data?.fp?.pModel ?? q0, buy: Math.max(0.01, pk.price == null ? pk.buyMax : U.breakEven(Math.max(0, pk.fair - (live ? 0 : min))) - (live ? 0.005 : 0)) };
  }
  /** all usable legs of a game, one probability each, with the evidence that decides whether it is locked */
  function legs(g) {
    const rec = INTEL.get(g.id), out = []; if (!rec) return out;
    const rot = { home: SCOUT.get(g.home.id)?.rota, away: SCOUT.get(g.away.id)?.rota };
    for (const p of rec.players.values()) {
      if (!p.proj || p.st?.ok === false || p.proj.minProj < 18) continue;
      const r = rot[p.side]?.list.find((x) => x.id === p.espnId), season = p.ctx.season;
      for (const stat in RUNGS) for (const k of RUNGS[stat]) {
        const q0 = rawP(p.proj, stat, k, season); if (q0 == null || q0 < 0.38 || q0 > 0.985) continue;
        const l = mkLeg(g, p, stat, k, r, q0); if (l) out.push(l);
      }
    }
    // an easier line is never less likely than a harder one that has a live price (its own max price stays the cautious one)
    for (let i = out.length - 2; i >= 0; i--) { const a = out[i], b = out[i + 1]; if (a.pl === b.pl && a.stat === b.stat && a.k < b.k && a.price == null && a.fair < b.fair) a.fair = b.fair; }
    // facts first: a leg whose evidence cannot be re-derived never reaches the screen
    const kept = out.filter((l) => { const b = facts(l); if (b.length) { dropped.set(l.g.id + l.p.id, b); return false; } return true; });
    return kept;
  }
  /** fast picks on screen right now: confirmed by the cloud watcher, still cheap at the newest price, player healthy and every fact re-checked */
  function fast(G = STATE.list) {
    const out = []; if (NET.isDemo()) return out;
    for (const w of KALSHI.fast()) {
      const m = KALSHI.market(w.t), g = m && G.find((x) => x.kkey === m.gameKey), rec = g && INTEL.get(g.id); if (!rec || !(g.ls || MODEL.liveState(g)).pre || g.date <= Date.now() || !m.th) continue;
      const p = [...rec.players.values()].find((x) => (m.espnId ? x.espnId === m.espnId : U.nameScore(x.name, m.player || '') >= 0.8)); if (!p?.proj || p.st?.code !== 'ACTIVE') continue;
      const f = g.eval?.fams?.get(PICKS.ladderKey(m))?.rows.find((r) => r.m.ticker === w.t)?.blend?.fast; if (!f) continue;
      const l = mkLeg(g, p, m.stat, m.th.k, SCOUT.get(g[p.side].id)?.rota?.list.find((x) => x.id === p.espnId), f.f); if (!l || l.price == null || l.ev < MIN || facts(l).length) continue;
      out.push({ ...l, fast: { ...f, since: w.s }, buy: f.max, min: MIN });
    }
    return out.sort((a, b) => b.ev - a.ev);
  }
  const dropped = new Map();
  // a leg's quality: probability first, price edge second, solid evidence third
  const score = (l) => l.fair + (l.ev != null ? U.clamp(l.ev, -0.1, 0.1) * 1.2 : 0) + (l.solid ? 0.04 : 0);

  // ---------- 3–5 leg same-game parlays ----------
  function lineLegs(g) { // game lines may join when they carry a real price edge and are likely
    return (g.eval?.all || []).filter((p) => p.kind !== 'prop' && !p.seg && !p.m?.prot && p.survivor && p.netEdge >= 0.03 && p.fair >= 0.58 && ['ml', 'spread', 'total', 'teamtotal'].includes(p.kind))
      .sort((a, b) => b.growth - a.growth).slice(0, 2).map((p) => ({ p, g, line: true, fair: p.fair, price: p.price, ev: p.ev, solid: true, state: 'lock', stat: p.kind, ck: [], buy: Math.max(0.01, U.breakEven(p.fair) - 0.01) }));
  }
  function combo(L) {
    const D = L.map((l) => PARLAY.legOf(l.p, l.g)), M = PARLAY.metrics(D, L.map((l) => l.fair), L.map((l) => l.price));
    if (M.rel.some((r) => r.flag === 'impossible' || r.flag === 'nested' || r.flag === 'same-player' || r.flag === 'redundant' || r.r < -0.05)) return null;
    return { legs: L, D, ...M, n: L.length, ev: M.cost != null ? M.p - M.cost : null };
  }
  // Risk levels. Each has its own band of leg chances and its own proof, so the four never collapse into one ticket.
  // need: hit rate required over the last 10 and over the season. Every level still needs a steady, healthy starter.
  const STYLES = {
    safe: { name: 'Safe', tag: 'Hits most', lo: 0.7, hi: 0.94, l10: 0.7, sea: 0.65, ev: 0.15 },
    balanced: { name: 'Balanced', tag: 'Hits and pays', lo: 0.62, hi: 0.8, l10: 0.7, sea: 0.65, ev: 0.35 },
    bold: { name: 'Bold', tag: 'Bigger payout', lo: 0.52, hi: 0.68, l10: 0.6, sea: 0.5, ev: 0.5 },
    long: { name: 'Long shot', tag: 'Small stake only', lo: 0.38, hi: 0.54, l10: 0.5, sea: 0.45, ev: 0.6 },
  };
  const fits = (l, st) => l.fair >= st.lo && l.fair <= st.hi && (l.line || (l.ck[0].ok && l.ck[3].ok && l.ck[4].ok && l.l10 >= st.l10 - 1e-9 && l.sea >= st.sea - 1e-9)) && (l.ev == null || l.ev >= -0.03);
  const who = (l) => (l.line ? 'line:' + l.g.id : l.pl.espnId);
  /** how two legs talk: joint chance against independence, from the measured correlations (cached per search) */
  function talker() {
    const D = new Map(), C2 = new Map(), d = (l) => D.get(l) || D.set(l, PARLAY.legOf(l.p, l.g)).get(l);
    return (a, b) => {
      if (a.g.id !== b.g.id) return 0;
      const k = a.p.id < b.p.id ? a.p.id + '~' + b.p.id : b.p.id + '~' + a.p.id; if (C2.has(k)) return C2.get(k);
      const r = PARLAY.relation(d(a), d(b)), bad = /impossible|nested|same-player|redundant|dup/.test(r.flag) || r.r < -0.05;
      const v = bad ? null : Math.log(PARLAY.joint2(a.fair, b.fair, r.r) / (a.fair * b.fair)); C2.set(k, v); return v;
    };
  }
  /** best n-leg ticket from a pool: beam search on joint chance (correlation included) plus price, then exact pricing of the finalists */
  function search(pool, n, st, talk, perGame) {
    const val = (l) => Math.log(l.fair) + (l.ev != null ? U.clamp(l.ev / Math.max(0.05, l.price), -0.25, 0.25) * st.ev : 0) + (l.solid ? 0.01 : 0);
    const by = new Map(); for (const l of [...pool].sort((a, b) => val(b) - val(a))) { const c = by.get(who(l)) || by.set(who(l), []).get(who(l)); if (c.length < 2 && !c.some((x) => x.stat === l.stat)) c.push(l); }
    const P0 = [...by.values()].flat().sort((a, b) => val(b) - val(a)).slice(0, 26), V = P0.map(val);
    let beam = P0.map((l, i) => ({ I: [i], s: V[i] }));
    for (let k = 2; k <= n; k++) {
      const next = new Map();
      for (const b of beam) for (let i = 0; i < P0.length; i++) {
        const l = P0[i]; if (b.I.includes(i)) continue; let t = 0, ok = true, same = 0;
        for (const j of b.I) { const o = P0[j]; if (who(o) === who(l)) { ok = false; break; } if (o.g.id === l.g.id) same++; const v = talk(o, l); if (v == null) { ok = false; break; } t += v; }
        if (!ok || same >= perGame) continue; const I = [...b.I, i].sort((x, y) => x - y), id = I.join(); if (!next.has(id)) next.set(id, { I, s: b.s + V[i] + t });
      }
      beam = [...next.values()].sort((a, b) => b.s - a.s).slice(0, 40);
    }
    const obj = (c) => Math.log(Math.max(1e-6, c.p)) + (c.ev != null ? U.clamp(c.ev / Math.max(0.02, c.cost), -0.5, 0.5) * st.ev : 0);
    return beam.filter((b) => b.I.length === n).slice(0, 6).map((b) => combo(b.I.map((i) => P0[i]))).filter(Boolean).sort((a, b) => obj(b) - obj(a))[0] || null;
  }
  /** one ticket per risk level and size. Players already used are left out while enough others remain, so tickets differ for real. */
  function tickets(LL, scope) {
    const out = [], talk = talker(), used = new Set(), mix = scope === 'mix', perGame = mix ? 2 : 5;
    const fresh = (pool, u, n) => { const f = pool.filter((l) => !u.has(who(l))); return new Set(f.map(who)).size >= n + (mix ? 2 : 0) ? f : pool; };
    const seen = new Set();
    for (const key in STYLES) {
      const st = STYLES[key], pool = LL.filter((l) => fits(l, st)), sizes = [], mine = new Set();
      for (const n of [3, 4, 5]) {
        const u = mix ? new Set([...used, ...mine]) : used;
        let c = search(fresh(pool, u, n), n, st, talk, perGame) || search(pool, n, st, talk, perGame); if (!c) continue;
        const sig = c.legs.map((l) => l.p.id).sort().join('|'); if (seen.has(sig)) continue; seen.add(sig);
        c.rc = RECORD.risk[mix ? 'mix' : 'sgp'][key][n]; sizes.push(c); c.legs.forEach((l) => mine.add(who(l)));
      }
      if (!sizes.length) continue; mine.forEach((x) => used.add(x));
      const rank = (c) => (c.ev != null ? c.ev / Math.max(0.05, c.cost) * Math.sqrt(c.p) : 0) + c.p * (c.n === 3 ? 1 : c.n === 4 ? 1.12 : 1.18);
      out.push({ style: key, name: st.name, tag: st.tag, best: [...sizes].sort((a, b) => rank(b) - rank(a))[0], sizes });
    }
    return out;
  }
  const nameOf = (l) => (l.pl ? `${last(l.pl.name)} ${l.stat === 'dd' ? 'double-double' : `${l.k}+ ${MODEL.SHORT[l.stat]}`}` : l.p.label);
  /** what one leg hitting does to another, in plain numbers */
  function talkOf(t) {
    return t.rel.filter((r) => t.legs[r.i].g.id === t.legs[r.j].g.id && Math.abs(r.r) >= 0.02).map((r) => { const a = t.legs[r.i], b = t.legs[r.j], to = PARLAY.joint2(a.fair, b.fair, r.r) / a.fair; return { a: nameOf(a), b: nameOf(b), from: b.fair, to, up: to > b.fair, why: r.why }; }).filter((x) => Math.abs(x.to - x.from) >= 0.004).sort((x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from)).slice(0, 4);
  }
  /** plain-language reasons a ticket hangs together */
  function whyTicket(t) {
    const w = [], G = [...new Set(t.legs.map((l) => l.g))], list = (a) => a.join(', ').replace(/, ([^,]*)$/, ' and $1'), lift = t.p - t.ind;
    if (G.length === t.legs.length) w.push('Every leg is in a different game, so no single blowout or cold night can take two of them.');
    else if (Math.abs(lift) >= 0.004) w.push(`Together the legs are worth ${P1(t.p)}, ${lift > 0 ? 'up from' : 'down from'} ${P1(t.ind)} if they had nothing to do with each other.`);
    else w.push('The legs are close to independent, so one miss does not signal the rest.');
    const gain = t.legs.filter((l) => l.pl?.proj?.usage?.opp?.min > 0.8); if (gain.length) w.push(`${list(gain.map((l) => last(l.pl.name)))} pick${gain.length > 1 ? '' : 's'} up minutes from absences.`);
    for (const g of G) { const L = t.legs.filter((l) => l.g === g && l.pl), sides = new Set(L.map((l) => l.pl.side)), bl = blowout(g); if (L.length < 2) continue; if (sides.size === 1 && bl.p >= 0.2) w.push(`${L.length} legs are on ${g[[...sides][0]].abbr}, and blowout risk there is ${P1(bl.p)}. That is the main danger.`); else if (sides.size === 2 && G.length === 1) w.push('Players from both teams, so a lopsided game cannot sink every leg.'); }
    const weak = [...t.legs].sort((a, b) => a.fair - b.fair)[0]; w.push(`Most likely to miss: ${nameOf(weak)} (${P1(weak.fair)}).`);
    if (t.ev != null) w.push(t.ev > 0 ? `Legs multiply to ${C1(t.ask)}; true chance ${P1(t.p)}.` : `Legs multiply to ${C1(t.ask)}, about what it is worth. Only play it at ${C1(Math.max(0.01, t.be - 0.01))} or less.`); else w.push(`Not every leg is priced yet. Worth buying at ${C1(Math.max(0.01, t.be - 0.01))} or less.`);
    return w;
  }
  /** slate-wide tickets: legs may come from any mix of games */
  let mixC = null;
  function mixed(G) {
    const R = G.map(read).filter((r) => r.ready), sig = R.map((r) => r.at).join(); if (mixC?.sig === sig) return mixC.T;
    if (mixC && mixC.k === G.map((g) => g.id).join() && Date.now() - mixC.at < 12000 && mixC.n === R.length) return mixC.T;
    const T = tickets(R.flatMap((r) => r.all), 'mix'); mixC = { sig, at: Date.now(), T, n: R.length, k: G.map((g) => g.id).join() }; return T;
  }
  /** every single pick, one rung per player and stat, ranked by true edge: true chance minus the Kalshi ask and fee */
  function singles(G) {
    const priced = [], open = [];
    for (const g of G) {
      const r = read(g); if (!r.ready) continue; const by = new Map(), wait = new Map();
      for (const l of r.legs) { if (l.fair < 0.3 || l.fair > 0.97) continue; const k = l.pl.espnId + l.stat; if (l.ev != null) { const o = by.get(k); if (!o || l.ev > o.ev) by.set(k, l); } else if (l.solid && l.fair >= 0.6 && l.fair <= 0.93) { const o = wait.get(k); if (!o || l.k > o.k) wait.set(k, l); } }
      for (const k of by.keys()) wait.delete(k);
      const ln = new Map(); for (const p of g.eval?.all || []) { if (p.kind === 'prop' || p.seg || p.price == null || p.fair == null || !['ml', 'spread', 'total', 'teamtotal'].includes(p.kind) || /ILLIQUID|STALE|CONFLICT/.test(p.reason || '') || p.fair < 0.3 || p.fair > 0.97) continue; const ev = p.fair - p.price - U.fee(p.price), k = p.kind, o = ln.get(k); if (!o || ev > o.ev) ln.set(k, { p, g, line: true, min: 0.04 - U.fee(p.price), fair: p.fair, price: p.price, ev, stat: p.kind, ck: [], solid: true, state: ev > 0 ? 'lock' : 'priced', buy: Math.max(0.01, U.breakEven(p.fair) - 0.01) }); }
      priced.push(...by.values(), ...ln.values()); open.push(...wait.values());
    }
    return { priced: priced.sort((a, b) => b.ev - a.ev), open: open.sort((a, b) => b.fair - a.fair) };
  }

  // ---------- the best parlay of every game ----------
  // Tested on real Kalshi asks with fees, fitted on one half of the season and bought in the other (docs/MASTER_PROMPT.md 1.6):
  // steady starters, each leg 70-94% likely, one per player, the legs whose chance is best against their price.
  // [legs]: [tickets, hit %, average cost ¢, profit ¢ per contract] for the last 90 min, 2-4 h, 5-7 h and 8 h+ windows
  const BEST = { 3: [[361, 58.4, 58.0, 0.4], [363, 64.7, 64.8, 0], [360, 64.4, 63.1, 1.4], [334, 61.1, 59.0, 2.1]], 4: [[355, 48.2, 48.5, -0.3], [359, 58.8, 55.9, 2.8], [356, 57.6, 54.2, 3.4], [330, 54.2, 50.5, 3.7]], 5: [[349, 40.1, 40.8, -0.7], [354, 50.8, 48.1, 2.7], [349, 49.3, 46.5, 2.8], [316, 45.6, 43.2, 2.4]] }; // at Robinhood's fees
  const bestRec = (g, n) => { const h = (g.date - Date.now()) / 36e5; return BEST[n][h >= 7.5 ? 3 : h >= 4.5 ? 2 : h >= 1.5 ? 1 : 0]; };
  const LEAKY = /^(stl|blk)$/; // steals and blocks cost 12-13¢ of every dollar in testing: never in a ticket the app builds
  const usable = (l) => !l.line && !LEAKY.test(l.stat) && l.ck[4].ok && l.starter && (l.p.delayed || 0) <= 25 && !/ILLIQUID|STALE|CONFLICT/.test(l.p.reason || '');
  const worth = (l) => Math.log(l.fair / (l.price + U.fee(l.price)));
  function bestOf(g, want = 4) {
    const r = read(g); if (!r.ready) return null;
    const live = !(g.ls || MODEL.liveState(g)).pre, talk = talker(), P0 = r.legs.filter((l) => usable(l) && l.price != null);
    // the tested recipe first; a thin game falls back to fewer legs, then to looser form, and says so
    for (const [n, l10, sea, lo, loose] of [[want, 0.7, 0.65, 0.7, 0], [3, 0.7, 0.65, 0.7, 0], [3, 0.6, 0.5, 0.6, 1], [3, 0.4, 0.4, 0.5, 1]]) {
      const L = []; for (const l of P0.filter((x) => x.fair >= lo && x.fair <= 0.94 && x.l10 >= l10 - 1e-9 && x.sea >= sea - 1e-9).sort((a, b) => worth(b) - worth(a))) { if (L.length === n) break; if (L.every((o) => who(o) !== who(l) && talk(o, l) != null)) L.push(l); }
      if (L.length < n) continue; const c = combo(L); if (!c || c.ev == null) continue;
      return { ...c, id: L.map((l) => l.p.id).sort().join('+'), risk: riskOf(c.ask) || 'safe', games: 1, gap: c.p - c.ask, best: true, live, loose: !!loose, rec: live || loose ? null : bestRec(g, n), late: !live && g.date - Date.now() < 1.5 * 36e5, lim: Math.floor(c.ask * (live || loose || g.date - Date.now() < 1.5 * 36e5 ? 100 : 103) + 1e-6) / 100, near: c.ev < MIN };
    }
    return null;
  }
  /** best fully priced build of one game inside a price band (Safe, Balanced, Bold, Long shot) */
  const bandC = new Map();
  function bandOf(g, risk, n) {
    let c = bandC.get(g.id); const r = read(g);
    if (!c || (c.r !== r && Date.now() - c.at > 9000)) {
      const by = new Map(); for (const l of r.legs.filter((l) => legOK(l, -0.03)).sort((a, b) => worth(b) - worth(a))) { const k = by.get(who(l)) || by.set(who(l), []).get(who(l)); if (k.length < 3) k.push(l); }
      const L = frontier([...by.values()].flat(), 5, talker(), 3).map((x) => ({ legs: x, ask: x.reduce((a, l) => a * l.price, 1), v: x.reduce((a, l) => a + worth(l), 0) }));
      c = { r, at: Date.now(), L: L.sort((a, b) => b.v - a.v), T: new Map() }; bandC.set(g.id, c);
    }
    const k = risk + n; if (c.T.has(k)) return c.T.get(k);
    const T = c.L.filter((x) => riskOf(x.ask) === risk && (!n || x.legs.length === n)).slice(0, 12).map((x) => combo(x.legs)).filter((x) => x && x.ev != null).sort((a, b) => b.ev / b.cost - a.ev / a.cost)[0];
    const o = T ? { ...T, id: T.legs.map((l) => l.p.id).sort().join('+'), risk, games: 1, gap: T.p - T.ask, best: true, live: !(g.ls || MODEL.liveState(g)).pre, rec: null, lim: Math.floor(T.ask * 100 + 1e-6) / 100, near: T.ev < MIN } : null;
    c.T.set(k, o); return o;
  }
  /** one ticket per game. No filter: the tested recipe. A price filter: the best build in that band. No Kalshi prices yet: the likeliest build and its top price. */
  function perGame(G, f) {
    const B = board(G), out = [], none = [];
    for (const g of G) {
      if (f.gid && g.id !== f.gid) continue; const r = read(g); if (!r.ready) continue; let c = null;
      const inG = (t) => t.games === 1 && t.legs[0].g.id === g.id && (!f.n || t.n === f.n) && (f.risk === 'all' || t.risk === f.risk);
      if (f.risk === 'all') c = bestOf(g, f.n || 4); else { const t = bestOf(g, f.n || 4); c = t && t.risk === f.risk ? t : bandOf(g, f.risk, f.n); }
      if (!c && (f.risk === 'all' || r.waiting)) c = B.W.filter(inG).sort((a, b) => (a.risk === 'safe' ? 0 : 1) - (b.risk === 'safe' ? 0 : 1) || b.p - a.p)[0] || null;
      if (c) out.push(c); else none.push(g);
    }
    const by = f.sort === 'hit' ? (a, b) => b.p - a.p : f.sort === 'pay' ? (a, b) => (a.ask ?? a.p) - (b.ask ?? b.p) : (a, b) => (b.ev != null ? b.ev / b.cost : -9) - (a.ev != null ? a.ev / a.cost : -9);
    return { list: out.sort(by), none };
  }
  // the night's top picks: one line per player, steady starters, 60-93% likely, best value first.
  // Same test: the top 30 of a night hit 81-84% and finished -0.6¢ to +0.1¢ a contract after Robinhood's fees (Kalshi's: +0.3¢ to +1.0¢).
  const TOPREC = { n: 30, hit: [80.9, 84.2], profit: [-0.6, 0.1], picks: 4240 };
  function top(G, max = 40) {
    const by = new Map(); for (const g of G) for (const l of read(g).legs) { if (l.price == null || !usable(l) || l.fair < 0.6 || l.fair > 0.93 || l.l10 < 0.7 - 1e-9 || l.sea < 0.65 - 1e-9) continue; const o = by.get(who(l)); if (!o || l.ev > o.ev) by.set(who(l), l); }
    return [...by.values()].sort((a, b) => b.ev - a.ev).slice(0, max);
  }

  // ---------- the board: every strong ticket on the slate, ranked by how far true chance beats the live price ----------
  // risk is the live price itself, so the filter means exactly what it says
  const RISK = { safe: { name: 'Safe', lo: 0.5, hi: 0.97 }, balanced: { name: 'Balanced', lo: 0.3, hi: 0.5 }, bold: { name: 'Bold', lo: 0.2, hi: 0.3 }, long: { name: 'Long shot', lo: 0.08, hi: 0.2 } };
  const riskOf = (x) => Object.keys(RISK).find((k) => x >= RISK[k].lo && x < RISK[k].hi) || null;
  // a ticket leg must beat its own price after fees and come from a healthy, steady starter who clears the line more often than not
  const legOK = (l, floor = 0) => !LEAKY.test(l.stat || '') && l.ev != null && l.ev > floor && l.fair >= 0.4 && l.fair <= 0.96 && (l.p.delayed || 0) <= 25 && !/ILLIQUID|STALE|CONFLICT/.test(l.p.reason || '') && (l.line || (l.ck[0].ok && l.ck[3].ok && l.ck[4].ok && l.l10 >= 0.5 && l.sea >= 0.45));
  /** walk the price/edge frontier: for every total price keep the leg sets whose joint chance beats it by the most */
  function frontier(pool, perGame, talk, keep) {
    const P0 = pool.map((l) => ({ l, r: Math.log(l.fair / (l.price + U.fee(l.price))), q: Math.log(l.price) })).sort((a, b) => b.r - a.r).slice(0, 34), out = [];
    let beam = P0.map((x, i) => ({ I: [i], s: x.r, q: x.q }));
    for (let n = 2; n <= 5; n++) {
      const bins = new Map(), ids = new Set();
      for (const b of beam) for (let i = 0; i < P0.length; i++) {
        const x = P0[i], q = b.q + x.q; if (q < -2.75 || b.I.includes(i)) continue; let t = 0, same = 0, ok = true;
        for (const j of b.I) { const o = P0[j].l; if (who(o) === who(x.l)) { ok = false; break; } if (o.g.id === x.l.g.id) same++; const v = talk(o, x.l); if (v == null) { ok = false; break; } t += v; }
        if (!ok || same >= perGame) continue;
        const I = [...b.I, i].sort((a, c) => a - c), id = I.join(); if (ids.has(id)) continue; ids.add(id);
        const k = Math.round(q / 0.16), B = bins.get(k) || bins.set(k, []).get(k), s = b.s + x.r + t;
        if (B.length < keep) { B.push({ I, s, q }); if (B.length === keep) B.sort((a, c) => c.s - a.s); } else if (s > B[keep - 1].s) { B[keep - 1] = { I, s, q }; for (let z = keep - 1; z > 0 && B[z].s > B[z - 1].s; z--) [B[z], B[z - 1]] = [B[z - 1], B[z]]; }
      }
      beam = [...bins.values()].flat(); if (n >= 3) for (const b of beam) out.push(b.I.map((i) => P0[i].l));
    }
    return out;
  }
  let bC = null;
  function board(G) {
    const R = G.map((g) => ({ g, r: read(g) })).filter((x) => x.r.ready), key = G.map((g) => g.id).join() + R.length;
    if (bC && bC.key === key && Date.now() - bC.at < 9000) return bC;
    const talk = talker(), pool = R.flatMap((x) => x.r.all).filter((l) => legOK(l)), seen = new Set(), T = [], N = [];
    // two best-value rungs per player are enough to search
    const by = new Map(); for (const l of pool.sort((a, b) => b.p.growth - a.p.growth)) { const c = by.get(who(l)) || by.set(who(l), []).get(who(l)); if (c.length < 3) c.push(l); }
    const use = [...by.values()].flat(), sets = frontier(use, 3, talk, 14);
    // the closest builds when the price is not there: every leg within 3¢ of fair, listed apart from real edges
    const nb = new Map(); for (const l of R.flatMap((x) => x.r.all).filter((l) => legOK(l, -0.03) && !l.line).sort((a, b) => b.ev / b.price - a.ev / a.price)) { const c = nb.get(who(l)) || nb.set(who(l), []).get(who(l)); if (c.length < 2) c.push(l); }
    const near = frontier([...nb.values()].flat(), 3, talk, 6);
    for (const { g } of R) { const L = use.filter((l) => l.g === g); if (L.length >= 3) sets.push(...frontier(L, 5, talk, 5)); }
    for (const L of [...sets, ...near]) {
      const id = L.map((l) => l.p.id).sort().join('+'); if (seen.has(id)) continue; seen.add(id);
      const ask = L.reduce((a, l) => a * l.price, 1), risk = riskOf(ask); if (!risk) continue;
      const c = combo(L); if (!c || c.ev == null || c.ev < -0.05) continue;
      const games = new Set(L.map((l) => l.g.id)).size;
      const own = L.every((l) => l.raw != null) ? L.reduce((a, l) => a * l.raw, 1) * (c.p / c.ind) : null;
      const good = c.ev >= MIN && L.every((l) => l.fair - l.price >= MIN); // no leg may ride on the others
      (good ? T : N).push({ ...c, id, risk, games, own, gap: c.p - c.ask, near: !good });
    }
    T.sort((a, b) => b.growth - a.growth); N.sort((a, b) => b.ev / b.cost - a.ev / a.cost);
    // tickets that wait on Kalshi (night before, or lines not posted): risk level by the price worth paying
    const W = []; const add = (T0) => { for (const t of T0) for (const c of t.sizes) if (c.legs.some((l) => l.price == null)) W.push({ ...c, lim: c.legs.reduce((a, l) => a * l.buy, 1), id: c.legs.map((l) => l.p.id).sort().join('+'), risk: riskOf(c.be) || t.style, games: new Set(c.legs.map((l) => l.g.id)).size, wait: true }); };
    if (R.length > 1) add(mixed(G)); for (const x of R) add(x.r.tickets);
    bC = { key, at: Date.now(), T, W, N, legs: pool.length, games: R.length }; return bC;
  }
  /** apply the reader's filters, then keep tickets that really differ (no two share more than half their legs) */
  function shortlist(B, f, max) {
    const ok = (t) => (f.risk === 'all' || t.risk === f.risk) && (!f.n || t.n === f.n) && (f.mix === 'any' || (f.mix === 'one' ? t.games === 1 : t.games > 1)) && (!f.gid || t.legs.some((l) => l.g.id === f.gid));
    const by = { edge: (a, b) => b.growth - a.growth, hit: (a, b) => b.p - a.p, pay: (a, b) => a.ask - b.ask }[f.sort] || ((a, b) => b.growth - a.growth);
    const take = (L) => { const out = [], uses = new Map(); for (const t of L) { if (out.length >= max) break; if (out.some((o) => o.legs.filter((l) => t.legs.includes(l)).length > Math.floor(Math.min(o.n, t.n) / 2))) continue; if (t.legs.some((l) => (uses.get(l) || 0) >= 3)) continue; t.legs.forEach((l) => uses.set(l, (uses.get(l) || 0) + 1)); out.push(t); } return out; };
    // “most likely” and “biggest payout” reorder the strongest tickets; they never let a weak edge in
    const S = B.T.filter(ok), live = f.sort === 'edge' ? S : S.slice(0, Math.max(40, Math.ceil(S.length * 0.35))).sort(by);
    return { live: take(live), near: take(f.sort === 'edge' ? B.N.filter(ok) : B.N.filter(ok).slice(0, 60).sort(by)), wait: take(B.W.filter(ok).sort((a, b) => (f.sort === 'pay' ? a.p - b.p : b.p - a.p))), total: S.length };
  }
  /** the case for one leg: separate facts from separate sources, and the best argument against it */
  function caseFor(l) {
    if (l._case && Date.now() - l._case.at < 15000) return l._case; const pro = [], con = [], P2 = (x) => Math.round(x * 100) + '%';
    if (l.line) { pro.push(['Price', `True ${P2(l.fair)} from pace, both ratings, rest and injuries. ${l.p.px === 'rh' ? 'Robinhood' : 'Kalshi'} asks ${C1(l.price)}.`]); con.push('Game lines are the sharpest market, so this edge can close fast.'); return (l._case = { pro, con, at: Date.now() }); }
    const p = l.pl, j = p.proj, dd = l.stat === 'dd', mu = dd ? null : j.proj[l.stat]?.mu, S = dd ? '' : MODEL.LABEL[l.stat], rot = SCOUT.get(l.g[p.side].id)?.rota?.list.find((x) => x.id === p.espnId), an = l.why || (l.why = anatomy(p, l.stat, l.k)), h = l.h;
    if (mu != null) { if (mu >= l.k) pro.push(['Projection', `${f1(mu)} ${S} against a line of ${l.k}.`]); else con.push(`His average projection is ${f1(mu)}, just under ${l.k}, so he needs a slightly better night than usual.`); }
    const nu = !l.live && PICKS.nextUp(p, l.stat); if (nu) pro.unshift(['Next man up', `${nu.men.map((m) => `${last(m.name)} (${Math.round(m.min)} min)`).join(' and ')} just went out. Prices on teammates’ points and assists were slow to catch up: ${PICKS.NMU.rec.n} past buys like this made ${PICKS.NMU.rec.profit}¢ a contract after fees.`]);
    if (l.p.px === 'rh') { const m = KALSHI.market(l.p.ticker), md = m && !m.rhq && m.yesBid > 0 && m.yesAsk - m.yesBid <= 0.04 ? (m.yesBid + m.yesAsk) / 2 : null; if (md && md - l.price >= 0.01) pro.push(['Cheaper here', `Robinhood asks ${C1(l.price)} while Kalshi’s middle price for the same bet is ${C1(md)}.`]); }
    const l10 = l.l10, sN = h.season.n; if (l10 >= 0.6) pro.push(['Form', `Cleared it in ${h.l10.h} of his last ${h.l10.n}${sN > 10 ? ` and ${h.season.h} of ${sN} this season, so it is not a hot week` : ''}.`.replace(', so it is not a hot week', l.sea >= 0.6 ? ', so it is not just a hot week' : '')]);
    const inj = an.find((x) => x.k === 'inj' && x.v > 0); if (inj) pro.push(['Role tonight', `${inj.t}. That adds ${f1(inj.v * 100)} points of chance.`]);
    const pc = an.find((x) => x.k === 'pace'), df = an.find((x) => x.k === 'def'); if (pc?.v > 0) pro.push(['Game', `${pc.t}: +${f1(pc.v * 100)} points of chance.`]); if (df?.v > 0) pro.push(['Opponent', `${df.t}: +${f1(df.v * 100)} points.`]);
    if (rot && rot.n >= 3 && rot.close / rot.n >= 0.75) pro.push(['Rotation', `On the floor at the end in ${rot.close} of the last ${rot.n}, ${f1(rot.min)} minutes a night.`]); else if (l.mSd <= 5) pro.push(['Minutes', `${f1(j.minProj)} projected, and they swing only ±${f1(l.mSd)}.`]);
    const mv = l.open && l.price != null ? l.price - l.open.p : 0; if (mv >= 0.03) pro.push(['Market', `Buyers moved it from ${C1(l.open.p)} to ${C1(l.price)}, toward this side.`]); else if (mv <= -0.03) con.push(`Price fell from ${C1(l.open.p)} to ${C1(l.price)}: the market moved against it.`);
    for (const x of an.filter((x) => x.v < -0.01).slice(0, 2)) con.push(`${x.t}: ${f1(x.v * 100)} points of chance.`);
    const bl = blowout(l.g); if (bl.p >= 0.24) con.push(`Blowout risk ${P2(bl.p)} could cost him the fourth quarter.`);
    if (l10 < 0.6) con.push(`Only ${h.l10.h} of his last ${h.l10.n} cleared it.`); else if (l.sea < 0.6 && sN > 10) con.push(`Season rate is ${h.season.h} of ${sN}, lower than his recent run.`);
    if (!l.starter) con.unshift('Comes off the bench, so his minutes are the coach’s call.'); if (!con.length) { const m = h.l10.n - h.l10.h, ms = sN - h.season.h; con.push(m ? `He missed it in ${m} of his last ${h.l10.n}.` : ms ? `He missed it ${ms === 1 ? 'once' : ms + ' times'} in ${sN} games this season.` : `He has not missed it all season, so the only real risk is an early exit or foul trouble.`); }
    return (l._case = { pro, con: con.slice(0, 2), at: Date.now() });
  }
  /** where a pick's edge comes from, in one line, with how that kind of edge has done at real prices. p = a pick from PICKS */
  function source(p, g) {
    const pl = p.data?.player, C1 = (x) => U.fmtCents(x), nm = (x) => last(x);
    if (p.kind !== 'prop' || !pl?.proj) return { k: 'line', t: 'Price gap', x: `Pace, both ratings, rest and injuries make this ${Math.round(p.fair * 100)}%. The ask is ${C1(p.price)}.`, r: 'Game lines are the sharpest market. This kind has no proven record.' };
    if (p.live) return { k: 'live', t: 'Live price', x: `${Math.round(p.fair * 100)}% from here against a ${C1(p.price)} ask.`, r: 'Live player prices were fair in testing, so keep it small.' };
    const f = g.eval?.fams?.get(PICKS.ladderKey(p.m))?.rows.find((r) => r.m.ticker === p.ticker)?.blend?.fast, nu = PICKS.nextUp(pl, p.stat), S = MODEL.LABEL[p.stat] || '', R = (r) => `${r.n} past buys like this: ${U.signed(r.profit, 1)}¢ a contract after fees`;
    if (f) return { k: 'fast', t: 'Out of step', x: `His ${f.lo.k}+ (${C1(f.lo.p)}) and ${f.hi.k}+ (${C1(f.hi.p)}) lines say ${p.m.th.k}+ is worth ${C1(f.f)}. It costs ${C1(p.price)}.`, r: R(FLASH.RECORD.all) + '.' };
    if (nu) { return { k: 'nmu', t: 'Next man up', x: `${nu.men.map((m) => `${nm(m.name)} (${Math.round(m.min)} min)`).join(' and ')} played last game and ${nu.men.length > 1 ? 'are' : 'is'} out tonight. Prices on their teammates’ points and assists are slow to catch up.`, r: R(PICKS.NMU.rec) + `, ahead in both halves of the season.` }; }
    const m = KALSHI.market(p.ticker), md = p.px === 'rh' && m && !m.rhq && m.yesBid > 0 ? (m.yesBid + m.yesAsk) / 2 : null, mu = pl.proj.proj[p.stat]?.mu;
    if (md && md - p.price >= 0.01) return { k: 'cheap', t: 'Cheaper on Robinhood', x: `Robinhood asks ${C1(p.price)}. Kalshi’s middle price for the same bet is ${C1(md)}.`, r: 'Two exchanges disagree. No season-long record for this yet.' };
    return { k: 'calm', t: 'Our number is higher', x: `${mu != null ? `Projected ${f1(mu)} ${S} against a line of ${p.m.th.k}. ` : ''}Real chance ${Math.round(p.fair * 100)}% against a ${C1(p.price)} ask.`, r: R(PICKS.CALM) + ', a lean and not proof.' };
  }
  /** nearest tested group for a ticket's own chance */
  function proof(t) { const R = RECORD.risk[t.games > 1 ? 'mix' : 'sgp']; return Object.values(R).map((x) => x[t.n]).filter(Boolean).sort((a, b) => Math.abs(a[0] / 100 - t.p) - Math.abs(b[0] / 100 - t.p))[0]; }

  // ---------- cached read per game ----------
  const M = new Map();
  function read(g, force) {
    const rec = INTEL.get(g.id), live = g.state === 'in', c = M.get(g.id), ttl = live ? 6000 : 20000;
    if (c && !force && Date.now() - c.at < ttl && c.projAt === (rec?.projAt || 0)) return c;
    if (c && !force && Date.now() - c.at < 2500) return c;
    const ready = !!rec && [...rec.players.values()].some((p) => p.proj);
    const r = { at: Date.now(), projAt: rec?.projAt || 0, ready, factors: [], legs: [], all: [], picks: [], tickets: [], script: '' };
    if (ready && g.state !== 'post') {
      if (!g.pre) g.pre = MODEL.pregame(g, rec.summary, KALSHI.marketsFor(g.kkey));
      r.factors = factors(g); r.script = script(g); r.legs = legs(g);
      // picks: best rung per player and stat; locked first, then by quality
      const by = new Map();
      for (const l of r.legs) { if (l.fair < 0.6 || l.fair > 0.95) continue; const k = l.pl.espnId + l.stat, o = by.get(k); const v = l.fair * 0.6 + (l.ev != null ? U.clamp(l.ev, -0.1, 0.12) * 3 : 0) + (l.solid ? 0.15 : 0) + 0.12 * Math.min(1, l.k / 20) * (l.fair >= 0.68 ? 1 : 0); l.rank = v; if (!o || v > o.rank) by.set(k, l); }
      const perP = new Map();
      r.picks = [...by.values()].sort((a, b) => b.rank - a.rank).filter((l) => { const n = perP.get(l.pl.espnId) || 0; perP.set(l.pl.espnId, n + 1); return n < 1; }).slice(0, 8);
      for (const l of r.picks) l.why = anatomy(l.pl, l.stat, l.k);
      r.all = [...r.legs, ...lineLegs(g)]; r.tickets = tickets(r.all, 'sgp');
      r.waiting = !r.legs.some((l) => l.price != null);
    }
    M.set(g.id, r); return r;
  }

  // ---------- the app's own record: what it locked before tip-off, settled from the final box score ----------
  const KEY = () => 'vlog' + (NET.isDemo() ? ':demo' : '');
  let log = null, logDemo = null;
  const book = () => { if (!log || logDemo !== NET.isDemo()) { logDemo = NET.isDemo(); log = U.store.get(KEY(), []); if (!Array.isArray(log)) log = []; log = log.filter((x) => x && x.g && Array.isArray(x.t)); } return log; };
  function track() {
    const L = book(); let dirty = false;
    for (const g of STATE.list) {
      const e = L.find((x) => x.g === g.id), toTip = g.date - Date.now();
      if (g.state === 'pre' && toTip < 40 * 60e3 && toTip > -30 * 60e3) {
        const r = M.get(g.id); if (!r?.tickets?.length || (e && Date.now() - e.at < 4 * 60e3)) continue;
        const row = { g: g.id, d: g.dateKey, at: Date.now(), n: `${g.away.abbr}@${g.home.abbr}`, t: (() => { const b = bestOf(g), S = [b, ...shortlist(board([g]), { risk: 'all', n: 0, mix: 'one', sort: 'edge' }, 3).live].filter((c, i, A) => c && A.findIndex((x) => x && x.id === c.id) === i).slice(0, 3).map((c) => ({ style: c.risk, best: c })); return S.length ? S : r.tickets; })().map((t) => ({ s: t.style, p: +t.best.p.toFixed(3), a: t.best.ask != null ? +t.best.ask.toFixed(3) : null, l: t.best.legs.filter((l) => l.pl).map((l) => [l.pl.espnId, l.pl.name, l.stat, l.k, +l.fair.toFixed(3)]), x: t.best.legs.some((l) => l.line) })) };
        if (e) L[L.indexOf(e)] = row; else L.push(row); dirty = true;
      } else if (g.state === 'post' && e && !e.done) {
        const box = STATE.box.get(g.id)?.byEspn || new Map((INTEL.get(g.id)?.summary?.box || []).map((b) => [b.espnId, b]));
        if (box.size < 10) continue;
        for (const t of e.t) { t.h = t.l.map(([id, , stat, k]) => (MODEL.statVal(box.get(id) || {}, stat) >= k ? 1 : 0)); t.w = t.x ? null : t.h.every(Boolean) ? 1 : 0; }
        e.done = 1; dirty = true;
      }
    }
    if (dirty) { if (L.length > 400) L.splice(0, L.length - 400); U.store.set(KEY(), L); }
  }
  function record() {
    const T = book().filter((e) => e.done).flatMap((e) => e.t.map((t) => ({ ...t, n: e.n, d: e.d })));
    const legsN = T.flatMap((t) => t.h || []), full = T.filter((t) => t.w != null);
    const pr = full.filter((t) => t.a > 0); return { priced: pr.length, profit: U.sum(pr.map((t) => t.w - t.a - U.fee(t.a))), tickets: full.length, won: full.filter((t) => t.w).length, exp: U.sum(full.map((t) => t.p)), legs: legsN.length, legHit: U.sum(legsN), last: T.slice(-8).reverse() };
  }
  const waitingLogs = () => book().filter((e) => !e.done && STATE.games.get(e.g)?.state === 'post').map((e) => e.g);

  return { MIN, source, facts, fast, dropped, read, factors, script, legs, tickets, combo, whyTicket, blowout, anatomy, rawP, mkt, RUNGS, RECORD, STYLES, track, record, board, shortlist, caseFor, proof, RISK, mixed, singles, bestOf, perGame, top, TOPREC, talkOf, nameOf, waitingLogs, last, M };
})();
