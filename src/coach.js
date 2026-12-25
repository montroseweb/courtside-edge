/* ============================================================
   coach.js — the long game. Five jobs, one module:
   1 report card: grades every pick and bet against the closing price
   2 stake coach: how many contracts, from your bankroll and the edge
   3 combo check: is Robinhood's own parlay price worth it?
   4 leak blocker: warns on bet types that lose, offers a better line
   5 edge hunter: the ideas the cloud re-tests on real prices daily
   Money, picks and quotes are kept in this browser only.
   ============================================================ */

const COACH = (() => {
  const E = (s) => U.esc(String(s ?? '')), K = (k) => k + (NET.isDemo() ? ':demo' : ''), MIN = 0.01;
  const C = (x, d) => (x == null || !isFinite(x) ? '—' : (d ?? (Math.abs(x * 100 - Math.round(x * 100)) < 0.05 ? 0 : 1)) === 0 ? Math.round(x * 100) + '¢' : (x * 100).toFixed(1) + '¢'), P = (x) => Math.round(x * 100) + '%';
  const $$ = (x, d = Math.abs(x) >= 100 ? 0 : 2) => `${x < 0 ? '−' : ''}$${Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
  const S = { lab: null, labAt: 0, close: new Map(), res: new Map(), q: new Map(), busy: false, at: 0, open: new Set(), tab: 'bets' };
  const num = (v) => { const s = String(v ?? '').trim().replace(/[¢c$,\s]/gi, ''); if (!s) return null; let x = parseFloat(s); if (!isFinite(x)) return null; if (x > 0 && x < 1 && s.includes('.')) x *= 100; return x > 0 && x < 100 ? Math.round(x * 10) / 1000 : null; };
  const file = async (branch, name) => { try { return await NET.get('ghraw', `/${KALSHI.REPO}/refs/heads/${branch}/${name}?m=${Math.floor(Date.now() / 6e5)}`, { timeout: 20000 }); } catch { return null; } };

  // ---------- 5 edge hunter: what the cloud's daily replay says ----------
  async function loadLab() { if (NET.isDemo() || Date.now() - S.labAt < 30 * 60e3) return; S.labAt = Date.now(); const j = await file('lab', 'lab.json'); if (j?.rules) S.lab = j; else S.labAt = Date.now() - 27 * 60e3; }
  const rule = (id) => S.lab?.rules.find((r) => r.id === id) || null;
  /** may the app still use this edge? yes until the daily test pauses it */
  const on = (id) => rule(id)?.status !== 'paused';
  /** tonight's contracts that fit an idea which passed the full test (price-only ideas can be matched exactly) */
  function matches(r, G = STATE.list) {
    const [k, s, x, y, z] = String(r.id).split(':'), out = []; if (k !== 'l' && k !== 'p') return out; const early = (k === 'l' ? z : y) === 'e', lo = +(k === 'l' ? y : x), hi = (k === 'l' ? { 0.05: 0.35, 0.35: 0.65, 0.65: 0.95 } : { 0.05: 0.3, 0.3: 0.6, 0.6: 0.85, 0.85: 0.96 })[lo], yes = k === 'p' || x === 'y', ser = k === 'l' ? 'KXNBA' + s : { pts: 'KXNBAPTS', reb: 'KXNBAREB', ast: 'KXNBAAST', fg3m: 'KXNBA3PT', stl: 'KXNBASTL', blk: 'KXNBABLK' }[s];
    for (const g of G) { const h = (g.date - Date.now()) / 36e5; if (g.state !== 'pre' || (early ? h < 6 || h > 12 : h > 3.1 || h < 0)) continue;
      for (const m of KALSHI.marketsFor(g.kkey)) { if (m.ticker.split('-')[0] !== ser || !(m.yesBid > 0) || m.yesAsk - m.yesBid > 0.1 || KALSHI.px(m).state === 'off') continue; const a = KALSHI.ask(m, yes); if (a > lo && a <= hi) out.push({ g, m, yes, a }); } }
    return out.sort((a, b) => a.a - b.a);
  }
  const ST = { on: ['In use', 'ok'], paused: ['Paused', 'bad'], passed: ['Passed', 'ok'], watch: ['Promising', 'mid'], failed: ['Failed', 'bad'] };
  function ruleHTML(r) {
    const [t, c] = ST[r.status], M = r.status === 'passed' ? matches(r) : [], Z = Math.max(8, Math.abs(r.lo), Math.abs(r.hi)) * 1.06, w = (x) => U.clamp((x + Z) / (2 * Z), 0, 1) * 100;
    return `<div class="hr-r"><div class="hr-h"><b>${E(r.name)}</b><em class="tag ${c}">${t}</em></div><p>${E(r.what)}.</p>
      <div class="tkt-n"><span><label>Hit</label><b>${r.hit}%</b></span><span><label>Avg price</label><b class="hi">${r.ask}¢</b></span><span><label>Per contract</label><b class="${r.profit > 0 ? 'ok' : 'bad'}">${U.signed(r.profit, 1)}¢</b></span></div>
      <div class="ci" role="img" aria-label="Likely range ${U.signed(r.lo, 1)} to ${U.signed(r.hi, 1)} cents"><i style="left:${w(r.lo)}%;right:${100 - w(r.hi)}%"></i><u style="left:${w(r.profit)}%"></u></div>
      <small>${r.n.toLocaleString('en-US')} buys · likely range ${U.signed(r.lo, 1)}¢ to ${U.signed(r.hi, 1)}¢ · first half ${U.signed(r.halves[0] ?? 0, 1)}¢, second ${U.signed(r.halves[1] ?? 0, 1)}¢${r.recent?.n >= 15 ? ` · last 30 days ${U.signed(r.recent.profit, 1)}¢` : ''}</small>
      ${M.length ? `<ul class="bul">${M.slice(0, 5).map((x) => `<li class="g"><b>${E(x.m.title || x.m.sub || x.m.ticker)}</b> ${x.yes ? 'Yes' : 'No'} at ${C(x.a)} · ${E(x.g.away.abbr)}@${E(x.g.home.abbr)}</li>`).join('')}</ul>` : ''}</div>`;
  }
  function edgesHTML() {
    const L = S.lab; if (!L) return `<section class="window vg"><div class="titlebar"><span class="tb-t">Edge hunter</span></div><div class="vbody"><p class="muted">${NET.isDemo() ? 'The edge hunter works on real prices, so it is off in the demo.' : 'Loading this morning’s test results…'}</p></div></section>`;
    const by = (f) => L.rules.filter((r) => f.includes(r.status)), use = by(['on', 'paused', 'passed']), watch = by(['watch']), bad = by(['failed']);
    return `<section class="window vg"><div class="titlebar"><span class="tb-t">Edge hunter<small>tested ${U.ago(L.at)}</small></span></div><div class="vbody">
      <p class="nb">Every morning the cloud replays all <b>${L.games}</b> games this season and re-tests <b>${L.tested.ideas}</b> ideas on <b>${(L.tested.props + L.tested.lines).toLocaleString('en-US')}</b> real contracts, Robinhood’s fees included. A new idea is used only if it made money in both halves of the season and beats a bar that rises with every idea tried. One that stops working is paused on its own.</p>
      <h4 class="vh"><i></i>In use</h4>${use.map(ruleHTML).join('')}
      ${watch.length ? `<details class="more"${S.open.has('hw') ? ' open' : ''} data-cop="hw"><summary>Promising, not proven (${watch.length})</summary>${watch.map(ruleHTML).join('')}</details>` : ''}
      ${bad.length ? `<details class="more"${S.open.has('hf') ? ' open' : ''} data-cop="hf"><summary>Tried and failed</summary>${bad.map(ruleHTML).join('')}</details>` : ''}</div></section>`;
  }

  // ---------- 4 leak blocker: bet types that lost across the season, cents lost of every dollar at Robinhood's cost ----------
  const LEAKS = { 'st:stl': -13, 'st:blk': -12, 'ask:0': -32, 'ask:15': -17, 'sp:wide': -10, 'role:bench': -13 };
  const LT = { 'st:stl': 'Steals', 'st:blk': 'Blocks', 'ask:0': 'Props under 15¢', 'ask:15': 'Props at 15–30¢', 'sp:wide': 'Props with a wide price gap', 'role:bench': 'Bench players' };
  const per = (k) => S.lab?.leaks?.[k]?.per ?? LEAKS[k];
  /** warnings for one prop at a price; a price that truly beats its tested chance is no leak, except on steals and blocks */
  function leaks({ stat, price, ev, spread, starter }) {
    const out = [], ok = ev != null && ev >= MIN; if (stat === 'stl' || stat === 'blk') out.push('st:' + stat); if (ok || !stat) return out;
    if (price != null && price < 0.15) out.push('ask:0'); else if (price != null && price < 0.3) out.push('ask:15'); if (starter === false) out.push('role:bench'); if (spread > 0.051) out.push('sp:wide'); return out.filter((k) => per(k) <= -8);
  }
  const legLeaks = (l) => { const m = l.p?.m || {}; return l.line || !l.pl ? [] : leaks({ stat: l.stat, price: l.price, ev: l.ev, starter: l.starter, spread: m.yesAsk != null && m.yesBid != null ? m.yesAsk - m.yesBid : null }); };
  /** the same bet as Visionary knows it */
  const legOf = (L) => { const g = STATE.games.get(L.gameId); if (!g || L.kind !== 'prop') return null; return VISION.read(g).legs.find((x) => x.p.id === L.id || (x.p.ticker === L.ticker && L.yes)) || null; };
  /** a line on the same player, else in the same game, that is at least 1¢ a contract better and has no leak */
  function better(L) {
    const g = STATE.games.get(L.gameId), l = legOf(L); if (!g || !g.date) return null; const ev = l?.ev ?? null, ok = (x) => x.price != null && x.ev != null && x.p.id !== L.id && !legLeaks(x).length && x.ev > (ev ?? -0.03) + 0.0099, val = (x) => x.ev / (x.price + U.fee(x.price)), top = (A) => A.sort((a, b) => val(b) - val(a))[0] || null, R = VISION.read(g).legs.filter(ok);
    return top(R.filter((x) => x.pl.espnId === L.m?.espnId)) || top(R.filter((x) => x.starter && x.fair >= 0.4));
  }
  function leakHTML(legs) {
    const out = []; for (const L of legs) { const l = legOf(L); if (!l) continue; const k = legLeaks(l); if (k.length) out.push({ L, l, k }); } if (!out.length) return '';
    const one = legs.length === 1 && better(legs[0]); if (one) { S.swap = one; }
    return `<div class="leak"><b>${legs.length > 1 ? `${out.length} leg${out.length > 1 ? 's' : ''} in this ticket leak money` : 'This type of bet leaks money'}</b>${out.slice(0, 3).map((x) => `<span>${legs.length > 1 ? `<b>${E(x.L.who)} ${E(x.L.sel)}:</b> ` : ''}${x.k.slice(0, 2).map((k) => `${LT[k]} lost ${Math.abs(per(k))}¢ of every dollar this season`).join('. ')}.</span>`).join('')}${one ? `<button class="gbtn blue sm" data-swap>${one.ev >= MIN ? `Better: ${E(VISION.nameOf(one))} at ${C(one.price)} (${P(one.fair)} real)` : `Closer to fair: ${E(VISION.nameOf(one))}, worth it at ${C(Math.floor(U.breakEven(Math.max(0, one.fair - MIN)) * 100) / 100)} or less`}</button>` : legs.length === 1 ? '<span>Nothing in this game beats it right now. Passing is fine.</span>' : ''}</div>`;
  }

  // ---------- 2 stake coach ----------
  const LIM = { single: 0.02, ticket: 0.01, game: 0.04, night: 0.08 };
  const bets = () => MYB._state().bets, cost = (p) => p + U.fee(p);
  function bank() {
    const b = U.store.get(K('bank'), null); if (!b || !(b.start > 0)) return null; let won = 0, open = 0;
    for (const x of bets()) { if (!(x.n > 0)) continue; const s = x.done ? (x.legs.some((L) => L.last?.status === 'lost') ? 'lost' : 'hit') : 'open'; if (s === 'open') open += x.n * cost(x.paid); else if (x.at >= b.at) won += x.n * ((s === 'hit' ? 1 : 0) - cost(x.paid)); }
    return { start: b.start, at: b.at, now: Math.max(0, b.start + won), won, open };
  }
  const setBank = (v) => { const x = parseFloat(String(v).replace(/[$,\s]/g, '')); if (!(x > 0) || x > 1e7) return false; U.store.set(K('bank'), { start: x, at: Date.now() }); return true; };
  /** p: real chance, price: ask, gids: games in it, tix: a parlay. Quarter Kelly, then the caps: one bet, one game, one night. */
  function stake({ p, price, gids = [], dateKey, tix, proven, min = MIN }) {
    const B = bank(); if (!B || p == null || !(price > 0)) return null; const c = cost(price), ev = Math.max(p - c, proven ? Math.min(0.02, proven / 200) : -1); // a tested recipe counts at half its record, 2¢ at most
    if (ev < (proven ? 0.004 : min) - 1e-9) return { n: 0, usd: 0, pct: 0, B, why: ev <= 0 ? 'No edge at this price, so the coach’s stake is $0.' : min >= 0.04 ? 'Ordinary edges bought in the last three hours lost money in testing, so the stake is $0.' : `The edge is under ${Math.round(min * 100)}¢. Gaps that small made nothing in testing, so the stake is $0.` };
    const kel = 0.25 * ev / (1 - c), cap = tix ? LIM.ticket : LIM.single; let game = 0, night = 0;
    for (const x of bets()) { if (x.done || !(x.n > 0)) continue; const v = x.n * cost(x.paid); if (x.legs.some((L) => gids.includes(L.gameId))) game += v; if (!dateKey || x.legs.some((L) => L.dateKey === dateKey)) night += v; }
    const room = [['bet', Math.min(kel, cap) * B.now, kel > cap ? `capped at ${cap * 100}% a ${tix ? 'parlay' : 'bet'}` : ''], ['game', LIM.game * B.now - game, `you already have ${$$(game)} on this game`], ['night', LIM.night * B.now - night, `you already have ${$$(night)} riding tonight`]].sort((a, b) => a[1] - b[1])[0], n = Math.max(0, Math.floor(room[1] / c + 1e-9));
    return { n, usd: n * c, pct: n * c / B.now, B, why: n ? room[2] : room[0] === 'bet' ? 'One contract is already more than this edge deserves for your bankroll.' : `Sit this one out: ${room[2]}.` };
  }
  const stakeHTML = (o) => { const s = stake(o); if (!s) return '<button class="stk ask" data-ctab="money">Set your bankroll to see how much to bet</button>'; return s.n ? `<p class="stk"><b>Stake ${$$(s.usd)}</b><span>${s.n} contract${s.n > 1 ? 's' : ''} · ${(s.pct * 100).toFixed(1)}% of ${$$(s.B.now, 0)}${s.why ? ` · ${E(s.why)}` : ''}</span></p>` : `<p class="stk no"><b>Stake $0</b><span>${E(s.why)}</span></p>`; };
  const legStake = (l) => (l.price == null || l.live ? '' : stakeHTML({ p: l.fair, price: l.price, min: l.min, gids: [l.g.id], dateKey: l.g.dateKey }));

  // ---------- 3 combo check ----------
  const quotes = () => { const L = U.store.get(K('cq'), []); return Array.isArray(L) ? L.filter((x) => x && x.b > 0 && x.q > 0) : []; };
  const markup = () => { const L = quotes(); return L.length ? { n: L.length, m: U.mean(L.map((x) => x.q / x.b - 1)) } : null; };
  function check(t, q) {
    const c = cost(q), ev = t.p - c, okR = !!t.rec && !t.late && t.rec[3] > 0 && t.lim != null && q <= t.lim + 1e-9, lim = Math.max(t.lim && t.rec && !t.late ? t.lim : 0, Math.floor(U.breakEven(Math.max(0, t.p - MIN)) * 100) / 100);
    return { buy: ev >= MIN - 1e-9 || okR, ev, lim, over: t.ask ? q / t.ask - 1 : null, rec: okR && ev < MIN - 1e-9, q };
  }
  function verdictHTML(t, v) {
    const q = num(v); if (q == null) { const m = markup(); return `<small>${m && m.n >= 3 && t.ask ? `Your last ${m.n} quotes ran ${U.signed(m.m * 100, 0)}% over the legs, so expect about ${C(t.ask * (1 + m.m), 0)}.` : 'Robinhood sets its own combo price. Build it there, type the price here before you buy.'}</small>`; }
    const r = check(t, q), ov = r.over == null ? '' : Math.abs(r.over) < 0.005 ? 'Same as the legs multiplied. ' : `Robinhood charges ${Math.abs(r.over * 100).toFixed(0)}% ${r.over > 0 ? 'more' : 'less'} than the legs multiplied. `;
    return `<div class="vd ${r.buy ? 'buy' : 'skip'}"><b>${r.buy ? 'Buy' : 'Skip'}</b><span>${ov}${r.buy ? (r.rec ? 'Inside the price range that finished ahead in testing.' : `${P(t.p)} real against ${C(cost(q))} with fees: ${U.signed(r.ev * 100, 1)}¢ a contract.`) : r.lim >= 0.02 ? `It costs ${C(cost(q))} with fees for a ${P(t.p)} chance. Worth it at ${C(r.lim)} or less.` : 'No price makes this one worth it.'}</span></div>${r.buy ? stakeHTML({ p: t.p, price: q, gids: t.gids, dateKey: t.dk, tix: true, proven: r.rec ? t.rec[3] : 0 }) : ''}`;
  }
  const T = new Map(); // tickets on screen, by id
  function checkHTML(id, t) { T.set(id, t); const v = S.q.get(id) || ''; return `<div class="cq"><label>Robinhood’s combo price<span class="cq-i"><input class="qin" data-cq="${E(id)}" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="${t.ask ? Math.round(t.ask * 100) : ''}" value="${E(v)}" aria-label="Robinhood’s combo price in cents"><i>¢</i></span></label><div class="cq-o">${verdictHTML(t, v)}</div></div>`; }
  function saveQuote(id) { const t = T.get(id), q = num(S.q.get(id)); if (!t || q == null || !(t.ask > 0)) return; const L = quotes(), o = L.find((x) => x.id === id && Date.now() - x.at < 36e5); if (o) Object.assign(o, { q, b: t.ask, at: Date.now() }); else L.push({ id, at: Date.now(), q, b: t.ask, n: t.n, s: t.gids.length === 1 ? 1 : 0 }); U.store.set(K('cq'), L.slice(-200)); }
  const quoteFor = (id) => num(S.q.get(id));

  // ---------- 1 report card ----------
  const code = (tk) => (tk.startsWith('RH-') ? tk.slice(3, 16) : tk.split('-')[1] || '');
  const logs = () => { const L = U.store.get(K('clog'), []); return Array.isArray(L) ? L.filter((x) => x && Array.isArray(x.l) && x.l.length) : []; };
  /** write down each pick the first time the app shows it as a buy, with the price at that moment */
  function note(one) {
    if (NET.isDemo()) return; const L = logs(), have = new Set(L.map((x) => x.id)), G = STATE.list.filter((g) => g.state === 'pre' && g.date > Date.now() && g.date - Date.now() < 14 * 36e5).filter((g, i, A) => one == null || i === one % A.length); let dirty = false;
    const add = (id, s, a, p, t, l) => { if (have.has(id) || !(a > 0) || l.some((x) => /^(CUSTOM|BOOK|MODEL)/.test(x[0]))) return; have.add(id); L.push({ id, s, at: Date.now(), a: +a.toFixed(4), p: +p.toFixed(3), t, l }); dirty = true; };
    const leg = (l) => [l.p.ticker, l.p.yes === false ? 0 : 1, +(+l.price).toFixed(3), l.pl?.espnId || 0, l.stat || '', l.k || 0, l.g.id];
    if (!G.length) return; for (const l of VISION.singles(G).priced) if (l.ev >= (l.min ?? MIN) && l.p?.ticker) add('p' + l.p.id, l.fast ? 'fast' : PICKS.nextUp(l.pl, l.stat) ? 'nmu' : 'pick', l.price, l.fair, VISION.nameOf(l), [leg(l)]);
    for (const g of G) { const c = VISION.bestOf(g); if (c?.rec && c.ask > 0) add('t' + g.id, 'tix', c.ask, c.p, `${g.away.abbr}@${g.home.abbr} ${c.n}-leg`, c.legs.map(leg)); }
    if (dirty) U.store.set(K('clog'), L.slice(-600));
  }
  const betRow = (b) => ({ id: b.id, s: 'bet', bet: b, at: b.at, a: b.paid, t: b.type === 'parlay' ? `${b.legs.length}-leg parlay` : `${b.legs[0].who} ${b.legs[0].sel}`, l: b.legs.map((L) => [L.ticker || '', L.yes ? 1 : 0, L.paid ?? L.ask0, L.m?.espnId || 0, L.m?.stat || '', L.m?.th?.k || 0, L.gameId]) });
  const swap = (c) => c.slice(0, 7) + c.slice(10, 13) + c.slice(7, 10);
  /** closing price of one leg: [middle, ask] of the side bought */
  function closeOf(l) { const x = S.close.get(code(l[0])); if (!x || x === 1) return null; const q = l[0].startsWith('RH-') ? x.r?.[l[0].slice(3).replace(/_/g, '|')] : x.k?.[l[0]]; if (!q || q[0] == null || q[1] == null) return null; const b = q[0] / 100, a = q[1] / 100, m = (a + b) / 2, ra = l[1] ? q[3] : q[2] != null ? 100 - q[2] : null; return [l[1] ? m : 1 - m, ra > 0 ? ra / 100 : l[1] ? a : 1 - b]; }
  function wonOf(l) { const r = S.res.get(code(l[0])), w = r && r !== 1 ? r[l[0]] : null; if (w != null) return l[1] ? w : 1 - w; const g = STATE.games.get(l[6]); if (g?.state !== 'post' || !l[3] || !l[5]) return null; const p = STATE.box.get(g.id)?.byEspn?.get(l[3]); return p ? (MODEL.statVal(p, l[4]) >= l[5] ? 1 : 0) : null; }
  async function settle() {
    if (S.busy || NET.isDemo()) return; S.busy = true;
    try {
      const L = logs(), B = bets().map(betRow), want = new Set(), wr = new Set(); let dirty = false;
      const tip = (l) => { const c = code(l[0]), m = c.match(/^(\d\d)([A-Z]{3})(\d\d)/); return STATE.games.get(l[6])?.date || (m ? Date.parse(`${m[2]} ${m[3]} 20${m[1]} 12:00 GMT-0500`) : 0); };
      const store = U.store.get(K('ccl'), {}) || {};
      for (const x of [...L, ...B]) { const s = x.bet ? store[x.id] : x; if (!s?.c) for (const l of x.l) if (l[0] && !S.close.has(code(l[0])) && Date.now() - tip(l) > 4 * 60e3 && Date.now() - tip(l) < 40 * 864e5) want.add(code(l[0])); if (!x.bet && x.w == null) for (const l of x.l) if (!S.res.has(code(l[0])) && Date.now() - tip(l) > 9 * 36e5 && Date.now() - tip(l) < 20 * 864e5) wr.add(code(l[0])); }
      const grab = async (branch, set, M) => { for (const c of [...set].slice(0, 6)) { let j = await file(branch, c + '.json'); if (!j) j = await file(branch, swap(c) + '.json'); M.set(c, j || 1); if (!j) setTimeout(() => M.delete(c), 12 * 60e3); } };
      await Promise.all([grab('closes', want, S.close), grab('results', wr, S.res)]);
      for (const x of [...L, ...B]) { const o = x.bet ? store[x.id] || {} : x;
        if (!o.c) { const Q = x.l.map(closeOf); if (Q.every(Boolean)) { o.c = +Q.reduce((a, q) => a * q[0], 1).toFixed(4); o.ca = +Q.reduce((a, q) => a * q[1], 1).toFixed(4); if (x.bet) store[x.id] = o; dirty = true; } }
        if (!x.bet && x.w == null) { const W = x.l.map(wonOf); if (W.some((w) => w === 0)) x.w = 0; else if (W.every((w) => w === 1)) x.w = 1; if (x.w != null) dirty = true; } }
      if (dirty) { U.store.set(K('clog'), L); U.store.set(K('ccl'), store); }
    } finally { S.busy = false; }
  }
  /** a started game's picks: the ones this phone showed before tip, plus the ones the saved closing prices make with the same rules */
  function tip(g) {
    if (NET.isDemo()) return []; const rec = INTEL.get(g.id), key = U.kalshiDateCode(g.dateKey) + g.away.code + g.home.code, out = new Map(); if (!rec || !key) return [];
    if (!S.close.has(key)) { S.close.set(key, 1); file('closes', key + '.json').then((j) => j || file('closes', swap(key) + '.json')).then((j) => { if (j) S.close.set(key, j); else setTimeout(() => S.close.delete(key), 3 * 60e3); }).catch(() => S.close.delete(key)); }
    const put = (tk, id, stat, k, a, tag) => { const pl = rec.players.get(String(id)); if (!pl || !(k > 0) || out.has(tk)) return; const o = [...out.values()].filter((x) => x.id === id && x.stat === stat); if (o.length) return; out.set(tk, { id, name: pl.name, pl, stat, k, a, tag }); };
    for (const x of logs()) if (x.s !== 'tix' && x.l.length === 1 && x.l[0][6] === g.id && x.l[0][5]) put(x.l[0][0], x.l[0][3], x.l[0][4], x.l[0][5], x.a, { nmu: 'next man up', fast: 'fast pick' }[x.s]);
    const c = S.close.get(key);
    if (c && c !== 1) { const L = []; for (const m of KALSHI.marketsFor(g.kkey)) { const q = c.k?.[m.ticker]; if (m.kind !== 'prop' || m.prot || !m.th?.k || !q || q.length < 4 || !(q[3] > 0) || !(q[0] > 0) || q[1] - q[0] > 10) continue; const pl = m.espnId ? rec.players.get(m.espnId) : null, up = pl && PICKS.nextUp(pl, m.stat); if (!up) continue; const f = MODEL.propPregameProb(pl.proj, m.stat, m.th); if (!f) continue; const p = PICKS.tested(INTEL.calP(m.stat, f.p, pl.ctx?.season), (q[0] + q[1]) / 200, 0, false, up), a = q[3] / 100, ev = p - a - U.fee(a); if (ev >= MIN && p >= 0.3) L.push({ m, pl, a, ev }); } L.sort((x, y) => y.ev - x.ev).forEach((x) => put(x.m.ticker, x.pl.espnId, x.m.stat, x.m.th.k, x.a, 'next man up')); }
    const post = g.state === 'post', B = STATE.box.get(g.id)?.byEspn;
    return [...out.values()].slice(0, 8).map((x) => { const b = B?.get(x.id), v = b ? MODEL.statVal(b, x.stat) : null, done = v != null && v >= x.k; let p = null; if (!done && !post) { try { p = PICKS.priceSide({ m: VISION.mkt(x.pl, x.stat, x.k), yes: true, pside: x.pl.side }, g)?.fair ?? null; } catch { /* not priced */ } } return { ...x, v, p, st: done ? 'hit' : post ? 'lost' : 'on' }; });
  }
  /** rows → one grade: bought cheaper than the final price?, and what the final price says each contract was worth */
  function grade(R) {
    const X = R.filter((x) => x.c > 0), W = R.filter((x) => x.w != null), n = X.length; if (!n) return { n, all: R.length, w: W.length, won: U.sum(W.map((x) => x.w)), real: W.length ? U.mean(W.map((x) => x.w - cost(x.a))) : null };
    const v = X.map((x) => x.c - cost(x.a)), m = U.mean(v), sd = Math.sqrt(U.mean(v.map((z) => (z - m) ** 2))) || 0.03, se = Math.max(sd, 0.02) / Math.sqrt(n);
    return { n, all: R.length, cheaper: X.filter((x) => x.ca > x.a + 0.004).length, same: X.filter((x) => Math.abs(x.ca - x.a) <= 0.004).length, move: U.mean(X.map((x) => x.ca - x.a)), skill: m, lo: m - 1.645 * se, hi: m + 1.645 * se, w: W.length, won: U.sum(W.map((x) => x.w)), exp: U.sum(W.map((x) => x.c || x.p || 0)), real: W.length ? U.mean(W.map((x) => x.w - cost(x.a))) : null };
  }
  const say = (g, who) => (!g.n ? 'Grades appear after tip-off, once the final prices are in.' : g.n < 15 ? `Too early to judge: ${g.n} graded so far, 15 needed for a first read.` : g.lo > 0 ? `${who} beat the final price by more than the fees. That is what a real edge looks like, whatever the short-term results say.` : g.hi < 0 ? `${who} cost more than the final price said they were worth. Expect to lose at this rate, even after a lucky week.` : g.move > 0 ? 'Bought a bit cheaper than the final price, but not yet by enough to cover the fees for sure.' : 'About the same as the final price, so the fees are winning for now.');
  function gradeHTML(title, R, who) {
    const g = grade(R); return `<h4 class="vh"><i></i>${title}</h4>${g.n ? `<div class="tkt-n"><span><label>Bought cheaper</label><b class="${g.cheaper * 2 > g.n - g.same ? 'ok' : ''}">${g.cheaper} of ${g.n}</b></span><span><label>Price moved</label><b class="${g.move > 0 ? 'ok' : g.move < 0 ? 'bad' : ''}">${U.signed(g.move * 100, 1)}¢</b></span><span><label>Worth after fees</label><b class="${g.skill > 0 ? 'ok' : 'bad'}">${U.signed(g.skill * 100, 1)}¢</b></span></div>` : ''}<p class="stress ${g.n >= 15 && g.lo > 0 ? 'ok' : 'thin'}">${say(g, who)}${g.w ? ` <b>${g.won} of ${g.w}</b> won${g.real != null ? `, ${U.signed(g.real * 100, 1)}¢ a contract so far` : ''}.` : ''}</p>`;
  }
  const rows = () => { const st = U.store.get(K('ccl'), {}) || {}, B = bets().map((b) => { const x = betRow(b); return { ...x, ...(st[b.id] || {}), p: b.p0, w: b.done ? (b.legs.some((L) => L.last?.status === 'lost') ? 0 : 1) : null }; }); return { L: logs(), B }; };
  const TY = { fast: 'Fast picks', nmu: 'Next man up', pick: 'Other single picks', tix: 'Best parlays' };
  /** the reader's own losing bet types */
  function mine(B) {
    const by = new Map(), add = (k, x) => (by.get(k) || by.set(k, []).get(k)).push(x);
    for (const x of B.filter((x) => x.w != null)) { const b = x.bet; if (b.type === 'parlay') { add(`${Math.min(5, b.legs.length)}${b.legs.length >= 5 ? '+' : ''}-leg parlays`, x); if (b.legs.some((L) => /^(stl|blk)$/.test(L.m?.stat))) add('Parlays with steals or blocks', x); } else { const st = b.legs[0].m?.stat; add(st ? { pts: 'Points', reb: 'Rebounds', ast: 'Assists', fg3m: 'Threes', stl: 'Steals', blk: 'Blocks' }[st] || 'Other props' : 'Game lines', x); if (b.paid < 0.3) add('Singles under 30¢', x); } }
    return [...by].map(([k, X]) => ({ k, n: X.length, won: U.sum(X.map((x) => x.w)), per: U.sum(X.map((x) => x.w - cost(x.a))) / U.sum(X.map((x) => cost(x.a))) })).sort((a, b) => a.per - b.per);
  }
  function reportHTML() {
    const { L, B } = rows(), M = mine(B), rec = [...L].reverse().filter((x) => x.c).slice(0, 12), q = markup();
    return `<section class="window vg"><div class="titlebar"><span class="tb-t">Report card</span></div><div class="vbody">
      <p class="nb">The last price before tip is the best forecast there is. Buying below it, again and again, is skill, and it shows in weeks. Wins and losses alone need about a thousand bets.</p>
      ${gradeHTML('Your bets', B, 'Your bets')}${gradeHTML('The app’s picks', L, 'The app’s picks')}
      ${L.length ? `<div class="gtab"><div class="gt h"><span>By type</span><span>Graded</span><span>Cheaper</span><span>Worth</span></div>${Object.keys(TY).map((s) => { const X = L.filter((x) => x.s === s); if (!X.length) return ''; const g = grade(X); return `<div class="gt"><span>${TY[s]}</span><span>${g.n}/${g.all}</span><span>${g.n ? g.cheaper : '—'}</span><span class="${g.skill > 0 ? 'pos' : g.skill < 0 ? 'neg' : ''}">${g.n ? U.signed(g.skill * 100, 1) + '¢' : '—'}</span></div>`; }).join('')}</div>` : '<p class="muted">The app writes down each pick the moment it becomes a buy. Nothing yet.</p>'}
      ${rec.length ? `<details class="more"${S.open.has('rc') ? ' open' : ''} data-cop="rc"><summary>Latest grades</summary><div class="gtab"><div class="gt h"><span>Pick</span><span>Paid</span><span>Final</span><span>Result</span></div>${rec.map((x) => `<div class="gt"><span>${E(x.t)}</span><span>${C(x.a)}</span><span class="${x.ca > x.a + 0.004 ? 'pos' : x.ca < x.a - 0.004 ? 'neg' : ''}">${C(x.ca)}</span><span>${x.w == null ? '…' : x.w ? '✓' : '✕'}</span></div>`).join('')}</div></details>` : ''}
      ${M.length ? `<h4 class="vh"><i></i>Your bets by type</h4><div class="gtab"><div class="gt h"><span>Type</span><span>Bets</span><span>Won</span><span>Per $1</span></div>${M.map((x) => `<div class="gt"><span>${E(x.k)}</span><span>${x.n}</span><span>${x.won}</span><span class="${x.per >= 0 ? 'pos' : 'neg'}">${U.signed(x.per * 100, 0)}¢</span></div>`).join('')}</div>${M[0].n >= 5 && M[0].per < -0.1 ? `<p class="stress thin"><b>${E(M[0].k)}</b> is your biggest leak so far${M[0].n < 30 ? ', though luck still plays a big part at this count' : ''}.</p>` : ''}` : ''}
      <h4 class="vh"><i></i>Where the money leaks, season-wide</h4><div class="gtab"><div class="gt h two"><span>Bet type</span><span>Lost per $1</span></div>${Object.keys(LT).sort((a, b) => per(a) - per(b)).map((k) => `<div class="gt two"><span>${LT[k]}</span><span class="neg">${Math.abs(per(k))}¢</span></div>`).join('')}</div>
      <p class="muted small">Buying every prop of that type at Robinhood’s cost. The app keeps steals and blocks out of its tickets and warns you before you add a leaky bet.</p>
      ${q ? `<h4 class="vh"><i></i>Robinhood’s combo markup</h4><p class="stress">Across ${q.n} quote${q.n > 1 ? 's' : ''} you typed in, its combo price ran <b>${U.signed(q.m * 100, 1)}%</b> against the legs multiplied.${q.m > 0.06 ? ' That is enough to wipe out most parlay edges: singles are the better buy.' : ''}</p>` : ''}</div></section>`;
  }

  // ---------- money page ----------
  function moneyHTML() {
    const B = bank(), O = bets().filter((b) => !b.done), noN = O.filter((b) => !(b.n > 0)).length, k = STATE.todayKey, tn = U.sum(O.filter((b) => b.n > 0 && b.legs.some((L) => L.dateKey === k)).map((b) => b.n * cost(b.paid)));
    const by = new Map(); for (const b of O) if (b.n > 0) for (const g of new Set(b.legs.map((L) => `${L.away}@${L.home}`))) by.set(g, (by.get(g) || 0) + b.n * cost(b.paid));
    return `<section class="window vg"><div class="titlebar"><span class="tb-t">Bankroll</span></div><div class="vbody">
      <div class="cq bk"><label>${B ? 'Reset my betting bankroll' : 'Money you can afford to lose, set aside for betting'}<span class="cq-i"><i>$</i><input class="qin" id="bankIn" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="${B ? Math.round(B.now) : 500}" aria-label="Bankroll in dollars"><button class="gel xs" data-bank>Save</button></span></label></div>
      ${B ? `<div class="tkt-n"><span><label>Now</label><b>${$$(B.now, 0)}</b></span><span><label>Since start</label><b class="${B.won >= 0 ? 'ok' : 'bad'}">${B.won >= 0 ? '+' : ''}${$$(B.won)}</b></span><span><label>Riding</label><b class="hi">${$$(B.open)}</b></span></div>
        <h4 class="vh"><i></i>Tonight</h4><div class="risk" role="img" aria-label="${$$(tn)} of ${$$(LIM.night * B.now)} at risk"><i class="${tn > LIM.night * B.now ? 'over' : ''}" style="width:${U.clamp(tn / (LIM.night * B.now) * 100, 0, 100)}%"></i></div><p class="stress ${tn > LIM.night * B.now ? 'thin' : ''}">${$$(tn)} of a ${$$(LIM.night * B.now)} nightly limit.${tn > LIM.night * B.now ? ' <b>You are over it. No more bets tonight.</b>' : ''}${[...by].filter(([, v]) => v > LIM.game * B.now).map(([g, v]) => ` <b>${E(g)}</b> alone carries ${$$(v)}, over the ${$$(LIM.game * B.now)} limit for one game.`).join('')}</p>${noN ? `<p class="muted small">${noN} open bet${noN > 1 ? 's have' : ' has'} no contract count, so ${noN > 1 ? 'they are' : 'it is'} not included.</p>` : ''}` : ''}
      <h4 class="vh"><i></i>The rules it follows</h4><ul class="bul"><li>Bigger edge, bigger stake: a quarter of the size that math calls optimal, because our edges are estimates.</li><li>Never more than <b>2%</b> on a single or <b>1%</b> on a parlay.</li><li>Bets on the same game rise and fall together, so together they stop at <b>4%</b>.</li><li>One night stops at <b>8%</b>.</li><li>No edge, no stake. The app says $0 instead of finding you action.</li></ul>
      <p class="stress">Why so small? With no edge at all, betting 10% a time cut the bankroll in half in <b>92%</b> of our simulated seasons. At 2% it was <b>34%</b>, and with this quarter-size rule almost never.</p></div></section>`;
  }
  const TABS = [['bets', 'Bets'], ['money', 'Money'], ['report', 'Report'], ['edges', 'Edges']];
  const tabsHTML = () => `<div class="segs big four">${TABS.map(([k, t]) => `<button class="${S.tab === k ? 'on' : ''}" data-ctab="${k}" aria-pressed="${S.tab === k}"><b>${t}</b></button>`).join('')}</div>`;
  const pane = () => ({ money: moneyHTML, report: reportHTML, edges: edgesHTML }[S.tab]?.() || '');

  const typing = () => !!document.activeElement?.classList?.contains('qin');
  let turn = 0, noteAt = 0;
  function tick() { // one game every few seconds, so the bookkeeping never makes the screen stutter
    const t = Date.now(); if (t - noteAt > 4000) { noteAt = t; try { note(turn++); } catch { /* next time */ } }
    if (t - S.at < 20e3) return; S.at = t; loadLab().catch(() => { }); settle().catch(() => { S.busy = false; });
  }
  function init() {
    document.addEventListener('input', (e) => { const el = e.target.closest?.('[data-cq]'); if (!el) return; const id = el.dataset.cq; S.q.set(id, el.value); const o = el.closest('.cq').querySelector('.cq-o'), t = T.get(id); if (o && t) o.innerHTML = verdictHTML(t, el.value); });
    document.addEventListener('change', (e) => { const el = e.target.closest?.('[data-cq]'); if (el) saveQuote(el.dataset.cq); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList?.contains('qin')) { if (e.target.id === 'bankIn') document.querySelector('[data-bank]')?.click(); e.target.blur(); } });
    document.addEventListener('toggle', (e) => { const k = e.target.dataset?.cop; if (k) S.open[e.target.open ? 'add' : 'delete'](k); }, true);
    document.addEventListener('click', (e) => {
      const t = e.target.closest?.('[data-ctab]'); if (t) { S.tab = t.dataset.ctab; if (/^#game-/.test(location.hash)) location.hash = ''; VIEWS.show('bets'); MYB.render(true); window.scrollTo(0, 0); return; }
      if (e.target.closest?.('[data-bank]')) { const i = document.querySelector('#bankIn'); if (setBank(i.value)) { i.blur(); i.value = ''; MYB.toast('Bankroll saved'); MYB.render(true); } else MYB.toast('Type a dollar amount, like 500'); return; }
      if (e.target.closest?.('[data-swap]') && S.swap) { const l = S.swap, [who, sel] = UI.heading(l.p, l.g); MYB.openAdd({ mode: 'pick', legs: [MYB.legFrom(l.p, l.g)], ask: l.price ?? null, title: who, sub: `${sel} · ${l.g.away.abbr}@${l.g.home.abbr}` }); }
    });
  }
  return { tip, init, tick, on, rule, matches, leaks, legLeaks, leakHTML, better, legOf, per, LT, bank, setBank, stake, stakeHTML, legStake, check, checkHTML, quoteFor, markup, grade, rows, note, settle, tabsHTML, pane, typing, num, S, LIM };
})();
