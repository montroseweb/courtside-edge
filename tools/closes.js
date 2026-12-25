// Freezes every line's last price before tip-off, so picks and bets can be graded against the closing price.
// One file per game on the `closes` branch: <code>.json = { at, tip, k: { ticker: [bid, ask, robinhoodBid, robinhoodAsk] }, r: { robinhoodId: [bid, ask] } } in cents.
const { execSync } = require('child_process');
const fs = require('fs');
const DIR = process.env.CLOSES_DIR || '/tmp/closes', c = (v) => (v == null ? null : Math.round(v * 1000) / 10);
function create(repo, token, log = console.log) {
  const last = new Map(), done = new Set(); let ready = false;
  const sh = (x) => execSync(x, { cwd: DIR, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  function open() {
    if (ready) return true; fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); if (!repo || !token) return (ready = true);
    const url = `https://x-access-token:${token}@github.com/${repo}.git`;
    try { sh(`git clone -q --depth 1 --branch closes ${url} .`); for (const f of fs.readdirSync(DIR)) if (/\.json$/.test(f)) done.add(f.slice(0, -5)); } catch { sh('git init -q -b closes'); sh(`git remote add origin ${url}`); }
    sh('git config user.name "closing-prices"'); sh('git config user.email "actions@users.noreply.github.com"'); return (ready = true);
  }
  /** call after every snapshot: games = [{ code, state, date }], quote(row) = Robinhood's {bid, ask} for a Kalshi row or null, own = [[id, gameCode, bid, ask]] */
  function step(rows, at, games, quote, own) {
    try { open(); } catch (e) { log('closes off:', String(e.message).slice(0, 80)); return []; }
    const by = new Map(), out = []; for (const r of rows) { const g = String(r[0]).split('-')[1]; (by.get(g) || by.set(g, []).get(g)).push(r); }
    for (const g of games) {
      if (done.has(g.code)) continue;
      if (g.state === 'pre' && g.date - at < 3 * 3600e3) { // still before tip: remember the newest full look
        const L = by.get(g.code); if (!L?.length) continue; const k = {}, r = {};
        for (const m of L) { if (!(m[4] > 0) && !(m[5] > 0)) continue; const q = quote(m); k[m[0]] = q ? [c(m[4]), c(m[5]), c(q.bid), c(q.ask)] : [c(m[4]), c(m[5])]; }
        for (const [id, code, b, a] of own) if (code === g.code || code === g.code.slice(0, 7) + g.code.slice(10, 13) + g.code.slice(7, 10)) r[id] = [c(b), c(a)];
        last.set(g.code, { at, tip: g.date, k, r });
      } else if (g.state !== 'pre' && last.has(g.code)) { // tipped: the last look is the closing price
        const x = last.get(g.code); if (g.date - x.at > 40 * 60e3) { last.delete(g.code); continue; } // too old to call a close
        fs.writeFileSync(`${DIR}/${g.code}.json`, JSON.stringify(x)); done.add(g.code); last.delete(g.code); out.push(g.code);
      }
    }
    if (out.length && repo && token) try { for (const f of fs.readdirSync(DIR).filter((f) => /\.json$/.test(f))) { try { if (at - JSON.parse(fs.readFileSync(`${DIR}/${f}`)).tip > 45 * 864e5) fs.rmSync(`${DIR}/${f}`); } catch { /* keep */ } } sh('git add -A'); sh(`git commit -qm "closing prices ${out.join(' ')}"`); sh('git push -q origin HEAD:closes'); } catch (e) { log('closes push:', String(e.message).replace(/x-access-token:[^@]+@/g, '').slice(0, 160)); }
    return out;
  }
  return { step, last, done, keep: () => [...last].map(([k, v]) => [k, v]), load: (L) => { for (const [k, v] of L || []) last.set(k, v); } };
}
module.exports = { create };
