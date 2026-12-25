/* ============================================================
   buddy.js — the homie in the chat. No AI service and no tokens:
   he understands the question with his own language rules, then
   answers from what the app already worked out (projections, picks,
   parlays, rotations, injuries, live box scores, odds) plus the
   web headlines the cloud job collects. He says so when he
   doesn't know something. He never makes up a number.
   ============================================================ */

const BUDDY = (() => {
  const E = U.esc, P = (x) => Math.round(x * 100) + '%', C = (x) => Math.round(x * 100) + '¢', f1 = (x) => (+x).toFixed(1);
  let odd = null; // “cooper flagg”: a surname that is really someone else’s first name
  const mem = { pl: null, g: null, leg: null, stat: null, k: null, last: null, n: 0 };
  const say = (...a) => a[(mem.n = (mem.n * 31 + 17 + a.length) % 997) % a.length];
  const nm = (s) => U.normName(s), last = (n) => VISION.last(n);
  const NICK = { steph: 'Stephen Curry', chef: 'Stephen Curry', bron: 'LeBron James', lebron: 'LeBron James', kd: 'Kevin Durant', joker: 'Nikola Jokic', luka: 'Luka Doncic', giannis: 'Giannis Antetokounmpo', greek: 'Giannis Antetokounmpo', wemby: 'Victor Wembanyama', sga: 'Shai Gilgeous-Alexander', shai: 'Shai Gilgeous-Alexander', ant: 'Anthony Edwards', kat: 'Karl-Anthony Towns', ad: 'Anthony Davis', cp3: 'Chris Paul', pg: 'Paul George', dame: 'Damian Lillard', spida: 'Donovan Mitchell', book: 'Devin Booker', kuz: 'Kyle Kuzma', brunson: 'Jalen Brunson', jb: 'Jaylen Brown', jt: 'Jayson Tatum', melo: 'LaMelo Ball', bam: 'Bam Adebayo', klay: 'Klay Thompson', dray: 'Draymond Green', ja: 'Ja Morant', zion: 'Zion Williamson', scottie: 'Scottie Barnes', trae: 'Trae Young', embiid: 'Joel Embiid', maxey: 'Tyrese Maxey', hali: 'Tyrese Haliburton', chet: 'Chet Holmgren', jdub: 'Jalen Williams', harden: 'James Harden', kawhi: 'Kawhi Leonard' };
  const TNICK = { dubs: 'GSW', cavs: 'CLE', mavs: 'DAL', wolves: 'MIN', twolves: 'MIN', sixers: 'PHI', philly: 'PHI', blazers: 'POR', pels: 'NOP', knickerbockers: 'NYK', clips: 'LAC', cs: 'BOS', nugs: 'DEN', okc: 'OKC' };
  const STATS = [['dd', /double[- ]?doubles?|dub[- ]?dub|\bdd\b/], ['fg3m', /\b(3s|threes?|3[- ]?pointers?|triples?|3pm|treys?|from deep)\b/], ['reb', /\b(rebounds?|rebs?|boards?)\b/], ['ast', /\b(assists?|asts?|dimes?)\b/], ['stl', /\b(steals?|stls?)\b/], ['blk', /\b(blocks?|blks?|swats?)\b/], ['pra', /\bpra\b/], ['pts', /\b(points?|pts?|buckets|to score|scor(?:es|ing)|ball(?:s|ing)? out)\b/]];

  // ---------- reading the question ----------
  function players() { const out = new Map(); for (const g of STATE.list) { const r = INTEL.get(g.id); if (!r) continue; for (const s of ['home', 'away']) for (const p of r.rosters[s] || []) if (!out.has(p.espnId) || (STATE.games.get(out.get(p.espnId).g)?.state === 'post' && g.state !== 'post')) out.set(p.espnId, { id: p.espnId, name: p.name, side: s, g: g.id }); for (const p of r.players.values()) if (!out.has(p.espnId)) out.set(p.espnId, { id: p.espnId, name: p.name, side: p.side, g: g.id }); } return [...out.values()]; }
  const COMMON = new Set('green brown white black young king love hart early day james paul thomas george bridges wall smart strong rose grant gay good hot price will may long hall banks battle wells ball miles jones williams johnson smith davis jackson harris allen moore porter murray martin reed clark lee carter mitchell robinson thompson anderson edwards'.split(' '));
  const VOCAB = /^(double|triple|points?|rebounds?|boards?|assists?|dimes|threes?|steals?|blocks?|tonight|today|tomorrow|over|under|line|prop|playing|play|plays|injury|injured|status|news|latest|with|from|against|versus|better|good|worth|cents|about|going|gonna|have|hits?|what|will|does|should|usage|minutes|stats?|average|scores?|scoring|games?|stars?|teams?|christmas|night|trades?|rumou?rs?|national|legs?|parlay|lock|pick|bet)$/;
  function findPlayers(q, fuzzy) {
    const t = ' ' + nm(q) + ' ', L = players(), hit = [];
    for (const w of t.trim().split(' ')) if (NICK[w]) { const p = L.find((x) => nm(x.name) === nm(NICK[w])); hit.push(p || { name: NICK[w] }); }
    for (const p of L) if (t.includes(' ' + nm(p.name) + ' ')) hit.push(p);
    {
      const S = [], ws0 = t.trim().split(' '); for (const p of L) { const ln = nm(last(p.name)); if (ln.length > 2 && t.includes(' ' + ln + ' ') && !hit.some((h) => h && nm(last(h.name)) === ln)) { const i = ws0.indexOf(ln), nx = ws0[i + 1]; if (!ln.includes(' ') && nx && nx.length >= 4 && !VOCAB.test(nx) && !TNICK[nx] && nx !== nm(p.name).split(' ')[0]) { odd = ln + ' ' + nx; continue; } if (hit.some((h) => h && (' ' + nm(h.name) + ' ').includes(' ' + ln + ' '))) continue; S.push(p); } }
      if (S.length) { const val = (p) => INTEL.get(p.g)?.players.get(p.id)?.proj?.minProj || 0; S.sort((a, b) => val(b) - val(a)); const seen = new Set(); for (const p of S) { const ln = nm(last(p.name)); if (!seen.has(ln)) { seen.add(ln); hit.push(p); } } }
      else if (!hit.length && !odd) { // first names, then (as a last resort) small typos
        const ws = t.trim().split(' ').filter((w) => w.length >= 4 && !COMMON.has(w)); const val = (p) => INTEL.get(p.g)?.players.get(p.id)?.proj?.minProj || 0;
        const F = L.filter((p) => ws.includes(nm(p.name).split(' ')[0]) && val(p) >= 15).sort((a, b) => val(b) - val(a)); if (F.length) hit.push(F[0]);
        else if (fuzzy) for (const w of ws.filter((w) => w.length >= 5 && !VOCAB.test(w))) { const c = L.map((p) => ({ p, d: lev(w, nm(last(p.name))) })).filter((x) => x.d === 1 || (x.d === 2 && w.length >= 8)).sort((a, b) => a.d - b.d || val(b.p) - val(a.p))[0]; if (c) { hit.push(c.p); break; } }
      }
    }
    const u = new Map(); for (const p of hit) if (p && !u.has(nm(p.name))) u.set(nm(p.name), p); return [...u.values()].slice(0, 3);
  }
  function lev(a, b) { if (Math.abs(a.length - b.length) > 2) return 9; let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0)); p = c; } return p[b.length]; }
  function findGames(q) {
    const t = ' ' + nm(q) + ' ', codes = new Set();
    for (const w of t.trim().split(' ')) if (TNICK[w]) codes.add(TNICK[w]);
    for (const x of TEAMS.list) { const n = nm(x.name), c = nm(x.city); if (t.includes(' ' + n + ' ') || t.includes(' ' + n.replace(/s$/, '') + ' ') || (c.length > 3 && t.includes(' ' + c + ' ') && !/los angeles/.test(c))) codes.add(x.code); }
    for (const w of String(q).match(/\b[A-Z]{2,3}\b/g) || []) { const c = TEAMS.CODES?.includes?.(w) ? w : TEAMS.byCode[w]?.code; if (c) codes.add(c); }
    const rank = (g) => (g.state === 'in' ? 0 : g.state === 'pre' ? 1 : 2), out = [];
    for (const c of codes) { const g = [...STATE.games.values()].filter((x) => x.home.code === c || x.away.code === c).sort((a, b) => rank(a) - rank(b) || a.date - b.date)[0]; if (g && !out.includes(g)) out.push(g); }
    return { games: out, codes: [...codes] };
  }
  function findLine(q) {
    const t = q.toLowerCase().replace(/\bdouble (?=\d)/, ''); let stat = null; for (const [k, re] of STATS) if (re.test(t)) { stat = k; break; }
    let k = null; const m = t.match(/(\d{1,2})(?:\.5)?\s*\+?\s*(?:points?|pts?|rebounds?|rebs?|boards?|assists?|asts?|dimes?|3s|threes?|3pm|3[- ]?pointers?|triples?|treys?|steals?|stls?|blocks?|blks?|pra)\b/) || t.match(/\b(?:over|o)\s*(\d{1,2})(?:\.5)?\b/) || t.match(/\b(\d{1,2})\s*\+/);
    if (m) { k = +m[1]; if (/\.5/.test(m[0]) || (/over/.test(m[0]) && !/\+/.test(m[0]))) k += 1; }
    const w = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10 }; if (k == null) { const x = t.match(/\b(one|two|three|four|five|six|seven|eight|ten)\s+(?:points|rebounds|boards|assists|dimes|threes|3s|steals|blocks)/); if (x) k = w[x[1]]; }
    const c = t.match(/(\d{1,2})\s*(?:¢|c\b|cents?)/) || t.match(/\$0?\.(\d{2})/); return { stat, k, price: c ? +c[1] / 100 : null };
  }

  // ---------- pieces ----------
  const B = (t, x) => ({ t, ...x });
  const legCard = (l) => ({ leg: l });
  const gName = (g) => `${g.away.name} at ${g.home.name}`;
  async function warm(g) { const r = INTEL.get(g.id); if (!r || !r.players.size) { try { await Promise.race([INTEL.ensure(g, { props: true, deep: true }), new Promise((z) => setTimeout(z, 12000))]); } catch { } } if (!g.pre && INTEL.get(g.id)) g.pre = MODEL.pregame(g, INTEL.get(g.id).summary, KALSHI.marketsFor(g.kkey)); }
  const legAt = (g, p, stat, k) => { const pk = PICKS.priceSide({ m: VISION.mkt(p, stat, k), yes: true, pside: p.side }, g); return { p: pk, g, pl: p, stat, k, fair: pk.fair, price: pk.price, ev: pk.price != null && pk.fair != null ? pk.fair - pk.price - U.fee(pk.price) : null, buy: pk.fair != null ? Math.max(0.01, U.breakEven(pk.fair) - 0.01) : null }; };
  const newsB = (terms, n = 3, intro) => { const N = CLOUD.news(terms, n); return N.length ? [B(intro || say('What the internet’s saying:', 'Off the wire:', 'Headlines I got:'), { news: N })] : []; };
  function injuryLine(name) { const x = CLOUD.injury(name); return x?.c || ''; }

  // ---------- answers ----------
  async function aPlayer(p, L, q) {
    let g = p.g && STATE.games.get(p.g); if (!g || !p.id) return aStranger(p.name, L);
    await warm(g); const rec = INTEL.get(g.id); let pl = rec?.players.get(p.id);
    if (!pl && rec) { const logs = await INTEL.playerLogs(p.id, U.seasonFor(g.dateKey)).catch(() => []); if (logs.length >= 3) { const r = [...(rec.rosters.home || []).map((x) => ({ ...x, side: 'home' })), ...(rec.rosters.away || []).map((x) => ({ ...x, side: 'away' }))].find((x) => x.espnId === p.id); if (r) { rec.players.set(p.id, { ...r, logs, at: Date.now() }); INTEL.project(g, rec); pl = rec.players.get(p.id); } } }
    mem.pl = p; mem.g = g.id; const out = [], opp = g[p.side === 'home' ? 'away' : 'home'];
    if (!pl?.proj) return [B(`I got ${E(p.name)} on the ${E(g[p.side].name)} but not enough minutes on film to call it. ${E(injuryLine(p.name))}`), ...newsB([p.name])];
    if (pl.st?.ok === false && g.state === 'pre') return [B(`${say('Pump the brakes', 'Hold up', 'Nah, chill on that one')}: ${E(p.name)} is listed <b>${E(String(pl.st.code).toLowerCase())}</b>. ${E(injuryLine(p.name))} I don’t touch a prop on somebody who might not suit up.`), ...newsB([p.name], 2)];
    const box = STATE.box.get(g.id)?.byEspn.get(p.id), pj = pl.proj, S = pj.proj;
    if (g.state === 'in' && box) out.push(B(`Live right now: <b>${box.pts} pts, ${box.reb} reb, ${box.ast} ast</b>, ${box.fg3m} threes, ${box.stl} stl, ${box.blk} blk on ${box.fgm ?? '—'}/${box.fga} shooting in ${Math.round(box.min)} min. ${box.pf >= 4 ? `He’s sitting on ${box.pf} fouls, so watch that.` : ''}`));
    if (g.state === 'post' && box) return [B(`That one’s a wrap. ${E(p.name)} finished with <b>${box.pts} pts, ${box.reb} reb, ${box.ast} ast</b>, ${box.fg3m} threes on ${box.fgm ?? '—'}/${box.fga} shooting.`)];
    let stat = L.stat, k = L.k;
    if (stat === 'dd') k = 2; if (stat && k == null && stat !== 'dd') { const R = VISION.RUNGS[stat] || [5]; k = [...R].reverse().find((x) => (VISION.rawP(pj, stat, x, pl.ctx.season) || 0) >= 0.5) || R[0]; }
    if (stat && k != null) {
      const l = legAt(g, pl, stat, k), h = MODEL.hitHistory(pj.games, stat, k, pl.ctx.season); mem.leg = l; mem.stat = stat; mem.k = k;
      if (l.fair == null) return [...out, B(E(l.p.note || 'Can’t price that one yet.'))];
      if (l.p.status === 'hit') return [...out, B(`${say('Cash it', 'Already hit', 'That’s money')}. ${E(l.p.note)}. ✅`)];
      const pr = L.price ?? l.price, ev = pr != null ? l.fair - pr - U.fee(pr) : null, name = E(l.p.label);
      const v = ev == null ? (l.fair >= 0.62 ? say('I like it.', 'I’m with that.') : l.fair >= 0.45 ? 'That’s a coin flip, big dog.' : 'That’s a long shot, for real.') : ev >= 0.02 ? say('Yeah, I’m on that.', 'That’s a play.', 'Go get that.') : ev >= -0.02 ? 'Fair price, no real edge either way.' : say('Pass at that price.', 'Nah, they’re overcharging you.');
      out.push(B(`<b>${name}</b>: I got it at <b>${P(l.fair)}</b>${pr != null ? `, and ${L.price != null ? 'you’re paying' : 'Robinhood wants'} ${C(pr)}` : ', no price up yet'}. ${v} ${ev != null && ev < 0.02 ? `Only worth it at ${C(l.buy)} or less.` : pr == null ? `Buy it at ${C(l.buy)} or less when it posts.` : ''}`));
      out.push(B(`Hit in ${h.l10.h} of his last ${h.l10.n}${h.season.n ? `, ${h.season.h} of ${h.season.n} this season` : ''}. Projects ${stat === 'dd' ? `${f1(S.pts.mu)} pts, ${f1(S.reb.mu)} reb, ${f1(S.ast.mu)} ast` : f1(S[stat].mu) + ' ' + MODEL.LABEL[stat]} in about ${Math.round(pj.minProj)} minutes vs ${E(opp.name)}.`));
      const an = VISION.RUNGS[stat] ? VISION.anatomy(pl, stat, k).slice(0, 3) : []; if (an.length) out.push(B(`Where that number comes from: ${an.map((x) => `${E(x.t)} (${U.signed(x.v * 100, 0)})`).join('; ')}.`));
      out.push(legCard(l));
      if (stat !== 'dd' && l.fair < 0.6) { const s = (VISION.RUNGS[stat] || []).filter((x) => x < k).reverse().map((x) => legAt(g, pl, stat, x)).find((x) => x.fair >= 0.65); if (s) out.push(B(`If you want it safer: <b>${E(s.p.label)}</b> is ${P(s.fair)}${s.price != null ? ` at ${C(s.price)}` : ''}.`)); }
    } else {
      out.push(B(`${say('Aight', 'Okay', 'Okay so')}, ${E(p.name)} vs the ${E(opp.name)}: I got him at <b>${f1(S.pts.mu)} pts, ${f1(S.reb.mu)} reb, ${f1(S.ast.mu)} ast</b> and ${f1(S.fg3m.mu)} threes in ~${Math.round(pj.minProj)} min.${pl.st?.code && pl.st.code !== 'ACTIVE' ? ` Heads up, he’s <b>${E(pl.st.code.toLowerCase())}</b>. ${E(injuryLine(p.name))}` : ''}`));
      const l5 = pj.games.slice(0, 5); out.push(B(`Last 5: ${l5.map((r) => `${r.pts}/${r.reb}/${r.ast}`).join(', ')} (pts/reb/ast).${pj.usage?.opp && pj.usage.opp.min > 0.5 ? ` He picks up about ${f1(pj.usage.opp.min)} extra minutes because ${E(pj.usage.opp.det.slice(0, 2).map((d) => last(d.name)).join(' and '))} ${pj.usage.opp.det.length > 1 ? 'are' : 'is'} out.` : ''}`));
      const m = pl.ctx?.scoutF; if (m?.dvp) { const a = ['pts', 'reb', 'ast', 'fg3m'].map((x) => ({ x, v: m[x] - 1 })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0]; if (Math.abs(a.v) > 0.03) out.push(B(`Matchup: ${E(opp.name)} ${a.v > 0 ? 'give up more' : 'give up fewer'} ${MODEL.LABEL[a.x]} to guys like him lately. I don’t count that in the number, it never tested as a real edge.`)); }
      const best = VISION.read(g).legs.filter((l) => l.pl.espnId === p.id && l.fair >= 0.62 && l.fair < 0.93).sort((a, b) => ((b.ev ?? 0) - (a.ev ?? 0)) || b.fair - a.fair)[0];
      if (best) { mem.leg = best; out.push(B(`Best way to play him: <b>${E(best.p.label)}</b> at ${P(best.fair)}.`), legCard(best)); } else out.push(B('Nothing on him clears my bar tonight. No forced plays.'));
    }
    if (/\btv\b|national|christmas|prime ?time|big stage/i.test(q)) { const s = ['pts', 'reb', 'ast'].map((k) => ({ k, s: TV.split(pj.games, k) })).filter((x) => x.s); out.splice(0, out.length, s.length ? B(`On national TV ${E(last(p.name))} goes for <b>${s.map((x) => `${f1(x.s.tv)} ${MODEL.SHORT[x.k].toLowerCase()}`).join(', ')}</b> over ${s[0].s.n} games. Every other night: ${s.map((x) => `${f1(x.s.other)} ${MODEL.SHORT[x.k].toLowerCase()}`).join(', ')}.`) : B(`Not enough national TV games on ${E(p.name)} to say.`), B('I give that history a small weight. Across two seasons a guy’s own TV boost barely repeats.')); }
    if (/news|latest|hear|word|report|status|playing|injur|suit/i.test(q)) out.push(...(injuryLine(p.name) ? [B(E(injuryLine(p.name)))] : []), ...newsB([p.name]));
    return out;
  }
  // a player who isn't in the loaded games: look him up on ESPN
  async function aStranger(name, L) {
    try {
      const j = NET.isDemo() ? null : await NET.get('espnweb', `/apis/common/v3/search?query=${encodeURIComponent(name)}&limit=3&type=player&sport=basketball&league=nba`), it = j?.items?.[0]; if (!it) return null;
      const season = U.seasonFor(STATE.todayKey), logs = (await INTEL.playerLogs(it.id, season)).filter((r) => r.min >= 4 && r.season === season);
      const out = []; if (logs.length) { const a = (k) => f1(U.mean(logs.map((r) => r[k] || 0))); out.push(B(`${E(it.displayName)} isn’t on the slate I got loaded, but here’s the book on him: <b>${a('pts')} pts, ${a('reb')} reb, ${a('ast')} ast, ${a('fg3m')} threes</b> in ${a('min')} min over ${logs.length} games. Last out: ${logs[0].pts}/${logs[0].reb}/${logs[0].ast} vs ${E(logs[0].opp)}.`)); if (L?.stat && L.k) { const h = MODEL.hitHistory(logs, L.stat, L.k, season); out.push(B(`${L.stat === 'dd' ? 'Double-double' : `${L.k}+ ${MODEL.LABEL[L.stat]}`}: hit in ${h.season.h} of ${h.season.n} this season. I’ll give you a real number once his game is up.`)); } }
      else out.push(B(`${E(it.displayName)} hasn’t logged minutes this season from what I can see.`));
      const c = injuryLine(it.displayName); if (c) out.push(B(E(c))); return [...out, ...newsB([it.displayName], 2)];
    } catch { return null; }
  }
  async function aGame(g, q) {
    await warm(g); mem.g = g.id; mem.pl = null; const rec = INTEL.get(g.id), out = [], R = VISION.read(g);
    if (g.state === 'post') return [B(`Final: <b>${E(g.away.name)} ${g.away.score}, ${E(g.home.name)} ${g.home.score}</b>.`), ...newsB([g.away.name, g.home.name], 2)];
    if (g.state === 'in') {
      const c = RADAR.gauge(g), pj = RADAR.projected(g);
      out.push(B(`${E(g.away.name)} <b>${g.away.score}</b>, ${E(g.home.name)} <b>${g.home.score}</b>, ${E(U.periodShort(g.period))} ${E(U.fmtClock(g.clockSec))}. I got the ${E(g.wp >= 0.5 ? g.home.name : g.away.name)} at <b>${P(Math.max(g.wp, 1 - g.wp))}</b>${g.kp != null ? `, Kalshi says ${P(g.wp >= 0.5 ? g.kp : 1 - g.kp)}` : ''}.${pj ? ` Heading for ${E(pj.mu >= 0 ? g.home.name : g.away.name)} by about ${Math.abs(pj.mu).toFixed(0)}.` : ''}`));
      if (c) out.push(B(`Comeback watch: ${E(g[c.side].name)} down ${c.D}. <b>${P(c.lead)}</b> to grab the lead at some point, ${P(c.win)} to win it.${c.why.length ? ` What I’m seeing: ${E(c.why.join('; '))}.` : ''}`));
    } else {
      out.push(B(`${E(gName(g))}, ${E(U.dayLabel(g.dateKey, STATE.todayKey))} ${E(U.localTime(g.date))}. ${E(R.script || '')}`));
      const F = R.factors.slice(0, 4); if (F.length) out.push(B(`<b>What matters in this one</b><ul>${F.map((f) => `<li><b>${E(f.title)}.</b> ${E(f.picks)}${f.who?.length ? ' ' + f.who.slice(0, 2).map((w) => `${E(w.n)}: ${E(w.d)}`).join('; ') + '.' : ''}</li>`).join('')}</ul>`));
    }
    const top = R.picks.filter((l) => l.solid && (l.ev == null || l.ev > -0.01)).slice(0, 2); if (top.length && g.state === 'pre') { out.push(B(say('My favorite looks:', 'If you’re playing this one:', 'Where I’d put it:'))); top.forEach((l) => out.push(legCard(l))); mem.leg = top[0]; }
    if (/news|hear|latest|word/i.test(q)) out.push(...newsB([g.away.name, g.home.name]));
    return out;
  }
  const todays = () => { const L = STATE.list.filter((g) => g.state !== 'post' && g.dateKey === STATE.dateKey); return L.length ? L : STATE.list.filter((g) => g.state !== 'post').slice(0, 8); };
  async function aBest(n, g) {
    const G = g ? [g] : todays(); if (!G.length) return [B('No games left on the board right now. Pull up tomorrow’s date and ask me again.')];
    for (const x of G.slice(0, g ? 1 : 3)) await warm(x);
    const L = G.flatMap((x) => VISION.read(x).picks).filter((l) => l.solid && l.fair >= 0.65 && (l.ev == null || l.ev >= 0)).sort((a, b) => (b.ev ?? 0) * 2 + b.fair - (a.ev ?? 0) * 2 - a.fair).slice(0, n);
    if (!L.length) return [B(`${say('Real talk', 'I’ma be straight with you')}: nothing clears my bar right now. Everything likely is already priced in, and I’m not about to feed you a bad number.`)];
    mem.leg = L[0]; return [B(`${say('Here’s what I’m on', 'These the ones', 'Got you')}${g ? ` for ${E(g.away.abbr)}–${E(g.home.abbr)}` : ' for the slate'}:`), ...L.map(legCard), B('Those are my numbers, not guarantees. Keep it one size and don’t chase.')];
  }
  async function aParlay(n, g, style) {
    const G = g ? [g] : todays(); for (const x of G.slice(0, g ? 1 : 4)) await warm(x);
    // priced tickets first: strongest true edge against the live price
    const S = VISION.shortlist(VISION.board(G), { risk: style || 'all', n: n || 0, mix: g ? 'one' : 'any', sort: style === 'safe' ? 'hit' : 'edge' }, 1).live[0];
    if (S) { const x = S.legs[0].g, r = VISION.proof(S); mem.g = x.id; mem.ticket = { c: S, x }; return [B(`${say('Cooked this up', 'Peep this', 'Here’s the ticket')}: ${S.n} legs${S.games > 1 ? ` across ${S.games} games` : `, ${E(gName(x))}`}. I got it at <b>${P(S.p)}</b> and Kalshi’s legs come to <b>${C(S.ask)}</b>.`), { ticket: S, name: VISION.RISK[S.risk].name }, B(`<ul>${S.legs.map((l) => { const c = VISION.caseFor(l); return `<li><b>${E(VISION.nameOf(l))}</b>: ${E(c.pro.slice(0, 2).map((y) => y[1]).join(' '))}</li>`; }).join('')}</ul>`), B(`That’s about ${f1(S.ev * 100)}¢ of edge after fees. I don’t trust my own number over Kalshi’s for free: I tested both, and this is what’s left. Don’t pay over ${C(Math.max(0.01, Math.floor((S.be - VISION.MIN) * 100) / 100))}.`)]; }
    const Bt = VISION.perGame(G, { risk: style || 'all', n: n || 0, sort: 'edge', gid: g?.id }).list.filter((c) => c.ask != null)[0];
    if (Bt) { const x = Bt.legs[0].g, r = Bt.rec; mem.g = x.id; mem.ticket = { c: Bt, x }; return [B(`Best one in ${E(gName(x))}: ${Bt.n} legs. I got it at <b>${P(Bt.p)}</b>, legs come to <b>${C(Bt.ask)}</b>, so ${f1(Bt.ev * 100)}¢ after fees.`), { ticket: Bt, name: VISION.RISK[Bt.risk]?.name || '' }, B(`<ul>${Bt.legs.map((l) => `<li><b>${E(VISION.nameOf(l))}</b>: ${l.h.l10.h} of his last ${l.h.l10.n}, ${l.h.season.h} of ${l.h.season.n} this season.</li>`).join('')}</ul>`), B(`${r ? `Receipts at real prices: tickets built like this hit ${Math.round(r[1])}% over ${r[0]} games, ${U.signed(r[3], 1)}¢ a contract.${Bt.late ? ' That’s the last-90-minutes number. Earlier in the day did better.' : ''}` : 'I haven’t tested this kind against past prices, so keep it light.'} Don’t pay over ${C(Bt.lim)}.`)]; }
    const Nr = VISION.shortlist(VISION.board(G), { risk: style || 'all', n: n || 0, mix: g ? 'one' : 'any', sort: 'edge' }, 1).near[0];
    if (Nr) { mem.g = Nr.legs[0].g.id; mem.ticket = { c: Nr, x: Nr.legs[0].g }; return [B(`Straight up, nothing ${g ? 'in that game' : 'on the board'} beats its price right now. Closest one: I got it at <b>${P(Nr.p)}</b>, legs come to <b>${C(Nr.ask)}</b>.`), { ticket: Nr, name: VISION.RISK[Nr.risk].name }, B(`It’s a buy at <b>${C(Math.max(0.01, Math.floor((Nr.be - VISION.MIN) * 100) / 100))}</b>. Over that, let it go.`)]; }
    let T = G.flatMap((x) => VISION.read(x).tickets.map((t) => ({ t, x }))); if (style) { const f = T.filter((o) => o.t.style === style); if (f.length) T = f; }
    const pick = T.map((o) => ({ ...o, c: n ? o.t.sizes.find((s) => s.n === n) : o.t.best })).filter((o) => o.c).sort((a, b) => (b.c.ev ?? 0) * 2 + b.c.p - (a.c.ev ?? 0) * 2 - a.c.p)[0];
    if (!pick && n && T.length) return [B(`No ${n}-leg I’d stand behind there. The best I got is this one:`), ...(await aParlay(null, g, style)).slice(1)];
    if (!pick) return [B(`I ain’t got a ${n ? n + '-leg ' : ''}ticket worth your money ${g ? 'in that game' : 'right now'}. Every leg has to hold up by itself first.`)];
    mem.g = pick.x.id; mem.ticket = pick; const rc = pick.c.rc;
    return [B(`${say('Cooked this up', 'Peep this', 'Here’s the ticket')}: ${pick.c.n}-leg ${E(pick.t.name.toLowerCase())}, ${E(gName(pick.x))}. I got the whole thing at <b>${P(pick.c.p)}</b>.`), { ticket: pick.c, name: pick.t.name }, B(VISION.whyTicket(pick.c).slice(0, 3).map(E).join(' ')), ...(rc ? [B(`Receipts: tickets built this way hit ${rc[1]}% over ${VISION.RECORD.games} real games this season (${rc[2]}% on games I never tuned on). That’s hit rate, not profit, so the price still matters.`)] : [])];
  }
  function aInjuries(g) {
    const G = g ? [g] : todays().slice(0, 6), out = []; mem.g = g?.id || mem.g;
    for (const x of G) { const r = INTEL.get(x.id); if (!r || !INTEL.reportLoaded(r)) continue; const f = (s) => INTEL.injuriesFor(r, x, s).slice(0, g ? 10 : 5).map((i) => `${E(i.name)} <b>${E(i.code.toLowerCase())}</b>`).join(', ') || 'clean'; out.push(B(`<b>${E(x.away.abbr)}</b>: ${f('away')}<br><b>${E(x.home.abbr)}</b>: ${f('home')}`)); }
    const gain = G.flatMap((x) => [...(INTEL.get(x.id)?.players.values() || [])]).filter((p) => (p.proj?.usage?.opp?.min || 0) > 1).sort((a, b) => b.proj.usage.opp.min - a.proj.usage.opp.min).slice(0, 4);
    if (gain.length) out.push(B(`Who eats because of it: ${gain.map((p) => `${E(p.name)} (+${f1(p.proj.usage.opp.min)} min)`).join(', ')}.`));
    return out.length ? out : [B('Injury report hasn’t loaded yet. Give me a sec and ask again.')];
  }
  async function aCompare(a, b, L) {
    const one = async (p) => { const g = p.g && STATE.games.get(p.g); if (!g) return null; await warm(g); const pl = INTEL.get(g.id)?.players.get(p.id); if (pl?.proj) return { p, g, pl }; const st = INTEL.get(g.id) && INTEL.statusFor(INTEL.get(g.id), g, p.side, p.id, p.name); return st?.ok === false ? { p, g, pl: { st } } : null; };
    const X = await one(a), Y = await one(b);
    const sit = [X, Y].find((o) => o?.pl.st?.ok === false); if (sit && X && Y) { const w = sit === X ? Y : X; return [B(`Easy one: ${E(sit.p.name)} is <b>${E(String(sit.pl.st.code).toLowerCase())}</b>, so it’s ${E(last(w.p.name))} or nobody.`), ...await aPlayer(w.p, L, '')]; }
    if (!X || !Y) return [B(`I can’t line those two up: ${E(!X ? a.name : b.name)} isn’t projected in a game I got loaded.`)];
    const st = L.stat && L.stat !== 'dd' ? [L.stat] : ['pts', 'reb', 'ast', 'fg3m'], v = (o, s) => o.pl.proj.proj[s].mu;
    const out = [B(st.map((s) => { const w = v(X, s) >= v(Y, s) ? X : Y; return `${MODEL.LABEL[s]}: ${E(last(a.name))} ${f1(v(X, s))}, ${E(last(b.name))} ${f1(v(Y, s))} → <b>${E(last(w.p.name))}</b>`; }).join('<br>'))];
    if (L.stat && L.k) { const lx = legAt(X.g, X.pl, L.stat, L.k), ly = legAt(Y.g, Y.pl, L.stat, L.k), w = (lx.ev ?? lx.fair - 1) >= (ly.ev ?? ly.fair - 1) ? lx : ly; out.push(B(`At that line: ${E(last(a.name))} ${P(lx.fair)}${lx.price != null ? ` (${C(lx.price)})` : ''}, ${E(last(b.name))} ${P(ly.fair)}${ly.price != null ? ` (${C(ly.price)})` : ''}. I’m riding with <b>${E(last(w.pl.name))}</b>.`), legCard(w)); }
    return out;
  }
  const TERMS = [[/\bev\b|expected value/, 'EV is what a bet makes on average. If I say 60% and it costs 50¢, you make about 10¢ per contract over the long run. Plus EV is the only thing worth playing.'], [/\bsgp\b/, 'SGP is a same-game parlay: 3 to 5 legs from one game, and every one has to hit.'], [/\bpra\b/, 'PRA is points + rebounds + assists added together.'], [/kelly/, 'Kelly tells you how big to bet from your edge. I use a quarter of it, because parlays swing hard.'], [/blowout/, 'When a team’s up 25 after three, starters go from about 7.6 fourth-quarter minutes to 2.7. That’s how good overs die.'], [/usage/, 'Usage is how many of a team’s shots, free throws and turnovers run through one guy. When a star sits, those go somewhere.'], [/anchor/, 'Anchor is my safest ticket style: legs that each hit about 70–94%.']];

  async function answer(q0) {
    const q = String(q0 || '').trim(), t = q.toLowerCase(); if (!q) return [];
    odd = null; const L = findLine(q), pl = findPlayers(q), G = findGames(q), ctxG = G.games[0] || (/(that|this) (game|one)|\bthey\b|\bit\b|\bthem\b/.test(t) ? STATE.games.get(mem.g) : null), n = (t.match(/\b([2-6])[- ]?(?:leg|man|pick)/) || [])[1];
    const pron = /\b(he|him|his|that guy|dude)\b/.test(t);
    if (/^(yo|hey|hi|sup|what'?s up|wassup|hello|whats good|what'?s good)\b[\s!.?]*(buddy|bro|homie|fam|man)?[\s!.?]*$/.test(t)) return [B(`${say('Yo, what’s good', 'What up, fam', 'Ayy, you’re back')}. ${todays().length ? `${todays().length} game${todays().length > 1 ? 's' : ''} on the board.` : ''} Ask me about a player, a line, a game, or tell me to build you a ticket.`)];
    if (/\b(thanks|thank you|thx|appreciate|good look)/.test(t)) return [B(say('Always, fam. 🤝', 'I got you.', 'That’s what I’m here for.'))];
    if (/who are you|are you (an? )?(ai|bot|real|claude)|how do you work|chatgpt/.test(t)) return [B('I’m the app’s own brain, not a person and not an AI chat service. I read ESPN, Kalshi, the injury reports and headlines from around the web, then answer from the numbers this app runs. Costs you nothing per message.')];
    if (/guarantee|can'?t lose|lock of the|free money|sure thing/.test(t)) { const r = await aBest(2, ctxG); return [B('Ain’t no such thing as a guarantee, and anybody selling you one is lying. Here’s the closest I got:'), ...r.slice(1)]; }
    if (/chas(e|ing)|lost (a lot|everything|all|too much)|down bad|broke|addict|can'?t stop/.test(t)) return [B('Aye, for real: if it stopped being fun, step back. No pick fixes a bad night. 1-800-GAMBLER is free and open 24/7. I’ll be here when you’re good.')];
    if (/^(why|how come|explain|break (it|that) down|say more|more)\b/.test(t) && !pl.length) {
      if (mem.ticket && mem.last === 'parlay') return VISION.whyTicket(mem.ticket.c).map((x) => B(E(x)));
      const l = mem.leg; if (l?.pl) { const a = VISION.anatomy(l.pl, l.stat, l.k); return [B(`On <b>${E(l.p.label)}</b>: ${a.length ? a.slice(0, 5).map((x) => `${E(x.t)} moves it ${U.signed(x.v * 100, 0)} points`).join('; ') + '.' : 'nothing special about tonight, it’s just his normal level against this price.'}`), B((l.pl.proj.notes || []).slice(0, 4).map((x) => E(x.t.replace(/\.$/, ''))).join('. ') || 'No minutes red flags on him.')]; }
    }
    if (/\bmy bets?\b|my (slip|tickets?|parlays?)/.test(t) && !/build|make/.test(t)) { mem.last = 'bets'; const S = MYB.summary(); return S.length ? [B(`You got ${S.length} open:`), ...S.slice(0, 5).map((b) => B(`<b>${E(b.t)}</b>: ${b.p == null ? 'waiting on the game' : `${P(b.p)} right now, you paid ${C(b.paid)}`}${b.sell ? ` <b class="neg">I’d sell. ${E(b.sell)}</b>` : ''}`))] : [B('No open bets. Hit the green + on any pick and I’ll keep an eye on it for you.')]; }
    if (/favou?rites?|my (saved|usual)/.test(t)) { mem.last = 'favs'; const F = FAVS.list().map(FAVS.analyse); return F.length ? F.map((o) => B(`<b>${E(o.f.n)} ${E(o.label.toLowerCase())}</b>: ${E(o.verdict.toLowerCase())}${o.p != null ? `, ${P(o.p)}` : ''}${o.price != null ? ` at ${C(o.price)}` : ''}. ${E(o.bullets[1]?.t || o.note || '')}`)) : [B('You haven’t saved any. Star a pick and I’ll run it every game.')]; }
    if (/how much (should|do|to)|bankroll|how many contracts|\bstake\b|bet size|unit size/.test(t) && !pl.length) { const b = COACH.bank(); return b ? [B(`You’re at <b>$${b.now.toFixed(0)}</b> with $${b.open.toFixed(2)} riding. My ceiling is 2% on a single, 1% on a parlay, 4% on one game and 8% a night. Every pick shows its own stake.`)] : [B('Tell me your bankroll first: My Bets, then Money. After that every pick shows a dollar amount. No edge means $0, and I mean it.')]; }
    if (/what('?s| is) working|which edges?|edge hunter|proven|what works/.test(t) && !pl.length) { const L = COACH.S.lab; return L ? [B(`I re-tested ${L.tested.ideas} ideas on ${L.games} games this morning. Still standing:`), ...L.rules.filter((r) => r.status === 'on' || r.status === 'passed').map((r) => B(`<b>${E(r.name)}</b>: ${U.signed(r.profit, 1)}¢ a contract over ${r.n} buys (likely range ${U.signed(r.lo, 1)}¢ to ${U.signed(r.hi, 1)}¢).`)), B('The full list, failures included, is in My Bets, Edges.')] : [B('This morning’s test results are still loading. Try me again in a minute.')]; }
    if (/am i (any )?good|report card|closing price|how am i doing|my results/.test(t) && !pl.length) { const g = COACH.grade(COACH.rows().B); return g.n ? [B(`${g.cheaper} of your ${g.n} graded bets were cheaper than the final price, worth ${U.signed(g.skill * 100, 1)}¢ a contract after fees.${g.n < 15 ? ' Too early to call it skill.' : ''}`)] : [B('Nothing graded yet. Once a game you bet on tips off, I compare your price with the final one.')]; }
    if (/how (accurate|good) are you|track record|receipts|your record|win rate|hit rate/.test(t) && !pl.length) { const R = VISION.record(), A = VISION.RECORD.risk.sgp.safe; return [B(`On ${VISION.RECORD.games} real games this season, my safe tickets hit <b>${A[3][1]}%</b> with 3 legs, <b>${A[4][1]}%</b> with 4, <b>${A[5][1]}%</b> with 5. When I say 75% on one leg, it lands about 75%.`), B(R.tickets ? `Live since you’ve had the app: ${R.won} of ${R.tickets} tickets, ${R.legHit} of ${R.legs} legs. I expected ${f1(R.exp)} tickets.` : 'Live record starts with the next game that tips while the app’s open. I log every ticket before tip so I can’t cheat.'), B(`Now the real talk: I checked myself against Kalshi’s actual pre-game prices on ${VISION.RECORD.price.props.toLocaleString('en-US')} props and Kalshi was sharper than me. So I only move off their price a little. Gaps under a penny lost money in testing, so I pass on those now. A penny or more came out a little ahead, 2 or more did best, but that’s a small sample and could still be luck.`)]; }
    if (/parlay|sgp|ticket|\bleg\b|legs/.test(t) && !(L.stat && L.k)) { mem.last = 'parlay'; return aParlay(n ? Math.min(5, Math.max(3, +n)) : null, ctxG, /safe|sure|hit rate|likely/.test(t) ? 'safe' : /long ?shot|lotto|lottery|crazy|moon/.test(t) ? 'long' : /bold|risky|value|pay|big|juicy/.test(t) ? 'bold' : /balanced|medium|middle/.test(t) ? 'balanced' : null); }
    if (pl.length >= 2 && /\bor\b|\bvs\.?\b|versus|better|between|compare/.test(t)) { mem.last = 'player'; return aCompare(pl[0], pl[1], L); }
    if (/injur|who'?s (out|hurt|playing|sitting)|out tonight|lineup|starting five/.test(t) && !pl.length) { mem.last = 'inj'; const r = aInjuries(ctxG); if (/lineup|starting/.test(t) && ctxG) { const f = (s) => SCOUT.get(ctxG[s].id)?.rota?.list.filter((x) => x.starts / x.n >= 0.5).slice(0, 5).map((x) => E(last(x.name))).join(', '); r.unshift(B(`Recent starters: ${E(ctxG.away.abbr)} ${f('away') || '—'}; ${E(ctxG.home.abbr)} ${f('home') || '—'}.`)); } return r; }
    if (!pl.length && odd) { const r = await aStranger(odd, L); if (r?.length) return r; }
    if (pl.length) { mem.last = 'player'; const r = await aPlayer(pl[0], L, q); if (r?.length) return r; }
    if (!pron && L.stat && !G.games.length) { const f = findPlayers(q, true); if (f.length) { mem.last = 'player'; return [B(`I’m guessing you mean ${E(f[0].name)}.`), ...(await aPlayer(f[0], L, q) || [])]; } }
    if ((pron || (L.stat && !G.games.length)) && mem.pl) { mem.last = 'player'; return aPlayer(mem.pl, L, q); }
    if (/\bfast\b|quick|hurry|limited|steal(s)? (of|right|tonight)|before (it|the line|they) (moves?|changes?)/.test(t) && !pl.length) {
      const F = VISION.fast(), R = FLASH.RECORD.all; return F.length ? [B(`Move quick on ${F.length > 1 ? 'these' : 'this one'}:`), ...F.slice(0, 4).map((l) => B(`<b>${E(l.pl.name)} ${l.k}+ ${MODEL.LABEL[l.stat]}</b> at ${C(l.price)}. His ${l.fast.lo.k}+ and ${l.fast.hi.k}+ lines say it’s worth ${C(l.fast.f)}. Don’t pay over ${C(l.fast.max)}.`)), B(`Heads up: these hit ${R.hit}% in testing at a ${R.ask}¢ average price, about a coin flip. The price is what pays, and it goes stale inside an hour.`)] : [B('Nothing mispriced right now. The cloud checks every line about once a minute before tip and I’ll holler when one slips.')];
    }
    if (/comeback|come back|rally|momentum|swing/.test(t)) {
      const live = (ctxG ? [ctxG] : STATE.list).filter((g) => g.state === 'in'); if (!live.length) return [B('Nobody’s playing right now. Once a game tips I watch every one for a turn, and I’ll holler early.')];
      const c = live.map((g) => ({ g, c: RADAR.gauge(g) })).filter((x) => x.c).sort((a, b) => b.c.up - a.c.up); return c.length ? c.slice(0, 3).map(({ g, c: x }) => B(`<b>${E(g[x.side].name)}</b> down ${x.D} (was ${x.max}): ${P(x.lead)} to take the lead, ${P(x.win)} to win.${x.why.length ? ' Seeing: ' + E(x.why.join('; ')) + '.' : ''}`)) : [B('Everything live is within a bucket or two. No comeback to call.')];
    }
    if (ctxG) {
      const g = ctxG; await warm(g); mem.g = g.id; mem.last = 'game'; const rec = INTEL.get(g.id);
      if (/rotation|minutes|bench|clos(e|ing)|coach/.test(t)) { const f = (s) => { const r = SCOUT.get(g[s].id)?.rota; return r ? B(`<b>${E(g[s].abbr)}</b>: ${f1(r.deep)} guys play 10+ min. ${r.list.slice(0, 6).map((x) => `${E(last(x.name))} ${Math.round(x.min)}`).join(', ')}. Closes with ${r.list.filter((x) => x.close >= r.n * 0.5).slice(0, 5).map((x) => E(last(x.name))).join(', ')}.${r.blow ? ` In blowouts starters got ${f1(r.blow.q4)} min in the fourth.` : ''}`) : null; }; const o = [f('away'), f('home')].filter(Boolean); if (o.length) return o; }
      if (/\btotal\b|over.?under|\bpace\b|high.?scoring/.test(t) && rec?.poss) { const F = VISION.factors(g).filter((x) => /pace|total/.test(x.k)); return [B(`Total’s sitting at <b>${f1(g.pre.total)}</b>. I got ${f1(rec.poss.poss)} possessions, league average is ${f1(rec.poss.lgPace)}.`), ...F.map((x) => B(`<b>${E(x.title)}.</b> ${E(x.game)} ${E(x.picks)}`))]; }
      if (/who (wins|you got|takes)|win\b|moneyline|spread|cover/.test(t)) { const fv = g.wp >= 0.5 ? 'home' : 'away', w = Math.max(g.wp, 1 - g.wp), k = g.kp != null ? (fv === 'home' ? g.kp : 1 - g.kp) : null; return [B(`I got the <b>${E(g[fv].name)}</b> at ${P(w)}${k != null ? `; Kalshi has them at ${P(k)}` : ''}. ${k != null && Math.abs(w - k) < 0.04 ? 'Market’s got this one right, so I’d rather play props.' : k != null ? `That’s a ${Math.round(Math.abs(w - k) * 100)}-point gap, worth a look.` : ''}`), B(E(VISION.script(g)))]; }
      if (/best|pick|play|lock|bet/.test(t)) return aBest(3, g);
      return aGame(g, q);
    }
    if (/best|picks?|plays?|locks?|who (you|do you) (like|got)|what (you|do you) (like|got)|bet on|money/.test(t)) { mem.last = 'best'; return aBest(4); }
    if (/score|games? (today|tonight|on)|slate|schedule|who'?s playing/.test(t)) { const T = todays(); return [B(T.map((g) => g.state === 'in' ? `${E(g.away.abbr)} ${g.away.score}–${g.home.score} ${E(g.home.abbr)} · ${E(U.periodShort(g.period))} ${E(U.fmtClock(g.clockSec))}` : `${E(g.away.abbr)} @ ${E(g.home.abbr)} · ${E(U.localTime(g.date))}`).join('<br>') || 'Nothing left on this date.')]; }
    if (/tv|national|christmas|prime ?time|big stage|spotlight/.test(t)) return [B('I checked two full seasons on that. On national TV, scoring drops about 5% because the opponents are better, and a guy’s own TV boost barely repeats. So I count his history, just at a small weight. Ask me about a player and I’ll show his split.')];
    if (/back.?to.?back|b2b|rest\b|tired/.test(t)) return [B('Measured it this season: guys who actually suit up on a back-to-back play their normal minutes. The danger is a late scratch, so check the report about 30 minutes before tip.')];
    for (const [re, x] of TERMS) if (re.test(t)) return [B(x)];
    if (/news|latest|headline|trade|rumou?r|hear/.test(t)) { const w = q.replace(/[^\w\s'-]/g, '').split(/\s+/).filter((x) => /^[A-Z]/.test(x) && !/^(What|Any|The|Is|News|Latest|Who|Tell|Give)$/.test(x)); const r = newsB(w.length ? [w.join(' '), ...w] : /trade|rumou?r/.test(t) ? ['trade', 'rumor'] : ['nba'], 5); return r.length ? r : [B('Wire’s quiet on that one.')]; }
    // someone not on the slate, or a topic from the web
    const cap = q.match(/\b[A-Z][\w'’.-]+(?:\s+[A-Z][\w'’.-]+)+/); if (cap) { const r = await aStranger(cap[0], L); if (r?.length) return r; }
    { const f = findPlayers(q, true); if (f.length) { const r = await aPlayer(f[0], L, q); if (r?.length) return [B(`I’m guessing you mean ${E(f[0].name)}.`), ...r]; } }
    const words = nm(q).split(' ').filter((w) => w.length > 4 && !/^(about|think|should|would|could|there|which|where|tonight|today|going|really|gonna|please)$/.test(w)); const N = words.length ? CLOUD.news(words, 4) : [];
    if (N.length) return [B('I don’t have my own number on that, but here’s what’s out there:', { news: N })];
    return [B(`${say('You lost me', 'Not sure I caught that')}. Try me like this: “Kessler double double?”, “build me a 4 leg for the Lakers”, “who’s out tonight?”, “Curry or Murray for threes?”`)];
  }
  function chips() {
    const o = [], F = FAVS.list()[0], g = STATE.games.get(mem.g) || todays()[0]; if (mem.leg?.pl && mem.last !== 'why') o.push('Why?');
    if (F && !mem.pl) o.push(F.stat === 'dd' ? `${last(F.n)} double-double?` : `${last(F.n)} ${F.k}+ ${MODEL.SHORT[F.stat] === '3PM' ? 'threes' : MODEL.LABEL[F.stat]}?`);
    if (g) o.push(`${g.home.name} game`, `4 leg for the ${g.home.name}`); if (STATE.list.some((x) => x.state === 'in')) o.push('Any comebacks?'); o.push('Best picks tonight', 'Who’s out tonight?', 'Safest parlay', 'How accurate are you?'); return [...new Set(o)].slice(0, 7);
  }
  return { answer, chips, mem, findPlayers, findGames, findLine };
})();
