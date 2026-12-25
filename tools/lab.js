// The edge hunter. Every morning, after tools/price-history.js: replays the season with the app's own model, tests every idea against
// the prices a buyer would really have paid (Robinhood's fees included), and publishes lab.json (`lab` branch) for the app.
// An idea is promoted only if it earns money in both halves of the season AND clears a bar that rises with the number of ideas tried.
// An edge the app already uses is paused as soon as its own recent record turns bad. Also publishes per-game results (`results` branch).
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const HIST = process.env.HIST_DIR || '/tmp/hist-history', CACHE = process.env.LAB_CACHE || '/tmp/lab-cache', OUT = process.env.LAB_OUT || '/tmp/lab-out';
const SE = +process.env.SEASON || 2027, SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba', WEB = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba';
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', ...a);
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f + '.js'), 'utf8');
const M = ['util', 'teams', 'tv', 'net', 'espn', 'rh', 'kalshi', 'model', 'flash', 'intel', 'scout', 'picks'];
const mem = {}, A = new Function('localStorage', 'document', 'navigator', 'location', 'window', "const STATE={todayKey:'',dateKey:'',dates:[],games:new Map(),list:[],box:new Map(),statAt:new Map(),pbp:new Map(),standings:null}, CLOUD={odds:()=>[],injury:()=>null,news:()=>[],opened:()=>null}, COACH={on:()=>true};\n" + M.map(src).join('\n') + '\nreturn { U, TEAMS, TV, ESPN, MODEL, FLASH, INTEL, PICKS };')(
  { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } }, { hidden: false, addEventListener() { } }, {}, { protocol: 'https:', hash: '', hostname: 'x', search: '' }, {});
const { U, TEAMS, ESPN, MODEL, FLASH, INTEL } = A;
const json = async (u) => { for (let k = 0; k < 3; k++) { try { const r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': 'nba-feed' }, signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch { /* again */ } await new Promise((z) => setTimeout(z, 800 * (k + 1))); } return null; };
const each = async (L, n, f) => { const q = [...L]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await f(q.shift()); })); };
const rd = (f) => { try { return JSON.parse(fs.readFileSync(CACHE + '/' + f)); } catch { return null; } }, wr = (f, j) => fs.writeFileSync(CACHE + '/' + f, JSON.stringify(j));

// ---------- the season so far ----------
async function season() {
  for (const d of ['sum', 'log']) fs.mkdirSync(CACHE + '/' + d, { recursive: true });
  const days = []; for (let k = `${SE - 1}1019`; k <= U.etDateKey(); k = U.addDaysKey(k, 1)) days.push(k); const G = [];
  await each(days, 5, async (k) => {
    let L = rd('day' + k + '.json'); if (!L) { const j = await json(`${SITE}/scoreboard?dates=${k}&limit=50`); if (!j) return; L = (j.events || []).filter((e) => e.season?.type !== 1).map((e) => { const c = e.competitions[0]; return { id: e.id, date: Date.parse(e.date), fin: !!e.status?.type?.completed, tv: (c.broadcasts || []).flatMap((b) => b.names || []) }; }); if (L.every((g) => g.fin) && k < U.addDaysKey(U.etDateKey(), -1)) wr('day' + k + '.json', L); }
    G.push(...L.filter((g) => g.fin));
  });
  await each(G, 6, async (g) => {
    if (fs.existsSync(`${CACHE}/sum/${g.id}.json`)) return; const j = await json(`${SITE}/summary?event=${g.id}`); if (!j?.boxscore?.players) return;
    wr(`sum/${g.id}.json`, { header: j.header, boxscore: j.boxscore, pickcenter: (j.pickcenter || []).slice(0, 1) });
  });
  const S = G.map((g) => ({ ...g, j: rd(`sum/${g.id}.json`) })).filter((g) => g.j).sort((a, b) => a.date - b.date);
  // two seasons of game logs for everyone who played; last season never changes, this season is refetched after a new game
  const lastG = new Map(); for (const g of S) for (const t of g.j.boxscore.players || []) for (const s of t.statistics || []) for (const a of s.athletes || []) if (!a.didNotPlay && a.athlete?.id) lastG.set(a.athlete.id, g.date);
  const P = new Map();
  await each([...lastG], 6, async ([id, at]) => {
    const out = []; for (const s of [SE, SE - 1]) { const f = `log/${id}_${s}.json`; let c = rd(f); if (!c || (s === SE && c.at < at)) { const j = await json(`${WEB}/athletes/${id}/gamelog?season=${s}`); if (j) { c = { at, r: ESPN.parseGamelog(j, s) }; wr(f, c); } } if (c) out.push(...c.r); }
    P.set(id, out.sort((a, b) => b.date - a.date));
  });
  return { S, P };
}

