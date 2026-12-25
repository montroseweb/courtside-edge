// Reads the prices on Robinhood's public NBA event pages, so every pick is judged against the ask you would really pay.
// Contract names are read strictly: a name that does not match a known pattern exactly is dropped and counted, never guessed.
// Gentle by design: three pages at a time, prices of tonight's games about once a minute, later games less often.
const B = 'https://robinhood.com/us/en/prediction-markets/mens-pro-basketball/', UA = 'Mozilla/5.0 (compatible; price-reader)';
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], SEG = { '1st Quarter': 'Q1', '2nd Quarter': 'Q2', '3rd Quarter': 'Q3', '4th Quarter': 'Q4', '1st Half': '1H', '2nd Half': '2H' };
const STAT = { Points: 'pts', Rebounds: 'reb', Assists: 'ast', '3-Pointers': 'fg3m', Steals: 'stl', Blocks: 'blk' };

/** TEAMS → reader: contract → {g: '26DEC25SASNYK', kind, seg, side: team code | 'tie', stat, who, k (whole number needed)} or null; {kx} = Kalshi's own contract */
function reader(TEAMS) {
  const nick = new Map(TEAMS.list.map((t) => [t.name.toLowerCase(), t.code])); nick.set('trail blazers', 'POR'); nick.set('blazers', 'POR'); nick.set('sixers', 'PHI');
  const city = (s) => { s = s.trim(); if (/^Los Angeles L$/.test(s)) return 'LAL'; if (/^Los Angeles C$/.test(s)) return 'LAC'; if (s === 'Oklahoma') return 'OKC'; const H = TEAMS.list.filter((t) => t.city === s || t.city + ' ' + t.name === s); return H.length === 1 ? H[0].code : null; };
  const pair = (n) => { const m = String(n).split(':')[0].replace(/ (Spreads|Totals)$/, '').match(/^(.+) vs (.+)$/), a = m && city(m[1]), b = m && city(m[2]); return a && b ? [a, b] : null; };
  function read(c, ev) {
    let y = c.symbol || ''; const n = c.name || '';
    if (y.startsWith('KX')) return { kx: y };
    let m = y.match(/^NBA(GAME|TOTAL|SPREAD)-(\d{2}[A-Z]{3}\d{2})([A-Z]{6})-([A-Z]{3})?(\d+)?$/);
    if (m) {
      const T = TEAMS.splitPair(m[3]); if (!T) return null; const g = m[2] + T[0] + T[1], line = +c.floorStrikeValue;
      if (m[1] === 'GAME') return T.includes(m[4]) ? { g, kind: 'ml', side: m[4] } : null;
      if (!(line % 1 === 0.5)) return null; const k = line + 0.5;
      if (m[1] === 'TOTAL') return n === `Over ${line} points` ? { g, kind: 'total', k } : null;
      return T.includes(m[4]) && n.endsWith(`wins by over ${line} points`) ? { g, kind: 'spread', side: m[4], k } : null;
    }
    m = y.match(/^NX\.F\.OPT\.NBA-\d+-(\d{2})(\d{2})(\d{2})-/); const P = pair(ev.name); if (!m || !P || !MON[+m[2] - 1]) return null;
    const g = m[1] + MON[+m[2] - 1] + m[3] + P[1] + P[0], team = (s) => { const t = nick.get(String(s).toLowerCase()); return P.includes(t) ? t : null; }; // these pages name the home team first
    if ((m = n.match(/^(.+): Over (\d+)\.5 Total (Points|Rebounds|Assists|3-Pointers|Steals|Blocks)$/))) return { g, kind: 'prop', stat: STAT[m[3]], who: m[1], k: +m[2] + 1 };
    if ((m = n.match(/^(.+) To Record a (Double|Triple) Double$/))) return { g, kind: 'prop', stat: m[2] === 'Double' ? 'dd' : 'td', who: m[1], k: m[2] === 'Double' ? 2 : 3 };
    if ((m = n.match(/^(.+) Team Total Over (\d+)\.5 points$/))) { const side = team(m[1]); return side && { g, kind: 'teamtotal', side, k: +m[2] + 1 }; }
    if ((m = n.match(/^(1st|2nd|3rd|4th) (Quarter|Half) Over (\d+)\.5 points$/))) return { g, kind: 'total', seg: SEG[m[1] + ' ' + m[2]], k: +m[3] + 1 };
    if ((m = n.match(/^(1st|2nd|3rd|4th) (Quarter|Half) (.+) -(\d+)\.5 points$/))) { const side = team(m[3]); return side && { g, kind: 'spread', seg: SEG[m[1] + ' ' + m[2]], side, k: +m[4] + 1 }; }
    if ((m = n.match(/^.+ ; (1st|2nd|3rd|4th) (Quarter|Half) (.+?) ; /))) { const side = m[3] === 'Draw' ? 'tie' : team(m[3].replace(/ (Win|to Win|Winner)$/i, '')); return side && { g, kind: 'ml', seg: SEG[m[1] + ' ' + m[2]], side }; }
    if ((m = n.match(/^(.+) wins$/)) && (y = SEG[(ev.name.match(/: ((?:1st|2nd|3rd|4th) (?:Quarter|Half))$/) || [])[1]])) { const side = city(m[1]); return P.includes(side) ? { g, kind: 'ml', seg: y, side } : null; }
    return null;
  }
  return { read, pair };
}

