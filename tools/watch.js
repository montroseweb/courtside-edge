// The cloud watcher: finds fast picks in every Kalshi snapshot and follows live games for comebacks, using the app's own code
// (src/flash.js, src/radar.js, src/model.js), then sends phone notifications. Runs inside tools/kalshi-snapshot.js.
const fs = require('fs'), path = require('path'), PUSH = require('./push.js');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f + '.js'), 'utf8');
function engine() {
  const fired = [], STATE = { list: [], loaded: true, box: new Map() };
  const X = new Function('STATE', 'VIEWS', 'CLOUD', 'NET', 'PARLAY', 'VISION', 'KALSHI', 'localStorage', 'navigator', ['util', 'teams', 'tv', 'espn', 'rh', 'model', 'flash', 'radar'].map(src).join('\n') + '\nreturn { U, TEAMS, ESPN, MODEL, FLASH, RADAR, RH };')(
    STATE, { alert: (x) => fired.push(x) }, { odds: () => [] }, {}, {}, { last: (n) => n }, {}, undefined, {});
  return { ...X, STATE, fired };
}
const HOST = ['https://site.api.espn.com', 'https://site.web.api.espn.com'], P = '/apis/site/v2/sports/basketball/nba';
async function espn(p) { for (const h of HOST) { try { const r = await fetch(h + P + p, { headers: { accept: 'application/json', 'user-agent': 'nba-feed' }, signal: AbortSignal.timeout(9000) }); if (r.ok) return await r.json(); } catch { /* next host */ } } return null; }