// ---------- replay: what the model would have said before each game, from earlier games only ----------
const nn = (s) => String(s || '').normalize('NFKD').toUpperCase().replace(/[^A-Z]/g, ''), key = (n) => { const w = String(n).replace(/\b(Jr|Sr|II|III|IV)\b\.?/g, '').trim().split(/\s+/); return nn(w[0]).slice(0, 1) + nn(w.slice(1).join('')); };
const grp = (p) => INTEL.posGroup(p || '') || 'F';
function replay(S, P) {
  const T = {}, tm = (i) => T[i] || (T[i] = { gp: 0, pf: 0, pa: 0, poss: 0, last: 0, players: new Map() }), lg = { gp: 0, pts: 0, poss: 0 }, G = new Map();
  const big = new Set(S.filter((g) => g.tv.some((n) => /^(ABC|ESPN|NBC|Prime Video|Peacock)$/.test(n))).map((g) => g.id)); let drift = null, dAt = 0;
  for (const { id, j } of S) {
    const c = j.header.competitions[0], H = c.competitors.find((x) => x.homeAway === 'home'), W = c.competitors.find((x) => x.homeAway === 'away'), date = Date.parse(c.date), s = ESPN.parseSummary({ ...j, injuries: [], lastFiveGames: [] }, null);
    const hid = H.team.id, aid = W.team.id, hc = TEAMS.toCode(H.team.abbreviation), ac = TEAMS.toCode(W.team.abbreviation), pc = (j.pickcenter || [])[0], od = pc ? ESPN.parseOdds(pc, { code: hc }, { code: ac }) : null, spread = od?.spreadHome ?? 2, total = od?.total || 230;
    if (date - dAt > 864e5) { drift = MODEL.driftOf([...P.values()].map((l) => l.filter((r) => r.date < date - 3600e3)), SE); dAt = date; }
    const box = s.box.filter((p) => p.min > 0), played = new Set(box.map((p) => p.espnId)), poss = (() => { let f = 0, or = 0; for (const p of box) f += p.fga + 0.44 * p.fta + p.tov; for (const t of j.boxscore.teams || []) for (const x of t.statistics || []) if (x.name === 'offensiveRebounds') or += +x.displayValue; return (f - or) / 2; })();
    const lgp = lg.gp ? lg.poss / lg.gp : 100, lgpts = lg.gp ? lg.pts / lg.gp : 114, tk = (i) => { const t = tm(i), k = 6; return { pace: (t.poss + k * lgp) / (t.gp + k), pf: (t.pf + k * lgpts) / (t.gp + k), pa: (t.pa + k * lgpts) / (t.gp + k), t }; }, mh = tk(hid), ma = tk(aid), gp = mh.pace * ma.pace / lgp, out = new Map();
    for (const p of box) {
      const home = p.teamId === hid, me = home ? mh : ma, op = home ? ma : mh, L = (P.get(p.espnId) || []).filter((r) => r.date < date - 3600e3); if (L.filter((r) => r.min >= 4).length < 8) continue;
      const spT = home ? spread : -spread, imp = (total + spT) / 2, ctx = { season: SE, gameDate: date, teamRest: me.t.last ? (date - me.t.last) / 864e5 : null, grp: grp(p.pos), opp: home ? ac : hc, home, drift, paceF: U.clamp(gp / me.pace, 0.9, 1.1), defF: U.clamp((op.pa / op.pace) / (lgpts / lgp), 0.9, 1.1), marketF: od ? U.clamp(imp / me.pf, 0.85, 1.15) : null, spreadTeam: spT, teamAvgPts: me.pf };
      if (me.t.last && date - me.t.last < 30 * 3600e3) ctx.fat = { minF: 0.965, effF: 0.98, flags: ['b2b'] }; if (big.has(id)) ctx.big = big;
      ctx.outMates = []; for (const [i, x] of me.t.players) if (i !== p.espnId && !played.has(i) && x.n >= 3 && x.min / x.n >= 14) ctx.outMates.push({ name: i, grp: x.g, espnId: i, w: 1, mn: x.min / x.n, logs: (P.get(i) || []).filter((r) => r.date < date - 3600e3) });
      ctx.outMates.sort((a, b) => b.mn - a.mn); ctx.outMates.length = Math.min(6, ctx.outMates.length);
      const pr = MODEL.projectPlayer(L, ctx); if (!pr || pr.minProj < 16) continue; let out0 = 0; for (const [i, x] of (home ? ma : mh).t.players) if (!played.has(i) && x.n >= 4 && x.min / x.n >= 18 && x.lastG === (home ? ma : mh).t.gp) out0 += x.min / x.n;
      const cur = L.filter((r) => r.season === SE && r.min >= 4); out.set((home ? hc : ac) + key(p.name), { p, pr, start: !!p.starter, fresh: pr.usage?.fresh?.min || 0, oppOut: out0, home, b2b: !!ctx.fat, rate: (st, k) => { const a = cur.slice(0, 10); return a.length >= 5 ? [a.filter((r) => MODEL.statVal(r, st) >= k).length / a.length, cur.filter((r) => MODEL.statVal(r, st) >= k).length / cur.length] : null; } });
    }
    const code = U.kalshiDateCode(U.etDateKey(new Date(date))) + ac + hc, et = new Date(date).toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hour12: false }).split(':');
    const g = { id, date, code, tip: +et[0] % 24 + +et[1] / 60, total, spread, P: out, tv: big.has(id) }; G.set(code, g); G.set(code.slice(0, 7) + hc + ac, g);
    for (const [me, op, x, y] of [[hid, aid, H, W], [aid, hid, W, H]]) { const t = tm(me); t.gp++; t.pf += +x.score; t.pa += +y.score; t.poss += poss; t.last = date; for (const p of box) if (p.teamId === me) { for (const q in T) if (q !== me) T[q].players.delete(p.espnId); const z = t.players.get(p.espnId) || { n: 0, min: 0, lastG: 0, g: grp(p.pos) }; z.n++; z.min += p.min; z.lastG = t.gp; t.players.set(p.espnId, z); } }
    lg.gp++; lg.pts += (+H.score + +W.score) / 2; lg.poss += poss;
  }
  return G;
}

