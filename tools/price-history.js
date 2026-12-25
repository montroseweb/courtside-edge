// Season price history: every settled NBA player prop on Kalshi with its result and its hourly pre-game bid/ask.
// Used to test the model against real prices. Publishes prices.json to the `history` branch.
// Row: [ticker, floor_strike, won 0/1, "hour:bid:ask,hour:bid:ask,…"] with ET hours and prices in cents.
const { execSync } = require('child_process');
const fs = require('fs');
const BASES = ['https://external-api.kalshi.com/trade-api/v2', 'https://api.elections.kalshi.com/trade-api/v2'];
const SERIES = (process.env.SERIES || 'KXNBAPTS,KXNBAREB,KXNBAAST,KXNBA3PT,KXNBASTL,KXNBABLK,KXNBA2D').split(',');
// every other per-game bet type, for the edge hunter (tools/lab.js): lines.json, same row shape
const LINES = (process.env.LINES ?? 'KXNBAGAME,KXNBASPREAD,KXNBATOTAL,KXNBATEAMTOTAL,KXNBA1Q,KXNBA2Q,KXNBA3Q,KXNBA4Q,KXNBA1H,KXNBA2H,KXNBA1HWINNER,KXNBA2HWINNER,KXNBA1QWINNER,KXNBA1QSPREAD,KXNBA2QSPREAD,KXNBA3QSPREAD,KXNBA4QSPREAD,KXNBA1HSPREAD,KXNBA2HSPREAD,KXNBA1QTOTAL,KXNBA2QTOTAL,KXNBA3QTOTAL,KXNBA4QTOTAL,KXNBA1HTOTAL,KXNBA2HTOTAL,KXNBA1QTEAMTOTAL,KXNBA1HTEAMTOTAL,KXNBAPRA,KXNBAPR,KXNBAPA,KXNBARA,KXNBA3D,KXNBAWINMARGIN,KXNBAOT').split(',').filter(Boolean);
const DIR = '/tmp/hist', MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now(), LIMIT = (+process.env.MAX_MINUTES || 40) * 60e3;
let errs = 0;
async function get(path) {
  for (let k = 0; k < 5; k++) {
    for (const b of BASES) {
      try {
        const r = await fetch(b + path, { headers: { accept: 'application/json', 'user-agent': 'price-history' } });
        if (r.status === 429) { await sleep(1500 * (k + 1)); continue; }
        if (r.ok) return await r.json();
        if (errs++ < 12) console.log('HTTP', r.status, path.slice(0, 120), (await r.text()).slice(0, 200));
        if (r.status === 404 || r.status === 400) return null;
      } catch (e) { if (errs++ < 12) console.log('ERR', e.message); }
    }
  }
  return null;
}
// ET midnight of the date in a ticker such as KXNBAPTS-26DEC25SASNYK-…
function etMidnight(tk) {
  const c = tk.split('-')[1] || '', y = 2000 + +c.slice(0, 2), m = MON.indexOf(c.slice(2, 5)), d = +c.slice(5, 7);
  if (m < 0 || !d) return null;
  const probe = Date.UTC(y, m, d, 12), h = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(probe);
  return Date.UTC(y, m, d) + (12 - h) * 3600e3;
}
const cents = (o) => { if (o == null) return null; const v = o.close_dollars ?? (o.close != null ? (typeof o.close === 'string' ? o.close : o.close / 100) : null); return v == null ? null : Math.round(+v * 100); };
function publish(branch, files) {
  if (!process.env.GITHUB_TOKEN) return; const dir = DIR + '-' + branch; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  for (const f in files) fs.writeFileSync(dir + '/' + f, JSON.stringify(files[f])); const sh = (c) => execSync(c, { cwd: dir, stdio: 'pipe' });
  sh('git init -q -b ' + branch); sh('git config user.name price-history'); sh('git config user.email actions@users.noreply.github.com'); sh('git add -A'); sh('git commit -q -m prices');
  sh(`git push -q -f https://x-access-token:${process.env.GITHUB_TOKEN}@github.com/${process.env.GITHUB_REPOSITORY}.git ${branch}`); console.log('published', branch);
}
// minute-by-minute winner prices of every finished game, to grade the comeback radar against what a buyer would have paid.
// Published to the `lines` branch. Row: [ticker, won 0/1, "minute:bid:ask,…"] with minutes since ET midnight, only when the quote changed.
async function winners() {
  const M = new Map(), out = [];
  for (const src of ['/markets?status=settled&', '/historical/markets?']) { let cur = '', p = 0; do { const j = await get(`${src}series_ticker=KXNBAGAME&limit=1000${cur ? '&cursor=' + encodeURIComponent(cur) : ''}`); if (!j) break; for (const m of j.markets || []) { const at = etMidnight(m.ticker); if (at && at >= Date.UTC(2026, 9, 15) && /^(yes|no)$/.test(m.result || '')) M.set(m.ticker, { t: m.ticker, w: m.result === 'yes' ? 1 : 0, at }); } cur = j.cursor || ''; p++; } while (cur && p < 40); }
  const job = [...M.values()], run = async () => { for (let m; (m = job.shift());) {
    let q = [], a = m.at / 1000 + 12 * 3600; // noon to 2:30 am ET
    for (const [x, y] of [[a, a + 14.5 * 3600]]) { const j = await get(`/markets/candlesticks?market_tickers=${m.t}&start_ts=${x}&end_ts=${y}&period_interval=1`); q = q.concat(j?.markets?.[0]?.candlesticks || []); }
    let last = ''; const s = []; for (const k of q) { const b = cents(k.yes_bid), c = cents(k.yes_ask); if (b == null || c == null || b + ':' + c === last) continue; last = b + ':' + c; s.push(Math.round((k.end_period_ts * 1000 - m.at) / 60e3) + ':' + last); }
    if (s.length) out.push([m.t, m.w, s.join(',')]); await sleep(50);
  } };
  await Promise.all([run(), run(), run()]); console.log('winner markets', M.size, 'with minutes', out.length); if (out.length) publish('lines', { 'winners.json': { at: Date.now(), rows: out } });
}
async function collect(list, part) {
  const M = new Map();
  for (const s of list) for (const src of ['/markets?status=settled&', '/historical/markets?']) {
    let cur = '', n = 0, p = 0;
    do {
      const j = await get(`${src}series_ticker=${s}&limit=1000${cur ? '&cursor=' + encodeURIComponent(cur) : ''}`); if (!j) break;
      for (const m of j.markets || []) { const at = etMidnight(m.ticker); if (!at || at < Date.UTC(2026, 9, 15) || !/^(yes|no)$/.test(m.result || '')) continue; M.set(m.ticker, { t: m.ticker, k: m.floor_strike ?? null, w: m.result === 'yes' ? 1 : 0, at }); n++; }
      cur = j.cursor || ''; p++; await sleep(60);
    } while (cur && p < 120);
    console.log(s, src, n, 'pages', p);
  }
  const by = new Map(); for (const m of M.values()) (by.get(m.at) || by.set(m.at, []).get(m.at)).push(m);
  const out = []; let shown = false;
  for (const [at, L] of [...by].sort((a, b) => b[0] - a[0])) {
    const a = Math.floor(at / 1000) + 10 * 3600, b = Math.floor(at / 1000) + 24 * 3600, job = [];
    for (let i = 0; i < L.length; i += 100) job.push(L.slice(i, i + 100));
    const run = async () => {
      for (let c; (c = job.shift());) {
        if (Date.now() - t0 > LIMIT * part) return;
        const j = await get(`/markets/candlesticks?market_tickers=${c.map((m) => m.t).join(',')}&start_ts=${a}&end_ts=${b}&period_interval=60`);
        if (!shown && j) { shown = true; console.log('shape', JSON.stringify(j).slice(0, 900)); }
        const X = new Map((j?.markets || []).map((x) => [x.market_ticker || x.ticker, x.candlesticks || []]));
        for (const m of c) { const q = (X.get(m.t) || []).map((k) => [Math.round((k.end_period_ts * 1000 - at) / 3600e3), cents(k.yes_bid), cents(k.yes_ask)]).filter((k) => k[1] != null && k[2] != null); if (q.length) out.push([m.t, m.k, m.w, q.map((k) => k.join(':')).join(',')]); }
        await sleep(40);
      }
    };
    await Promise.all([run(), run(), run()]);
  }
  console.log('markets', M.size, 'with prices', out.length, 'min', ((Date.now() - t0) / 60e3).toFixed(1)); return out;
}
(async () => {
  try { await winners(); } catch (e) { console.log('winners failed', e.message); }
  const props = await collect(SERIES, 0.7), files = {}; if (props.length) files['prices.json'] = { at: Date.now(), rows: props };
  if (LINES.length) { try { const lines = await collect(LINES, 1); if (lines.length) files['lines.json'] = { at: Date.now(), rows: lines }; } catch (e) { console.log('lines failed', e.message); } }
  if (files['prices.json']) publish('history', files);
})();