function create(secret, before) {
  const E = engine(), { U, ESPN, MODEL, FLASH, RADAR, RH, STATE } = E, S = { games: new Map(), hurt: null, hurtAt: 0, look: new Map(), day: '', sent: new Set(), n: 0 };
  let to = PUSH.phones(secret); const log = [];
  if (before?.sentDay === U.etDateKey()) { S.day = before.sentDay; S.sent = new Set(before.sent || []); S.n = S.sent.size; }
  for (const x of before?.flash || []) S.look.set(x.t, { n: 1, since: x.s }); // a new run keeps the clock of picks that are still open
  const known = new Set(before?.pk || []);
  async function push(id, msg, ttl) {
    const d = U.etDateKey(); if (d !== S.day) { S.day = d; S.sent.clear(); S.n = 0; }
    if (S.sent.has(id) || S.n >= 25) return false; S.sent.add(id); S.n++; log.push(msg.title);
    for (const p of [...to]) { const s = await PUSH.send(p, msg, ttl); if (s === 404 || s === 410) to = to.filter((x) => x !== p); else if (s < 200 || s > 299) console.log('push status', s); }
    return true;
  }
  /** games around now, with their Kalshi codes */
  async function games() {
    const k = U.etDateKey(), R = await Promise.all([U.addDaysKey(k, -1), k, U.addDaysKey(k, 1)].map((d) => espn(`/scoreboard?dates=${d}&limit=50`))); if (!R.some(Boolean)) return;
    for (const g of R.filter(Boolean).flatMap((j) => ESPN.parseScoreboard(j))) {
      const o = S.games.get(g.id); g.code = U.kalshiDateCode(U.etDateKey(new Date(g.date))) + g.away.code + g.home.code; g.seen = Date.now();
      g.pre = o?.pre && g.state !== 'pre' ? o.pre : MODEL.pregame(g, null, []); S.games.set(g.id, o ? Object.assign(o, g) : g);
    }
    for (const [id, g] of S.games) if (Date.now() - g.date > 30 * 3600e3) S.games.delete(id);
  }
  async function hurt() {
    if (Date.now() - S.hurtAt < 150e3) return; const j = await espn('/injuries'); if (!j?.injuries) return;
    S.hurt = new Set(j.injuries.flatMap((t) => (t.injuries || []).filter((x) => !/^active$/i.test(x.status || '')).map((x) => U.normName(x.athlete?.displayName || '')))); S.hurtAt = Date.now();
  }
  /** snapshot rows → fast picks seen in two checks in a row, for healthy players in games that start within 12 hours */
  async function flash(rows, at = Date.now(), rh = null) {
    const ix = RH.index(rh), till = (id, p, name, ask) => { const x = RH.find(ix, { ticker: id, g: p.game, kind: 'prop', stat: p.stat, player: name, k: p.k }); return x.state === 'off' ? null : x.state === 'on' && RH.ok(x.q, false) ? x.q.ask : ask; }; // what Robinhood asks
    await Promise.all([games(), hurt()]); if (!S.hurt || at - S.hurtAt > 15 * 60e3) return []; // no injury report, no picks
    const by = new Map(), G = new Map([...S.games.values()].map((g) => [g.code, g])), now = new Map(), out = [];
    for (const r of rows) { const p = FLASH.parse(r[0]); if (!p || r[4] == null || r[5] == null) continue; const g = G.get(p.game); if (!g || g.state !== 'pre' || g.date <= at || g.date - at > FLASH.HOURS * 3600e3) continue; (by.get(p.who) || by.set(p.who, { g, stat: p.stat, name: String(r[1]).split(':')[0].trim(), L: [] }).get(p.who)).L.push({ id: r[0], k: p.k, bid: r[4], ask: r[5], buy: till(r[0], p, String(r[1]).split(':')[0].trim(), r[5]) }); }
    for (const x of by.values()) {
      if (S.hurt.has(U.normName(x.name))) continue;
      for (const f of FLASH.ladder(x.L)) {
        const o = S.look.get(f.id) || { n: 0, since: at }; o.n++; now.set(f.id, o); if (o.n < 2) continue;
        const r = (v) => +v.toFixed(3); out.push({ t: f.id, f: r(f.f), a: f.ask, m: f.max, s: o.since, lo: [f.lo.k, r(f.lo.p)], hi: [f.hi.k, r(f.hi.p)], h: f.hot ? 1 : 0 });
        const pc = (v) => Math.round(v * 100), when = new Date(x.g.date).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
        await push(f.id, { k: 'flash', title: `${f.hot ? 'STRONG fast pick' : 'Fast pick'}: ${x.name} ${f.k}+ ${MODEL.LABEL[x.stat]}, ${pc(f.ask)}¢`, body: `${x.g.away.abbr}@${x.g.home.abbr} ${when} ET. Worth about ${pc(f.f)}¢. On Robinhood, pay ${pc(f.max)}¢ or less.`, url: '#fast' }, 600);
      }
    }
    S.look = now; return out;
  }
  /** live games → comeback alerts, the same rule as the app's radar */
  async function live() {
    const j = await espn('/scoreboard?limit=50&dates=' + U.etDateKey()); if (!j) return false; const L = [];
    for (const n of ESPN.parseScoreboard(j)) { const g = S.games.get(n.id); if (!g) continue; const pre = g.pre; Object.assign(g, n, { code: g.code, pre }); if (g.state !== 'in') continue; g.ls = MODEL.liveState(g); g.sEff = pre.spread; g.wp = MODEL.pHomeWin(g.ls, g.sEff); L.push(g); }
    STATE.list = L; E.fired.length = 0; RADAR.tick();
    for (const x of E.fired.filter((x) => x.k === 'come')) await push(`come:${x.g}:${x.side}:${Math.floor(Date.now() / 12e5)}`, { k: 'come', title: x.t, body: `${x.n} ${x.clock}. ${x.d}`, url: '#game-' + x.g }, 180);
    return L.length > 0;
  }
  async function hello() { for (const p of to) if (!known.has(PUSH.mark(p))) console.log('hello', await PUSH.send(p, { k: 'hello', title: 'Phone alerts are on', body: 'You’ll hear about fast picks before tip-off and comebacks during games.', url: '#fast' }, 3600)); }
  return { flash, live, hello, extra: () => ({ pk: to.map(PUSH.mark), sentDay: S.day, sent: [...S.sent] }), log, S, E };
}
module.exports = { create, engine };