// ---------- scoring ----------
const fee = (a) => U.fee(a);
/** B: [{g, d, a: price paid, o: won, c: last middle price of that side}] → record, clustered by game */
function rate(B, cut, now) {
  const n = B.length; if (!n) return { n: 0 }; const v = B.map((b) => b.o - b.a - fee(b.a)), m = U.mean(v), by = new Map(); B.forEach((b, i) => by.set(b.g, (by.get(b.g) || 0) + v[i] - m));
  const se = Math.sqrt([...by.values()].reduce((a, x) => a + x * x, 0)) / n, part = (f) => { const L = v.filter((_, i) => f(B[i])); return L.length ? +(U.mean(L) * 100).toFixed(1) : null; }, r1 = (x) => +(x * 100).toFixed(1);
  return { n, games: by.size, hit: Math.round(U.mean(B.map((b) => b.o)) * 100), ask: Math.round(U.mean(B.map((b) => b.a)) * 100), profit: r1(m), lo: r1(m - 1.645 * se), hi: r1(m + 1.645 * se), t: se ? +(m / se).toFixed(2) : 0, halves: [part((b) => b.d < cut), part((b) => b.d >= cut)], close: r1(U.mean(B.map((b) => b.c - b.a - fee(b.a)))), move: r1(U.mean(B.map((b) => b.c - b.a))), recent: { n: B.filter((b) => b.d > now - 30 * 864e5).length, profit: part((b) => b.d > now - 30 * 864e5) } };
}
const zBar = (N) => { let lo = 1.6, hi = 6; const q = 0.05 / Math.max(1, N), tail = (z) => { const t = 1 / (1 + 0.2316419 * z), d = 0.3989423 * Math.exp(-z * z / 2); return d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); }; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; tail(m) > q ? (lo = m) : (hi = m); } return hi; };
const HOURS = (h) => { const L = []; for (const x of h.split(',')) { const [t, b, a] = x.split(':').map(Number); L.push([t, b / 100, a / 100]); } return L; };
const ST = { KXNBAPTS: 'pts', KXNBAREB: 'reb', KXNBAAST: 'ast', KXNBA3PT: 'fg3m', KXNBASTL: 'stl', KXNBABLK: 'blk' }, LAB = { pts: 'points', reb: 'rebounds', ast: 'assists', fg3m: 'threes', stl: 'steals', blk: 'blocks' };

