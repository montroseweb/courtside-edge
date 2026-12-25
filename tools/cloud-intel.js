// Runs on GitHub Actions. Once a minute it reads the latest price snapshot (`data` branch) and publishes to `intel`:
//   hist.json  — every game's Kalshi win price over time (~30 h) for the odds charts
//   open.json  — the first two-sided price seen for each contract (line movement)
//   intel.json — headlines from around the web + the league injury feed (every 6 minutes, tools/web-intel.js)
const { execSync } = require('child_process');
const fs = require('fs');
const WEB = require('./web-intel.js');
const RUN_MS = (+process.env.RUN_MINUTES || 1) * 60e3, DIR = process.env.INTEL_DIR || '/tmp/intel';
const repo = process.env.GITHUB_REPOSITORY || 'montroseweb/courtside-edge', token = process.env.GITHUB_TOKEN;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (cmd) => execSync(cmd, { cwd: DIR, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const json = async (u, h = {}) => { const r = await fetch(u, { headers: { 'user-agent': 'courtside-edge-feed', ...h } }).catch(() => null); return r?.ok ? r.json() : null; };
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const dateMs = (t) => { const m = t.split('-')[1].match(/^(\d\d)([A-Z]{3})(\d\d)/); return m ? Date.UTC(2000 + +m[1], MON.indexOf(m[2]), +m[3]) : 0; };
const H = { v: 1, at: 0, m: {} }, O = { v: 1, at: 0, m: {} };
let sha = '';
async function prices() {
  const b = await json(`https://api.github.com/repos/${repo}/branches/data`, token ? { authorization: 'Bearer ' + token } : {});
  const s = b?.commit?.sha; if (!s) return json(`https://raw.githubusercontent.com/${repo}/refs/heads/data/kalshi.json?m=${Math.floor(Date.now() / 60000)}`);
  if (s === sha) return null;
  const j = await json(`https://raw.githubusercontent.com/${repo}/${s}/kalshi.json`); if (j?.markets) sha = s;
  return j;
}
function record(snap) {
  const min = Math.floor(snap.at / 60000), alive = (t) => Date.now() - dateMs(t) < 54 * 3600e3; // through the next morning
  for (const T of [H, O]) { T.at = snap.at; for (const t in T.m) if (!alive(t)) delete T.m[t]; }
  for (const a of snap.markets) {
    const [t, , , , b, k] = a; if (/PROT-/.test(t) || !(b > 0) || !(k > 0) || k - b > 0.15 || !alive(t)) continue;
    const mid = Math.round((b + k) * 500); // tenths of a cent
    if (!O.m[t]) O.m[t] = [min, mid];
    if (!/^KXNBAGAME-/.test(t)) continue;
    const s = H.m[t] || (H.m[t] = []), last = s[s.length - 1];
    if (!last || Math.abs(last[1] - mid) >= 5 || min - last[0] >= 5) s.push([min, mid]);
    // keep every sample for 5 hours, then one per ~10 minutes, up to 30 hours
    if (s.length > 60 && s.length % 20 === 0) { const out = []; for (const x of s) { const age = min - x[0]; if (age > 1800) continue; if (age <= 300 || !out.length || x[0] - out[out.length - 1][0] >= 10) out.push(x); } H.m[t] = out; }
  }
}
(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  for (const [f, T] of [['hist.json', H], ['open.json', O]]) { const j = await json(`https://raw.githubusercontent.com/${repo}/refs/heads/intel/${f}`).catch(() => null); if (j?.m) T.m = j.m; }
  if (token) { sh('git init -q'); sh('git config user.name "cloud-intel"'); sh('git config user.email "actions@users.noreply.github.com"'); sh(`git remote add origin https://x-access-token:${token}@github.com/${repo}.git`); }
  const t0 = Date.now(); let n = 0, newsAt = 0, teams = [];
  while (Date.now() - t0 < RUN_MS) {
    const c0 = Date.now();
    try {
      let dirty = false;
      const snap = await prices();
      if (snap?.markets?.length) { record(snap); teams = [...new Set(snap.markets.filter((a) => /^KXNBAGAME-/.test(a[0])).map((a) => a[0].split('-').pop()))]; dirty = true; }
      if (Date.now() - newsAt > 6 * 60e3) {
        newsAt = Date.now();
        const intel = await WEB.collect(teams).catch(() => null);
        if (intel?.items.length) { fs.writeFileSync(DIR + '/intel.json', JSON.stringify(intel)); console.log('headlines', intel.items.length, JSON.stringify(intel.src)); dirty = true; }
      }
      if (dirty) {
        fs.writeFileSync(DIR + '/hist.json', JSON.stringify(H)); fs.writeFileSync(DIR + '/open.json', JSON.stringify(O));
        console.log(new Date().toISOString(), 'games', Object.keys(H.m).length, 'opens', Object.keys(O.m).length);
        if (token) { sh(`git checkout -q --orphan s${n}`); sh('git add -A'); sh('git commit -qm "cloud intel"'); sh('git push -qf origin HEAD:refs/heads/intel'); }
      }
    } catch (e) { console.log('cycle failed:', String(e.message).replace(/x-access-token:[^@]+@/g, '')); }
    n++;
    if (!token) break;
    await sleep(Math.max(5000, 60000 - (Date.now() - c0)));
  }
})();