function create(TEAMS, before) {
  const R = reader(TEAMS), E = new Map(), S = { odd: new Map(), pages: 0, fail: 0, rows: 0 }; // event id → {n, t, p, seen, at, live, rows, u}
  for (const [id, n, t, u, g] of before?.rhe || []) E.set(id, { n, t, u: u || '', g: g || '', at: 0, dead: 0, rows: [], got: 0 });
  for (const r of before?.rh?.rows || []) { const pg = before.rh.pages[r[11]], o = pg && E.get(pg[0]); if (!o || Date.now() / 1000 - pg[1] > 3600) continue; (o.raw ||= []).push(r); o.got = pg[1] * 1000; } // a new run starts from the last readings
  const NBA = (e) => /BASKETBALL|_(WINNER|SPREAD|TOTALS)$/.test(e.t || '') && (!e.n || !!R.pair(e.n)), add = (e) => { if (!e?.id || E.has(e.id)) return false; const o = { n: e.name || '', t: (e.eventType || '').replace('EVENT_TYPE_', ''), u: '', at: 0, dead: 0, rows: [], got: 0 }; if (!NBA({ n: o.n, t: '_' + o.t })) return false; E.set(e.id, o); return true; };
  async function page(url) {
    for (let i = 0; i < 2; i++) { try { const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(15000) }); S.pages++; if (r.status === 429 || r.status === 403) { S.stop = Date.now() + 10 * 60e3; S.code = r.status; return null; } if (r.status === 404) return { gone: 1 }; const m = (await r.text()).match(/__NEXT_DATA__"[^>]*>(.*?)<\/script>/s); if (m) return { p: JSON.parse(m[1]).props?.pageProps || {}, u: r.url, at: Date.now() - (+r.headers.get('age') || 0) * 1000 }; } catch { /* once more */ } }
    S.fail++; return null;
  }
  async function seed() { const j = await page(B); for (const e of [j?.p?.events, j?.p?.marqueeEvents].flatMap((x) => Object.values(x || {}))) add(e.event || e); return E.size; }
  async function one(id) {
    const o = E.get(id), j = await page(o.u || B + 'events/' + id + '/'); o.at = Date.now(); if (!j) return; if (j.gone) { o.dead = 1; o.rows = []; return; }
    const ev = j.p.event; if (!ev) return; if (j.u.includes('/events/')) o.u = j.u; for (const r of j.p.relatedEvents || []) add(r); o.n = ev.name || o.n; o.t = (ev.eventType || '').replace('EVENT_TYPE_', '') || o.t;
    if (/RESOLVED|SETTLED|EXPIRED|CLOSED/.test(ev.state || '')) { o.dead = 1; o.rows = []; return; }
    const Q = new Map(Object.values(j.p.quotes || {}).map((q) => [q.instrument_id, q])), rows = []; let when = 0;
    for (const c of Object.values(ev.eventContracts || {})) {
      const x = R.read(c, ev), q = Q.get(c.id); if (!x) { S.odd.set((c.name || c.symbol).replace(/\d+(\.\d+)?/g, '#').slice(0, 60), c.symbol); continue; }
      const g = x.g || (x.kx.match(/-(\d{2}[A-Z]{3}\d{2}[A-Z]{6})-/) || [])[1]; if (g) o.g = g; if (!when) when = Date.parse(c.expectedExpirationTime) || 0;
      if (!q || q.state !== 'active' || !/_TRADABLE$/.test(c.tradability || '') || /UNTRADABLE/.test(c.tradability)) continue;
      const a = +q.yes_ask_price || 0, b = +q.yes_bid_price || 0, t = Math.max(Date.parse(q.ask_venue_timestamp) || 0, Date.parse(q.bid_venue_timestamp) || 0, Date.parse(q.updated_at) || 0); if (!(a > 0 && a < 1) && !(b > 0)) continue;
      rows.push({ x, a: a > 0 && a < 1 ? a : null, b: b || null, as: Math.round(+q.ask_size || 0), t, s: c.exchangeSource });
    }
    o.rows = rows; o.raw = null; o.got = j.at; o.when = when;
  }
  const DAY = 864e5, dayOf = (g) => { const m = String(g || '').match(/^(\d{2})([A-Z]{3})(\d{2})/); return m ? Date.UTC(2000 + +m[1], MON.indexOf(m[2]), +m[3]) + 5 * 36e5 : 0; }; // that date at midnight Eastern
  /** how long a page may wait, by how soon its game is and what it holds; live = Set of game codes in play or starting within 12 hours */
  function wait(o) {
    if (o.dead) return DAY; const d = dayOf(o.g), n = Date.now(); if (!d) return o.at ? 6 * 36e5 : 1;  if (n > d + 1.3 * DAY) { o.dead = 1; return DAY; }
    const today = n > d - 2 * 36e5, seg = /QUARTER|HALF/.test(o.t); return today ? (seg ? 240e3 : 55e3) : d - n < DAY ? (seg ? 30 * 60e3 : 8 * 60e3) : 60 * 60e3;
  }
  /** reads what is due for about `ms`, most urgent first */
  async function run(ms) {
    if (S.stop > Date.now()) return; const end = Date.now() + ms; if (Date.now() - (S.seeded || 0) > 30 * 60e3) { S.seeded = Date.now(); await seed(); }
    const next = () => { let best = null, v = 0; const n = Date.now(); for (const [id, o] of E) { if (o.busy) continue; const w = wait(o), l = o.at ? (n - o.at) / Math.max(1, w) : w < 6e4 ? 99 : w < 3e5 ? 9 : 1.5; if (l >= 1 && l > v) { v = l; best = id; } } return best; };
    const w = async () => { while (Date.now() < end && !(S.stop > Date.now())) { const id = next(); if (!id) { await new Promise((r) => setTimeout(r, 1500)); continue; } const o = E.get(id); o.busy = 1; try { await one(id); } catch (e) { S.err = e.message; } o.busy = 0; await new Promise((r) => setTimeout(r, 120)); } };
    await Promise.all([w(), w(), w()]);
  }
  /** compact rows: [game, kind, segment, team, stat, player, needs, bid, ask, ask size, quote time (s), page index, exchange, Kalshi ticker] */
  function out() {
    const pages = [], rows = [], n = Date.now(); let todo = 0;
    for (const [id, o] of E) { if (!o.dead && !o.at && !o.raw && (!o.g || wait(o) < 3e5)) todo++; if (o.dead || !(o.rows.length || o.raw) || n - o.got > 2 * 36e5) continue; const i = pages.push([id, Math.round(o.got / 1000)]) - 1; if (o.raw) { for (const r of o.raw) { const c = r.slice(); c[11] = i; rows.push(c); } continue; } for (const r of o.rows) { const x = r.x; rows.push(x.kx ? [0, 0, 0, 0, 0, 0, 0, r.b, r.a, r.as, Math.round(r.t / 1000), i, r.s, x.kx] : [x.g, x.kind, x.seg || 0, x.side || 0, x.stat || 0, x.who || 0, x.k || 0, r.b, r.a, r.as, Math.round(r.t / 1000), i, r.s]); } }
    S.rows = rows.length; S.todo = todo; return { at: n, full: todo ? 0 : 1, pages, rows };
  }
  const memo = () => [...E].filter(([, o]) => !o.dead).map(([id, o]) => [id, o.n, o.t, o.u.includes(id) ? '' : o.u, o.g || '']);
  return { run, out, memo, S, E, seed, status: () => ({ events: E.size, todo: S.todo, rows: S.rows, pages: S.pages, fail: S.fail, stop: S.stop > Date.now() ? S.code : 0, odd: [...S.odd].slice(0, 6) }) };
}
module.exports = { create, reader };
if (require.main === module) (async () => { const { TEAMS } = require('./watch.js').engine(), fs = require('fs'), f = process.argv[3]; let bf = null; try { bf = JSON.parse(fs.readFileSync(f)); } catch { } const C = create(TEAMS, bf); await C.run((+process.argv[2] || 40) * 1000); const o = C.out(); if (f) fs.writeFileSync(f, JSON.stringify({ rh: o, rhe: C.memo() })); console.log(JSON.stringify(C.status()), C.S.err || ''); const c = {}; for (const r of o.rows) { const k = r[13] ? 'KX' : r[1] + (r[2] ? ':seg' : '') + (r[4] ? ':' + r[4] : ''); c[k] = (c[k] || 0) + 1; } console.log(c); })();