function run(G, prices, lines) {
  const bets = new Map(), add = (id, b) => (bets.get(id) || bets.set(id, []).get(id)).push(b), used = new Set(), results = {}; let nP = 0, nL = 0;
  const looksOf = (g, h) => { const L = HOURS(h).filter((q) => q[0] <= g.tip + 0.01 && g.tip - q[0] <= 12 && q[1] > 0 && q[2] < 1 && q[2] > q[1] && q[2] - q[1] <= 0.1 + 1e-9); return L; };
  // props: overs only
  const lad = new Map();
  for (const [t, , w, h] of prices) {
    const a = t.split('-'), st = ST[a[0]], g = G.get(a[1]); (results[a[1]] || (results[a[1]] = {}))[t] = w; if (!st || !g || a.length < 4) continue;
    const m = a[2].match(/^([A-Z]{3})(.*?)(\d*)$/), k = +a[3], x = m && g.P.get(m[1] + m[2]); const L = looksOf(g, h); if (!L.length) continue; nP++; used.add(g.id);
    const c = (L[L.length - 1][1] + L[L.length - 1][2]) / 2, q = x ? MODEL.propAtLeast(x.pr, st, k) : null, r = x ? x.rate(st, k) : null;
    const o = { t, g, st, k, w, L, c, x, q, r }, lk = a[1] + a[2] + st; (lad.get(lk) || lad.set(lk, []).get(lk)).push(o);
    const first = (id, f) => { for (let i = 0; i < L.length; i++) { const [H, b, s] = L[i]; if (s >= 0.03 && s <= 0.96 && f(s, g.tip - H, b, i)) { add(id, { g: g.id, d: g.date, a: s, o: w, c }); return; } } };
    const late = (h0) => h0 <= 3.1, any = L[(U.hash(t).toString().split('').reduce((z, y) => z * 31 + y.charCodeAt(0) | 0, 7) >>> 0) % L.length]; // one random look per contract for the leak table
    { const [H, b, s] = any; if (s >= 0.03 && s <= 0.97) { const B = { g: g.id, d: g.date, a: s, o: w, c }; add('leak:st:' + st, B); add('leak:ask:' + (s < 0.15 ? '0' : s < 0.3 ? '15' : s < 0.5 ? '30' : s < 0.7 ? '50' : s < 0.85 ? '70' : '85'), B); add('leak:sp:' + (s - b < 0.011 ? 'tight' : s - b < 0.051 ? 'mid' : 'wide'), B); if (x) add('leak:role:' + (x.start ? 'starter' : 'bench'), B); } }
    if (!x) continue; const pa = st === 'pts' || st === 'ast';
    const up = pa && x.fresh >= A.PICKS.NMU.min && x.pr.minProj >= A.PICKS.NMU.proj, ev = (s, h0, b) => (s - b > 0.1 + 1e-9 ? -1 : A.PICKS.tested(q, (b + s) / 2, h0, false, up ? { min: x.fresh } : null) - s - fee(s)), main = st !== 'stl' && st !== 'blk';
    first('nmu', (s, h0, b) => up && ev(s, h0, b) >= 0.01); first('nmu-late', (s, h0, b) => up && late(h0) && ev(s, h0, b) >= 0.01); // the app's own rule and bar
    first('calm', (s, h0, b) => main && !up && !late(h0) && ev(s, h0, b) >= 0.02); first('calm-thin', (s, h0, b) => main && !up && ev(s, h0, b) >= 0.01 && ev(s, h0, b) < 0.02); first('calm-late', (s, h0, b) => main && !up && late(h0) && ev(s, h0, b) >= 0.02);
    first('nmu-reb', (s, h0) => late(h0) && st === 'reb' && x.start && x.fresh >= 25 && q - s > 0.05);
    first('nmu-3', (s, h0) => late(h0) && st === 'fg3m' && x.start && x.fresh >= 25 && q - s > 0.05);
    first('nmu-35', (s, h0) => late(h0) && x.fresh >= 35 && q - s > 0.05);
    first('gap8', (s, h0) => q - s > 0.08); first('gap12', (s) => q - s > 0.12); first('gap16', (s) => q - s > 0.16);
    first('opp-out', (s, h0) => late(h0) && x.oppOut >= 25 && q - s > 0.05); first('b2b-fade', (s, h0) => !x.b2b && x.start && q - s > 0.05 && h0 >= 6);
    if (r) { first('steady', (s) => s >= 0.7 && s <= 0.94 && x.start && r[0] >= 0.7 && r[1] >= 0.65 && st !== 'stl' && st !== 'blk'); first('hot', (s) => r[0] - r[1] >= 0.2 && r[0] > s); first('cold', (s) => r[1] - r[0] >= 0.2 && r[1] > s); first('form', (s) => r[0] - s >= 0.15 && r[1] - s >= 0.15); }
    first('tv-star', (s) => g.tv && x.start && x.pr.minProj >= 33 && pa); first('shootout', (s) => g.total >= 240 && x.start && pa); first('close-game', (s) => Math.abs(g.spread) <= 3 && x.start && pa);
    first('drift-up', (s, h0, b, i) => i > 0 && (b + s) / 2 - (L[0][1] + L[0][2]) / 2 >= 0.04); first('drift-down', (s, h0, b, i) => i > 0 && (L[0][1] + L[0][2]) / 2 - (b + s) / 2 >= 0.04);
    for (const s0 of ['pts', 'reb', 'ast', 'fg3m', 'stl', 'blk']) if (st === s0) for (const [lo, hi] of [[0.05, 0.3], [0.3, 0.6], [0.6, 0.85], [0.85, 0.96]]) { first(`p:${s0}:${lo}:e`, (s, h0) => h0 >= 6 && s > lo && s <= hi); first(`p:${s0}:${lo}:l`, (s, h0) => late(h0) && s > lo && s <= hi); }
  }
  // fast picks: the app's own ladder rule, hour by hour
  for (const L of lad.values()) {
    if (L.length < 3 || /^(stl|blk)$/.test(L[0].st)) continue; const seen = new Set(), hs = [...new Set(L.flatMap((o) => o.L.map((q) => q[0])))].sort((a, b) => a - b);
    for (const H of hs) for (const f of FLASH.ladder(L.map((o) => { const q = o.L.find((y) => y[0] === H); return q ? { id: o.t, k: o.k, bid: q[1], ask: q[2], buy: q[2] } : null; }).filter(Boolean).sort((a, b) => a.k - b.k), 0.01)) { if (seen.has(f.id)) continue; seen.add(f.id); const o = L.find((y) => y.t === f.id), B = { g: o.g.id, d: o.g.date, a: f.ask, o: o.w, c: o.c }; add('fast', B); if (f.v > FLASH.MIN) add('fast-hot', B); else add('fast-thin', B); }
  }
  // the app's parlay recipe: steady starters, 70-94% likely, one per player, best value against their price
  const { PICKS } = A, byG = new Map(); for (const L of lad.values()) for (const o of L) if (o.x && o.r && o.x.start && o.r[0] >= 0.7 && o.r[1] >= 0.65 && o.st !== 'stl' && o.st !== 'blk') (byG.get(o.g.id) || byG.set(o.g.id, []).get(o.g.id)).push(o);
  for (const L of byG.values()) for (const [id, n, lo, hi] of [['tix', 4, 1.5, 7.5], ['tix-early', 4, 7.5, 12], ['tix-late', 4, -1, 1.5], ['tix3', 3, 1.5, 7.5], ['tix5', 5, 1.5, 7.5]]) {
    const g = L[0].g, H = [...new Set(L.flatMap((o) => o.L.map((q) => q[0])))].filter((h) => g.tip - h >= lo && g.tip - h < hi).sort((a, b) => a - b);
    for (const h of H) {
      const C = L.map((o) => { const q = o.L.find((y) => y[0] === h); if (!q) return null; const mid = (q[1] + q[2]) / 2, p = PICKS.tested(o.q, mid, g.tip - h, false); return p >= 0.7 && p <= 0.94 ? { o, a: q[2], w: Math.log(p / (q[2] + fee(q[2]))) } : null; }).filter(Boolean).sort((a, b) => b.w - a.w), T = [];
      for (const c of C) { if (T.length === n) break; if (!T.some((x) => x.o.x === c.o.x)) T.push(c); }
      if (T.length < n) continue; add(id, { g: g.id, d: g.date, a: T.reduce((a, c) => a * c.a, 1), o: T.every((c) => c.o.w) ? 1 : 0, c: T.reduce((a, c) => a * c.o.c, 1) }); break;
    }
  }
  // every other bet type, both sides
  for (const [t, , w, h] of lines) {
    const a = t.split('-'), g = G.get(a[1]); (results[a[1]] || (results[a[1]] = {}))[t] = w; if (!g || ST[a[0]]) continue; const L = looksOf(g, h); if (!L.length) continue; nL++; const z = L[L.length - 1], c = (z[1] + z[2]) / 2;
    for (const yes of [1, 0]) for (const [w0, when] of [['e', (h0) => h0 >= 6], ['l', (h0) => h0 <= 3.1]]) for (const [lo, hi] of [[0.05, 0.35], [0.35, 0.65], [0.65, 0.95]]) { const q = L.find(([H, b, s]) => { const p = yes ? s : 1 - b; return when(g.tip - H) && p > lo && p <= hi; }); if (q) add(`l:${a[0].slice(5)}:${yes ? 'y' : 'n'}:${lo}:${w0}`, { g: g.id, d: g.date, a: yes ? q[2] : 1 - q[1], o: yes ? w : 1 - w, c: yes ? c : 1 - c }); }
  }
  return { bets, results, nP, nL, games: used.size };
}

// ---------- plain-English names ----------
const NAME = { 'fast-thin': ['Thin fast picks', 'A line 1–2¢ below what the lines around it say'], tix: ['Best parlay per game', 'The app’s 4-leg recipe, bought two to seven hours before tip at the price of its legs multiplied'], 'tix-early': ['Best parlay, early', 'The same recipe seven or more hours before tip'], 'tix-late': ['Best parlay, last 90 minutes', 'The same recipe close to tip'], tix3: ['3-leg version', 'Same recipe with three legs'], tix5: ['5-leg version', 'Same recipe with five legs'], nmu: ['Next man up', 'Points and assists of a starter when 25+ regular minutes just went missing on his team, bought in the last three hours'], fast: ['All fast picks', 'Every line priced below what the lines around it say'], 'fast-hot': ['Fast picks', 'A line priced 2¢+ below what the lines around it say, after fees'], steady: ['Steady favorites', 'Starters who clear the line 70%+ of the time, asked at 70–94¢'],
  'nmu-late': ['Next man up, last 3 hours', 'The same rule bought inside three hours of tip'], calm: ['Our number 2¢ higher, early', 'Any other prop where the real chance beats the cost by 2¢ or more, bought over three hours before tip'], 'calm-thin': ['Our number 1–2¢ higher', 'Ordinary gaps of 1–2¢, any time'], 'calm-late': ['Our number 2¢ higher, late', 'The same 2¢ gap inside three hours of tip'], 'nmu-reb': ['Next man up, rebounds', 'Same rule on rebounds'], 'nmu-3': ['Next man up, threes', 'Same rule on threes'], 'nmu-35': ['Two starters out', 'Any stat when 35+ minutes went missing'], gap8: ['Our number 8¢ higher', 'Our model 8¢+ above the ask'], gap12: ['Our number 12¢ higher', 'Our model 12¢+ above the ask'], gap16: ['Our number 16¢ higher', 'Our model 16¢+ above the ask'], 'opp-out': ['Opponent short-handed', '25+ opposing minutes just went missing'], 'b2b-fade': ['Rested starters early', 'Our number 5¢+ above the ask, six hours or more before tip'],
  hot: ['Hot hands', 'Last 10 well above his season'], cold: ['Bounce-backs', 'Last 10 well below his season'], form: ['Clears it often', 'Last 10 and season both 15 points above the price'], 'tv-star': ['Stars on national TV', 'Points and assists of 33+ minute starters on national TV'], shootout: ['High totals', 'Starters’ points and assists when the total is 240+'], 'close-game': ['Close spreads', 'Starters’ points and assists when the spread is 3 or less'], 'drift-up': ['Following buyers', 'Price already up 4¢+'], 'drift-down': ['Buying the dip', 'Price already down 4¢+'] };
const SER = { GAME: 'game winner', SPREAD: 'spread', TOTAL: 'game total', TEAMTOTAL: 'team total', '1Q': 'Q1', '2Q': 'Q2', '3Q': 'Q3', '4Q': 'Q4', '1H': 'first half', '2H': 'second half', '1HWINNER': 'first-half winner', '2HWINNER': 'second-half winner', '1QWINNER': 'Q1 winner', WINMARGIN: 'winning margin', OT: 'overtime', '3D': 'triple-double', '2D': 'double-double', PRA: 'points+rebounds+assists', PR: 'points+rebounds', PA: 'points+assists', RA: 'rebounds+assists' };
const serName = (s) => SER[s] || s.replace(/^(\dQ|\dH)(SPREAD|TOTAL|TEAMTOTAL|WINNER)$/, (_, p, k) => `${SER[p] || p} ${{ SPREAD: 'spread', TOTAL: 'total', TEAMTOTAL: 'team total', WINNER: 'winner' }[k]}`);
const nameOf = (id) => { if (NAME[id]) return NAME[id]; const [k, s, x, y, z] = id.split(':'); if (k === 'p') return [`${LAB[s][0].toUpperCase() + LAB[s].slice(1)} overs at ${{ 0.05: '5–30¢', 0.3: '30–60¢', 0.6: '60–85¢', 0.85: '85–96¢' }[x]}`, y === 'e' ? 'Bought six or more hours early' : 'Bought in the last three hours']; const S = serName(s); return [`${S[0].toUpperCase() + S.slice(1)}, ${x === 'y' ? 'Yes' : 'No'} at ${{ 0.05: '5–35¢', 0.35: '35–65¢', 0.65: '65–95¢' }[y]}`, z === 'e' ? 'Bought six or more hours early' : 'Bought in the last three hours']; };
const APP = new Set(['nmu', 'fast-hot', 'tix', 'calm']);

function verdicts(R, S) {
  const D = S.map((g) => g.date), cut = D[Math.floor(D.length / 2)], now = D[D.length - 1], ids = [...R.bets.keys()].filter((k) => !k.startsWith('leak:')), N = ids.filter((k) => R.bets.get(k).length >= 100).length, bar = zBar(N), out = [];
  for (const id of ids) {
    const r = rate(R.bets.get(id), cut, now), [name, what] = nameOf(id), both = r.halves[0] > 0 && r.halves[1] > 0; if (r.n < 40 && !APP.has(id)) continue; let status;
    if (APP.has(id)) status = r.n >= 60 && (r.profit <= 0 || (r.recent.n >= 60 && r.recent.profit < -3)) ? 'paused' : 'on'; // in use since it passed its first test; stops as soon as its own record turns
    else status = r.n >= 150 && r.games >= 60 && both && r.t >= bar && r.close > -1 ? 'passed' : r.profit > 0 && both && r.t >= 1 ? 'watch' : 'failed';
    out.push({ id, name, what, ...r, status, app: APP.has(id) ? 1 : 0 });
  }
  const leaks = {}; for (const [k, B] of R.bets) if (k.startsWith('leak:')) { const r = rate(B, cut, now); leaks[k.slice(5)] = { n: r.n, profit: r.profit, per: Math.round(U.sum(B.map((b) => b.o - b.a - fee(b.a))) / U.sum(B.map((b) => b.a + fee(b.a))) * 100), halves: r.halves }; }
  const by = { on: 0, paused: 0, passed: 1, watch: 2, failed: 3 }; out.sort((a, b) => by[a.status] - by[b.status] || b.t - a.t);
  return { v: 1, at: Date.now(), games: S.length, tested: { props: R.nP, lines: R.nL, ideas: N, bar: +bar.toFixed(2) }, counts: out.reduce((a, x) => (a[x.status] = (a[x.status] || 0) + 1, a), {}), rules: [...out.filter((x) => x.status !== 'failed').slice(0, 30), ...out.filter((x) => x.status === 'failed' && NAME[x.id]), ...out.filter((x) => x.status === 'failed' && !NAME[x.id]).sort((a, b) => a.profit * Math.sqrt(a.n) - b.profit * Math.sqrt(b.n)).slice(0, 10)], leaks };
}
function publish(branch, files) {
  const dir = OUT + '/' + branch; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); for (const f in files) fs.writeFileSync(dir + '/' + f, JSON.stringify(files[f]));
  if (!process.env.GITHUB_TOKEN || !process.env.GITHUB_REPOSITORY) return; const sh = (c) => execSync(c, { cwd: dir, stdio: 'pipe' }); sh('git init -q -b ' + branch); sh('git config user.name edge-hunter'); sh('git config user.email actions@users.noreply.github.com'); sh('git add -A'); sh('git commit -q -m ' + branch);
  try { sh(`git push -q -f https://x-access-token:${process.env.GITHUB_TOKEN}@github.com/${process.env.GITHUB_REPOSITORY}.git ${branch}`); log('published', branch); } catch (e) { log('push failed', String(e.message).replace(/x-access-token:[^@]+@/g, '').slice(0, 200)); process.exitCode = 1; }
}
(async () => {
  const prices = JSON.parse(fs.readFileSync(HIST + '/prices.json')).rows; let lines = []; try { lines = JSON.parse(fs.readFileSync(HIST + '/lines.json')).rows; } catch { log('no lines file'); }
  const { S, P } = await season(); log('games', S.length, 'players', P.size); if (S.length < 50) throw new Error('too few games');
  const G = replay(S, P); log('replayed'); const R = run(G, prices, lines), V = verdicts(R, S); log('props', R.nP, 'lines', R.nL, 'games with prices', R.games, JSON.stringify(V.counts), 'ideas', V.tested.ideas, 'bar', V.tested.bar);
  for (const x of V.rules.slice(0, 24)) log(x.status.padEnd(7), x.name.padEnd(44), 'n', x.n, 'hit', x.hit, 'ask', x.ask, U.signed(x.profit, 1), 't', x.t, x.halves.join('/'), 'close', x.close, 'last30', JSON.stringify(x.recent));
  const cut = U.kalshiDateCode(U.addDaysKey(U.etDateKey(), -21)), keep = {}, MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], ord = (c) => c.slice(0, 2) + String(MON.indexOf(c.slice(2, 5)) + 10) + c.slice(5, 7);
  for (const c in R.results) if (ord(c) >= ord(cut)) keep[c + '.json'] = R.results[c];
  publish('lab', { 'lab.json': V }); publish('results', keep); log('result files', Object.keys(keep).length);
})().catch((e) => { console.log('lab failed:', e.stack); process.exit(1); });
