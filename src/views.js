/* ============================================================
   views.js — the tabs (Courts, Visionary, Favorites, Buddy,
   My Bets), the dock, live box score, odds chart, comeback radar
   panels, alerts, wallpaper and the loading screen
   ============================================================ */

const VIEWS = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = U.esc, P = (x) => (x == null || !isFinite(x) ? '—' : Math.round(x * 100) + '%'), C = (x) => (x == null || !isFinite(x) ? '—' : Math.round(x * 100) + '¢');
  const last = (n) => VISION.last(n), set = (el, h) => { if (el && el._h !== h) { el._h = h; el.innerHTML = h; return true; } return false; };
  let cur = 'games', touchAt = 0; const scroll = {}, touching = () => Date.now() - touchAt < 1100;
  const REG = new Map(), TIX = new Map(); // what the + and star buttons on screen refer to
  const TABS = { games: '#gamesWrap', vision: '#visionView', favs: '#favsView', buddy: '#buddyView', bets: '#betsView' };

  function show(name, keep) {
    if (!TABS[name]) name = 'games';
    if (cur !== name) scroll[cur] = window.scrollY;
    cur = name; document.body.dataset.tab = name;
    for (const k in TABS) $(TABS[k]).hidden = k !== name;
    $('#dates').hidden = !(name === 'games' || name === 'vision');
    $$('#dock [data-t]').forEach((b) => { b.classList.toggle('on', b.dataset.t === name); b.setAttribute('aria-current', b.dataset.t === name ? 'page' : 'false'); });
    MYB.setView(name === 'bets'); render(true);
    window.scrollTo(0, keep ? 0 : scroll[name] || 0);
    if (name === 'buddy') chatOpen();
  }
  function render(force) {
    if (cur === 'games') renderRadar(); else if (cur === 'vision') renderVision(force); else if (cur === 'favs') renderFavs(force); else if (cur === 'buddy' && force) renderChat();
  }

  // saved filters: only values the page knows, so an old or damaged save cannot blank the tab
  function savedF() { const f = U.store.get('vfilter', {}) || {}, ok = { tab: ['tix', 'picks', 'read'], risk: ['all', 'safe', 'balanced', 'bold', 'long'], n: [0, 3, 4, 5], mix: ['any', 'one', 'mix'], sort: ['edge', 'hit', 'pay'] }, o = {}; for (const k in ok) if (ok[k].includes(f[k])) o[k] = f[k]; return o; }
  const VS = { gid: 'all', f: new Set(), open: new Set(), all: false, ...{ tab: 'tix', risk: 'all', n: 0, mix: 'any', sort: 'edge' }, ...savedF() };
  const f1 = (x) => (+x).toFixed(1);

  // ---------- shared pieces ----------
  const star = (l) => (l.pl ? `<button class="star${FAVS.has({ id: l.pl.espnId, stat: l.stat, k: l.k }) ? ' on' : ''}" data-star="${E(l.pl.espnId)}|${l.stat}|${l.k}|${E(l.pl.name)}" aria-label="Save to Favorites"></button>` : '');
  const STATE_T = { lock: ['LOCKED', 'g'], wait: ['WAITING ON PRICE', 'a'], priced: ['TOO PRICEY', 'r'], watch: ['WATCH', 'b'] };
  function legHTML(l, o = {}) {
    const id = l.g.id + '|' + l.p.id; REG.set(id, l);
    const [who, sel] = l.line ? [l.p.label, ''] : [l.pl.name, l.stat === 'dd' ? 'Double-double' : `${l.k}+ ${MODEL.LABEL[l.stat]}`], st = STATE_T[l.state];
    return `<div class="leg${o.mini ? ' mini' : ''}">${UI.avatarHTML(l.p, l.g)}<div class="leg-m"><b>${E(who)}</b><span>${E(sel)}${st && !o.mini && !o.edge ? ` <em class="tag ${st[1]}">${st[0]}</em>` : ''}</span><small>${o.gm ? `${E(l.g.away.abbr)}@${E(l.g.home.abbr)} · ` : ''}${l.price != null ? `${o.edge && !o.top ? `Real <b>${P(l.fair)}</b> vs ask <b>${C(l.price)}</b>` : `Ask <b>${C(l.price)}</b>${o.mini || o.top ? '' : ` · max ${C(l.buy)}`}`}${o.form && l.h ? `<br>${o.top ? 'L10' : 'Last 10'} <b>${l.h.l10.h}/${l.h.l10.n}</b> · season <b>${l.h.season.h}/${l.h.season.n}</b>` : ''}` : l.p?.thin ? `No real price yet: ${C(l.p.thin.bid)} bid, ${C(l.p.thin.ask)} ask` : (l.buy >= 0.03 ? `Buy at <b>${C(l.buy)}</b> or less when it posts` : 'Wait for Kalshi’s price')}</small></div><div class="leg-p">${o.top && l.ev != null ? `<b>${P(l.fair)}</b><small><i class="${l.ev >= 0 ? 'pos' : 'neg'}">${U.signed(l.ev * 100, 1)}¢ edge</i></small></div>` : o.edge && l.ev != null ? `<b class="${l.ev >= VISION.MIN ? 'ok' : l.ev > 0 ? '' : 'bad'}">${U.signed(l.ev * 100, 1)}¢</b><small>${l.ev >= VISION.MIN ? 'edge' : 'pass'}</small></div>` : `<b>${P(l.fair)}</b><small>${l.ev == null ? 'true' : o.mini ? `<i class="${l.fair > l.price ? 'pos' : 'neg'}">${U.signed((l.fair - l.price) * 100, 1)}¢ vs ask</i>` : `<i class="${l.ev >= 0 ? 'pos' : 'neg'}">${U.signed(l.ev * 100, 1)}¢ EV</i>`}</small></div>`}${o.noadd ? '' : `<div class="leg-a">${o.mini ? '' : star(l)}<button class="addb${MYB.has(l.p.id) ? ' on' : ''}" data-vadd="${E(id)}" aria-label="Add to My Bets or a parlay"><i class="pl"></i><i class="ck"></i></button></div>`}</div>`;
  }
  const dirTag = (c) => { const G = [...new Set(c.legs.map((l) => l.g))]; return G.length === 1 ? `${E(G[0].away.abbr)} @ ${E(G[0].home.abbr)}` : `${G.length} games`; };
  const kurl = (l) => { const m = KALSHI.marketsFor(l.g.kkey).find((x) => x.ticker === l.p.ticker), ev = (m?.event || l.p.m?.event || '').toLowerCase(), sr = ev.split('-')[0]; return ev ? `https://kalshi.com/markets/${sr}/event/${ev}` : 'https://kalshi.com/sports/basketball'; };
  /** one leg's case: separate facts from separate sources, then the best argument against it */
  function caseHTML(l) {
    const c = VISION.caseFor(l);
    return `<div class="case"><h5>${E(VISION.nameOf(l))}<span>${P(l.fair)}${l.price != null ? ` vs ${C(l.price)}` : ''}</span></h5><ul class="bul">${c.pro.slice(0, 5).map(([k, x]) => `<li class="g"><b>${E(k)}</b> ${E(x)}</li>`).join('')}${c.con.map((x) => `<li class="b"><b>Against</b> ${E(x)}</li>`).join('')}</ul></div>`;
  }
  /** how good a game's best ticket is, in numbers: this ticket, then the same recipe's record at real prices */
  function bestHTML(c, max) {
    const pay = `$10 returns $${(10 / c.cost).toFixed(0)} if it hits.`;
    if (c.rec) { const [n, hit, cost, pr] = c.rec; if (c.late) return `<p class="stress thin"><b>Close to tip:</b> bought in the last 90 minutes, ${c.n}-leg tickets like this hit <b>${Math.round(n * hit / 100)} of ${n}</b> (${Math.round(hit)}%) and about broke even (${U.signed(pr, 1)}¢ a contract). They did better bought two or more hours early. ${pay} Pay ${max} or less.</p>`; return `<p class="stress ok"><b>Tested:</b> ${c.n}-leg tickets built this way hit <b>${Math.round(n * hit / 100)} of ${n}</b> (${Math.round(hit)}%) at an average cost of ${Math.round(cost)}¢: <b>${U.signed(pr, 1)}¢</b> a contract after fees. ${pay} Skip it if Kalshi quotes the combo above ${max}.</p>`; }
    return `<p class="stress ${c.near ? 'thin' : 'ok'}">${c.live ? 'Best build at live prices. In-game tickets have not been tested against past prices, so keep it small.' : c.loose ? 'Thin game: too few steady players for the tested recipe, so this is the best build available. Keep it small.' : 'Best build in this price range for this game. This range has not shown a profit in testing.'} ${pay} Pay ${max} or less.</p>`;
  }
  /** a ticket: real chance against live price first, legs, then the full case on demand */
  function ticketHTML(c, name, o = {}) {
    const id = c.id || c.legs.map((l) => l.p.id).sort().join('+'); TIX.set(id, { c, name });
    const live = c.ask != null, edge = live ? c.ev : null, noMax = !live && (c.lim ?? 1) < 0.02, max = noMax ? 'Wait' : C(Math.max(0.01, c.lim ?? Math.floor((c.be - VISION.MIN) * 100) / 100)), op = VS.open.has(id), r = !live && c.p != null && c.n ? VISION.proof({ ...c, games: new Set(c.legs.map((l) => l.g.id)).size }) : null, talk = c.rel ? VISION.talkOf(c) : [];
    const one = new Set(c.legs.map((l) => l.g.id)).size === 1;
    return `<div class="tkt"><div class="tkt-top"><span>${o.rank ? `<b class="rk">${o.rank}</b>` : ''}<b>${c.n} legs</b> ${E(name || '')}</span><span class="tkt-g">${dirTag(c)}</span></div>
      <div class="duel"><div><label>Real chance</label><b>${P(c.p)}</b></div><div><label>${live ? 'Live price' : 'Pay up to'}</label><b class="lp">${live ? C(c.ask) : max}</b></div><div><label>${live ? 'Edge' : 'Fair payout'}</label><b class="${edge == null ? '' : edge > 0 ? 'ok' : 'bad'}">${live ? U.signed(edge * 100, 1) + '¢' : `${(1 / c.p).toFixed(1)}x`}</b></div></div>
      <div class="gap" role="img" aria-label="Real chance ${P(c.p)}${live ? `, live price ${C(c.ask)}` : ''}"><i style="width:${(c.p * 100).toFixed(1)}%"></i>${live ? `<u style="width:${(c.ask * 100).toFixed(1)}%"></u>` : ''}</div>
      <div class="tkt-legs">${c.legs.map((l) => legHTML(l, { mini: true, noadd: true, gm: !one, form: true })).join('')}</div>
      ${c.best && live ? bestHTML(c, max) : live ? `<p class="stress ${!c.near ? 'ok' : 'thin'}">${c.own != null ? `Our own read is ${P(c.own)}, Kalshi’s legs say ${P(c.ask)}. ` : ''}${!c.near ? `<b>Worth it at ${max} or less.</b>` : `<b>Too thin at this price.</b> It becomes a buy at ${max}.`} $10 pays $${(10 / c.cost).toFixed(0)}.</p>` : `<p class="stress">${noMax ? 'Kalshi has not posted every leg, and a rotation player was just ruled out. Kalshi reprices that better than we do, so wait for the real price.' : 'Kalshi has not posted every leg yet. Pay no more than the price above: it already allows for Kalshi knowing more than we do.'}</p>`}
      ${o.why === false ? '' : `<details class="more"${op ? ' open' : ''} data-tko="${E(id)}"><summary>Why it wins, and what could beat it</summary>${op ? `${c.legs.map(caseHTML).join('')}
        <div class="case"><h5>How the legs work together</h5><ul class="bul">${talk.length ? talk.map((x) => `<li class="${x.up ? 'g' : 'b'}">When <b>${E(x.a)}</b> hits, ${E(x.b)} goes from ${P(x.from)} to <b>${P(x.to)}</b>: ${E(x.why)}.</li>`).join('') : ''}${VISION.whyTicket(c).slice(0, -1).filter((x) => !/^Most likely/.test(x)).map((x) => `<li>${E(x)}</li>`).join('')}<li class="b">${E(VISION.whyTicket(c).find((x) => /^Most likely/.test(x)) || '')}</li></ul></div>
        ${r ? `<p class="receipt"><b>Tested:</b> ${c.n}-leg tickets rated near ${r[0]}% hit ${r[1]}% over ${r[3]} past tickets${r[3] < 200 ? ', a small sample' : ''}.</p>` : ''}` : ''}</details>`}
      ${o.noadd ? '' : `<div class="tkt-b">${live ? `<a class="gbtn green sm" href="${E(kurl(c.legs[0]))}" target="_blank" rel="noopener" data-buy="${E(id)}">${!c.near || c.best ? 'Buy up to' : 'Bid'} ${max}</a>` : ''}<button class="gbtn sm" data-tix="${E(id)}">${live ? 'I bought it' : 'Save this ticket'}</button></div>`}</div>`;
  }
  // Kalshi quotes combos itself, so buying means: open the game there with the legs and the limit price in hand
  function buyTix(b) {
    const t = TIX.get(b.dataset.buy); if (!t) return; const c = t.c, max = C(Math.max(0.01, c.lim ?? Math.floor((c.be - VISION.MIN) * 100) / 100));
    const txt = `${c.legs.map((l) => `${VISION.nameOf(l)} (${l.g.away.abbr}@${l.g.home.abbr}) YES ${C(l.price)}`).join('\n')}\nCombo: pay ${max} or less`;
    try { navigator.clipboard?.writeText(txt).catch(() => { }); } catch { }
    MYB.toast(`Legs copied. Pay ${max} or less.`);
  }
  function addLeg(b) {
    const l = REG.get(b.dataset.vadd); if (!l) return MYB.toast('That pick moved. Pull it up again.');
    b.classList.add('on', 'bounce'); const [who, sel] = UI.heading(l.p, l.g);
    setTimeout(() => MYB.openAdd({ mode: 'pick', legs: [MYB.legFrom(l.p, l.g)], ask: l.price ?? null, title: who, sub: `${sel} · ${l.g.away.abbr}@${l.g.home.abbr}`, btn: b }), 220);
  }
  function addTix(b) {
    const t = TIX.get(b.dataset.tix); if (!t) return; const L = t.c.legs;
    MYB.openAdd({ mode: 'parlay', pxId: 'v' + U.hash(b.dataset.tix), legs: L.map((l) => MYB.legFrom(l.p, l.g)), ask: t.c.ask ?? null, title: `${t.c.n}-leg ${t.name}`, sub: L.map((l) => (l.pl ? `${last(l.pl.name)} ${l.stat === 'dd' ? 'DD' : l.k + '+ ' + MODEL.SHORT[l.stat]}` : l.p.label)).join(' · ') });
  }

  // ---------- Visionary ----------

  const slate = () => STATE.list.filter((g) => g.dateKey === STATE.dateKey);
  const FI = { stage: 'tv', pace: 'speed', total: 'sum', blow: 'burst', close: 'even', inj: 'cross', size: 'tall', watch: 'eye', rest: 'moon', rota: 'swap', match: 'up', tough: 'down', streak: 'fire', form: 'line', move: 'cash' };
  const GLYPH = { tv: '📺', speed: '⏱', sum: 'Σ', burst: '💥', even: '⚖', cross: '✚', tall: '⇧', eye: '👁', moon: '☾', swap: '⇄', up: '▲', down: '▼', fire: '🔥', line: '∿', cash: '$' };
  function factorHTML(f, g, i) {
    const k = g.id + f.k + i, op = VS.f.has(k);
    return `<button class="fac l${f.lvl}${op ? ' op' : ''}" data-fac="${k}" aria-expanded="${op}"><span class="fac-i ${f.dir > 0 ? 'up' : f.dir < 0 ? 'dn' : ''}">${GLYPH[FI[f.k]] || '•'}</span><span class="fac-t"><b>${E(f.title)}</b><small>${E(f.picks)}</small>${f.who?.length ? `<span class="fac-w">${f.who.map((w) => `<i class="${w.up ? 'pos' : 'neg'}">${w.up ? '▲' : '▼'}</i><span><b>${E(w.n)}</b> ${E(w.d)}</span>`).join('')}</span>` : ''}${op ? `<span class="fac-g">${E(f.game)}</span>` : ''}</span><span class="fac-l" aria-label="Impact ${f.lvl} of 3">${'<i></i>'.repeat(f.lvl)}</span></button>`;
  }
  function pickHTML(l) {
    const w = l.why || [], base = l.price;
    return `<div class="vpick">${legHTML(l)}<div class="why"><h5>Where the edge comes from</h5><ul class="bul">
      ${w.length ? w.slice(0, 5).map((x) => `<li class="${x.v > 0 ? 'g' : 'b'}"><b>${U.signed(x.v * 100, 1)} pts</b> ${E(x.t)}</li>`).join('') : '<li>Nothing unusual tonight: this is his normal level.</li>'}
      ${l.ev != null ? `<li class="${l.ev >= 0 ? 'g' : 'b'}"><b>Price</b> true ${P(l.fair)} against a ${C(base)} ask, ${U.signed(l.ev * 100, 1)}¢ per contract after fees</li>` : ''}
      ${l.open && l.price != null && Math.abs(l.price - l.open.p) >= 0.03 ? `<li><b>Move</b> opened near ${C(l.open.p)}, now ${C(l.price)}</li>` : ''}</ul>
      <div class="cks">${l.ck.map((c) => `<span class="${c.ok ? 'ok' : 'no'}">${c.ok ? '✓' : '✕'} ${E(c.t)}</span>`).join('')}</div></div></div>`;
  }
  function gameVision(g) {
    const R = VISION.read(g), rec = INTEL.get(g.id);
    if (g.state === 'post') return `<div class="window vempty"><p>This game is final. Pick another game or tomorrow’s date.</p></div>`;
    if (!R.ready) return `<div class="window vempty"><div class="spin"></div><p>${rec?.err ? 'Retrying the feeds…' : 'Reading rosters, injuries, rotations and two seasons of game logs…'}</p></div>`;
    const S = VISION.shortlist(VISION.board(slate().filter((x) => x.state !== 'post')), { risk: 'all', n: 0, mix: 'one', gid: g.id, sort: 'edge' }, 3), BO = VISION.perGame(slate().filter((x) => x.state !== 'post'), { risk: 'all', n: 0, sort: 'edge', gid: g.id }).list, TK = [...BO, ...S.live.filter((c) => !BO.some((x) => x.id === c.id))].slice(0, 3);
    const lock = R.picks.filter((l) => l.state === 'lock' || l.state === 'wait'), rest = R.picks.filter((l) => !lock.includes(l));
    const night = g.dateKey > STATE.todayKey;
    return `<section class="window vg"><div class="titlebar"><span class="tb-t">${E(g.away.name)} at ${E(g.home.name)}<small>${g.state === 'in' ? `${U.periodShort(g.period)} ${U.fmtClock(g.clockSec)}` : `${U.dayLabel(g.dateKey, STATE.todayKey)} ${U.localTime(g.date)}`}</small></span><button class="gel xs" data-open="${g.id}">Open court</button></div>
      <div class="vbody"><p class="script">${E(R.script)}</p>
      ${night ? '<p class="nb"><b>Night-before read.</b> Kalshi posts player props on game day, so these show the price to pay. They re-check themselves when injuries or lineups change.</p>' : ''}
      <h4 class="vh"><i></i>What shapes this game</h4><div class="facs">${R.factors.map((f, i) => factorHTML(f, g, i)).join('') || '<p class="muted">Nothing out of the ordinary here.</p>'}</div>
      <h4 class="vh"><i></i>Same-game parlay</h4>
      ${TK.map((c, i) => ticketHTML(c, VISION.RISK[c.risk]?.name, { rank: i + 1 })).join('') || `<p class="muted">No 3–5 leg ticket in this game beats its live price${R.waiting ? ' yet' : ''}. Passing is the play.</p>`}
      <h4 class="vh"><i></i>Locked picks</h4>${lock.map(pickHTML).join('') || '<p class="muted">Nothing is locked: the likely lines are already priced in.</p>'}
      ${rest.length ? `<details class="more"><summary>On watch (${rest.length})</summary>${rest.map(pickHTML).join('')}</details>` : ''}</div></section>`;
  }
  const fchips = (key, L) => `<div class="fchips" role="group">${L.map(([v, t, sm]) => `<button class="chip${VS[key] === v ? ' on' : ''}" data-vf="${key}|${v}" aria-pressed="${VS[key] === v}">${E(t)}${sm ? `<small>${E(sm)}</small>` : ''}</button>`).join('')}</div>`;
  const pickers = (D) => `<div class="pks">${D.map(([key, lab, L]) => `<label class="pkr${VS[key] !== L[0][0] ? ' on' : ''}"><select data-vs="${key}" aria-label="${lab}">${L.map(([v, t]) => `<option value="${v}"${VS[key] === v ? ' selected' : ''}>${E(t)}</option>`).join('')}</select></label>`).join('')}</div>`;
  const RISKS = [['all', 'All', 'best edge first'], ['safe', 'Safe', '50¢ and up'], ['balanced', 'Balanced', '30–50¢'], ['bold', 'Bold', '20–30¢'], ['long', 'Long shot', '8–20¢']];
  const loading = (L) => { const n = L.filter((g) => !VISION.read(g).ready).length; return n ? `<p class="load"><span class="spin s"></span>Still reading ${n} game${n > 1 ? 's' : ''}…</p>` : ''; };
  // what the test against real prices showed, in plain words
  const PROOF = `<h4 class="vh"><i></i>How real is an edge here?</h4><ul class="bul proof"><li>We checked our past numbers against Kalshi’s real pre-game price on ${VISION.RECORD.price.props.toLocaleString('en-US')} props from ${VISION.RECORD.price.games} games. <b>Kalshi was the better forecast.</b></li><li>So every chance shown starts at Kalshi’s price and moves toward ours only as far as that test supports: about a quarter of the gap in the morning, a seventh near tip.</li><li>Tested both ways across the season, gaps under 1¢ did <b>not</b> make money, so the app no longer calls them edges. Gaps of 1¢ or more came out slightly ahead and 2¢ or more did best, on small samples. That is a lean, not proof.</li><li>One ticket per game built from steady 70–94% legs, chosen by chance against price, finished ahead when bought two or more hours before tip, in both halves of the season: +3.1¢ to +4.0¢ a contract for four legs. Bought in the last 90 minutes it only broke even. The swings are still large enough that luck could explain it. It assumes the combo costs what its legs multiply to; if Kalshi asks about 6% more, the profit is gone.</li><li>Live player props are priced fairly: on 40,030 real in-game prices, buying our “edges” lost money. So during games the app shows Kalshi’s chance and sells no live prop as an edge.</li><li>Live game lines and Kalshi’s combo quotes have not been tested this way. Bet small.</li></ul>`;
  function tixVision(L) {
    const B = VISION.board(L), gid = VS.gid === 'all' ? null : VS.gid, S = VISION.shortlist(B, { risk: VS.risk, n: VS.n, mix: VS.mix, sort: VS.sort, gid }, VS.all ? 24 : 8), rec = VISION.record(), rn = RISKS.find((x) => x[0] === VS.risk);
    const PG = VS.mix === 'mix' ? { list: [], none: [] } : VISION.perGame(L, { risk: VS.risk, n: VS.n, sort: VS.sort, gid }), inPG = new Set(PG.list.map((c) => c.id)); for (const k of ['live', 'near', 'wait']) S[k] = S[k].filter((c) => !inPG.has(c.id));
    const none = PG.list.length || (S.wait.length && !S.near.length) ? '' : `<p class="muted">${B.games ? `Nothing ${VS.risk === 'all' ? '' : `priced ${rn[2]} `}beats its live price right now.${S.near.length ? ' The closest builds are below, each with the price that would make it a buy.' : ''}` : 'Tickets appear as each game is read.'}</p>`;
    return `<section class="window vg"><div class="titlebar"><span class="tb-t">Best parlays<small>${PG.list.length ? `${PG.list.length} game${PG.list.length > 1 ? 's' : ''}, one best ticket each` : ''}</small></span></div><div class="vbody">
      ${fchips('risk', RISKS)}${pickers([['n', 'Number of legs', [[0, 'Any size'], [3, '3 legs'], [4, '4 legs'], [5, '5 legs']]], ['mix', 'Games', [['any', 'All games'], ['one', 'Same game'], ['mix', 'Mixed games']]], ['sort', 'Order', [['edge', 'Best edge'], ['hit', 'Most likely'], ['pay', 'Biggest payout']]]])}
      ${loading(L)}${PG.list.map((c, i) => ticketHTML(c, VISION.RISK[c.risk]?.name, { rank: i + 1 })).join('')}
      ${PG.none.length ? `<p class="muted">No ${VS.risk === 'all' ? '' : `${rn[1].toLowerCase()} `}build right now for ${PG.none.map((g) => `${E(g.away.abbr)} @ ${E(g.home.abbr)}`).join(', ')}.</p>` : ''}
      ${S.live.length && PG.list.length ? '<h4 class="vh"><i></i>More tickets that beat their price</h4>' : ''}${S.live.map((c) => ticketHTML(c, VISION.RISK[c.risk].name)).join('') || none}
      ${S.live.length >= 8 && !VS.all ? '<button class="gbtn sm" data-vall="1">Show more tickets</button>' : ''}
      ${S.live.length < 4 && S.near.length ? `<h4 class="vh"><i></i>${PG.list.length ? 'Other builds worth a look' : 'Closest to a buy'}</h4>${S.near.slice(0, 6 - S.live.length).map((c) => ticketHTML(c, VISION.RISK[c.risk].name)).join('')}` : ''}
      ${S.wait.length ? `<h4 class="vh"><i></i>${PG.list.some((c) => c.ask == null) ? 'More tickets' : 'Waiting on Kalshi’s price'}</h4>${S.wait.slice(0, 6).map((c) => ticketHTML(c, VISION.RISK[c.risk]?.name)).join('')}` : ''}
      ${PROOF}<h4 class="vh"><i></i>Track record</h4><p class="receipt">${rec.tickets ? `<b>On this device:</b> ${rec.won} of ${rec.tickets} tickets hit (expected ${rec.exp.toFixed(1)}), ${rec.legHit} of ${rec.legs} legs.${rec.priced ? ` At the prices shown, ${rec.priced} tickets ${rec.profit >= 0 ? 'made' : 'lost'} ${Math.abs(rec.profit * 100).toFixed(0)}¢ per $1 contract in total.` : ''}` : 'Same-game tickets shown before tip-off are saved here with their price and graded from the final box score.'}</p></div></section>`;
  }
  function pickVision(L) {
    const G = VS.gid === 'all' ? L : L.filter((g) => g.id === VS.gid), S = VISION.singles(G), K = VISION.RISK[VS.risk], inB = (l) => !K || (l.price >= (VS.risk === 'long' ? 0 : K.lo) && l.price < K.hi), A = S.priced.filter(inB), good = A.filter((l) => l.ev >= VISION.MIN), TP = VISION.top(G, 40).filter(inB), show = VS.all ? A : A.slice(0, 12);
    const R = VISION.TOPREC, row = (l, i, L, top) => { const id = 's' + l.g.id + l.p.id, op = VS.open.has(id); return `<div class="vpick"><span class="rk cr">${i + 1}</span>${legHTML(l, { edge: true, gm: true, form: true, top: top === true })}<details class="more"${op ? ' open' : ''} data-tko="${E(id)}"><summary>Why</summary>${op ? caseHTML(l) : ''}</details></div>`; };
    return `<section class="window vg"><div class="titlebar"><span class="tb-t">Top picks<small>${TP.length ? `${TP.length} picks, best value first` : ''}</small></span></div><div class="vbody">
      ${fchips('risk', RISKS)}${loading(G)}
      ${TP.length ? `<p class="stress ok"><b>Tested:</b> each night’s top ${R.n} picks chosen this way hit <b>${Math.round(R.hit[0])}–${Math.round(R.hit[1])}%</b> and finished ${U.signed(R.profit[0], 1)}¢ to ${U.signed(R.profit[1], 1)}¢ a contract after fees. That is a small lean, so they do their best work as parlay legs.</p>${TP.map((l, i) => row(l, i, TP, true)).join('')}` : ''}
      <h4 class="vh"><i></i>Every line by edge</h4><p class="nb">Edge is the real chance minus Kalshi’s ask and its fee. Under 1¢ is treated as a pass: on its own, gaps that small lost money in testing.</p>
      ${show.map(row).join('') || `<p class="muted">${S.open.length ? 'Kalshi has not posted these props yet.' : 'No priced picks here yet.'}</p>`}
      ${A.length > show.length ? `<button class="gbtn sm" data-vall="1">Show all ${A.length}</button>` : ''}
      ${S.open.length && VS.risk === 'all' ? `<h4 class="vh"><i></i>Waiting on Kalshi’s price</h4>${S.open.slice(0, VS.all ? 60 : TP.length ? 12 : 30).map((l, i) => row(l, i)).join('')}` : ''}</div></section>`;
  }
  function renderVision(force) {
    if (!force && touching()) return; const L = slate(), box = $('#visionView'), up = L.filter((g) => g.state !== 'post');
    if (VS.gid !== 'all' && !L.some((g) => g.id === VS.gid)) VS.gid = 'all';
    if (!$('#vGames')) box.innerHTML = '<div class="vhead"><div class="eye"><i></i></div><div><h2>Visionary</h2></div></div><div id="vTabs"></div><div class="gsw" id="vGames"></div><div id="vBody"></div>';
    set($('#vTabs'), `<div class="segs big">${[['tix', 'Parlays'], ['picks', 'Single picks'], ['read', 'Game reads']].map(([k, t]) => `<button class="${VS.tab === k ? 'on' : ''}" data-vf="tab|${k}" aria-pressed="${VS.tab === k}"><b>${t}</b></button>`).join('')}</div>`);
    const g = L.find((x) => x.id === VS.gid) || (VS.tab === 'read' ? up[0] || L[0] : null);
    set($('#vGames'), L.length ? (VS.tab === 'read' ? '' : `<button class="gs all${VS.gid === 'all' ? ' on' : ''}" data-vg="all"><b>All</b><small>${L.length} game${L.length > 1 ? 's' : ''}</small></button>`) + L.map((x) => `<button class="gs${g === x ? ' on' : ''}" data-vg="${x.id}">${UI.logoImg(x.away)}${UI.logoImg(x.home)}<small>${E(x.away.abbr)} @ ${E(x.home.abbr)}</small></button>`).join('') : '');
    set($('#vBody'), !L.length ? `<div class="window vempty"><p>${STATE.loaded ? 'No games on this date. Pick another day above.' : 'Loading the slate…'}</p></div>` : VS.tab === 'read' ? gameVision(g) : !up.length ? '<div class="window vempty"><p>Every game here is final. Tomorrow’s picks are one tap away above.</p></div>' : VS.tab === 'picks' ? pickVision(up) : tixVision(up));
  }

  // ---------- Favorites ----------
  const FS = { open: false, q: '', hits: [], pick: null, stat: 'pts', k: 20 };
  let favQ = 0;
  const FSTATS = [['pts', 'Points'], ['reb', 'Rebounds'], ['ast', 'Assists'], ['fg3m', 'Threes'], ['dd', 'Double-double'], ['stl', 'Steals'], ['blk', 'Blocks']];
  function favForm() {
    if (!FS.open) return '<button class="gbtn sm" data-fopen="1">+ Save another pick</button>';
    const R = VISION.RUNGS[FS.stat];
    return `<div class="window ffm"><div class="titlebar"><span class="tb-t">Save a pick</span><button class="wb cl" data-fopen="0" aria-label="Close">✕</button></div><div class="ffb">
      ${FS.pick ? `<div class="fsel"><b>${E(FS.pick.n)}</b><button class="gel xs" data-fclear="1">Change</button></div>` : `<div class="pin2"><input id="fQ" type="search" placeholder="Player name" autocomplete="off" autocorrect="off" spellcheck="false" value="${E(FS.q)}" aria-label="Player name"></div><div class="fhits" id="fHits">${hitsHTML()}</div>`}
      <div class="cp-chips">${FSTATS.map(([k, l]) => `<button class="chip${FS.stat === k ? ' on' : ''}" data-fstat="${k}">${l}</button>`).join('')}</div>
      ${FS.stat === 'dd' ? '' : `<div class="cp-chips">${R.map((k) => `<button class="chip${FS.k === k ? ' on' : ''}" data-fk="${k}">${k}+</button>`).join('')}</div>`}
      <button class="gbtn green sm" data-fsave="1"${FS.pick ? '' : ' disabled'}>${FS.pick ? `Save ${E(last(FS.pick.n))} ${FS.stat === 'dd' ? 'double-double' : `${FS.k}+ ${MODEL.LABEL[FS.stat]}`}` : 'Choose a player first'}</button></div></div>`;
  }
  const hitsHTML = () => FS.hits.map((h) => `<button class="gel" data-fhit="${E(h.id)}|${E(h.n)}">${E(h.n)}</button>`).join('');
  async function search(q) {
    FS.q = q; const n = ++favQ, t = U.normName(q), loc = new Map();
    if (t.length >= 2) for (const g of STATE.list) { const r = INTEL.get(g.id); for (const s of ['home', 'away']) for (const p of r?.rosters[s] || []) if (U.normName(p.name).includes(t)) loc.set(p.espnId, { id: p.espnId, n: p.name }); }
    FS.hits = [...loc.values()].slice(0, 5); set($('#fHits'), hitsHTML());
    if (t.length < 3 || NET.isDemo()) return; await new Promise((r) => setTimeout(r, 280)); if (n !== favQ) return;
    try { const j = await NET.get('espnweb', `/apis/common/v3/search?query=${encodeURIComponent(q)}&limit=6&type=player&sport=basketball&league=nba`); if (n !== favQ) return; for (const x of j?.items || []) loc.set(String(x.id), { id: String(x.id), n: x.displayName }); FS.hits = [...loc.values()].slice(0, 6); set($('#fHits'), hitsHTML()); } catch { }
  }
  function favCard(f) {
    const o = FAVS.analyse(f), g = o.g; if (o.pick && o.pick.id && g) REG.set(g.id + '|' + o.pick.id, { p: o.pick, g, pl: o.pl, stat: f.stat, k: f.k, price: o.price });
    const ini = f.n.split(' ').map((w) => w[0]).slice(0, 2).join('');
    return `<article class="window fav ${o.cls}"><div class="fav-h"><span class="fav-av">${NET.isDemo() ? `<i>${E(ini)}</i>` : `<img src="https://a.espncdn.com/i/headshots/nba/players/full/${E(f.id)}.png" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('i'),{textContent:'${E(ini)}'}))">`}</span>
      <div class="fav-t"><b>${E(f.n)}</b><span>${E(o.label)}</span><small>${g ? `${E(g.away.abbr)} @ ${E(g.home.abbr)} · ${g.state === 'in' ? `<em class="lv">LIVE ${U.periodShort(g.period)} ${U.fmtClock(g.clockSec)}</em>` : g.state === 'post' ? 'Final' : `${U.dayLabel(g.dateKey, STATE.todayKey)} ${U.localTime(g.date)}`}` : E(o.note || '')}</small></div>
      <div class="fav-v"><em class="verd ${o.cls}">${E(o.verdict)}</em><b>${o.p != null ? P(o.p) : ''}</b></div></div>
      ${o.last ? `<div class="dots" aria-label="Last ${o.last.length} games, newest on the right">${[...o.last].reverse().map((h) => `<i class="${h ? 'h' : ''}">${h ? '✓' : ''}</i>`).join('')}<small>last ${o.last.length}</small></div>` : ''}
      ${o.bullets.length ? `<ul class="bul big">${o.bullets.map((b) => `<li class="${b.k === 'good' ? 'g' : b.k === 'bad' ? 'b' : ''}">${E(b.t)}</li>`).join('')}</ul>` : `<p class="muted fnote">${E(o.note || 'Loading…')}</p>`}
      ${o.news ? `<a class="nw" href="${E(o.news.u)}" target="_blank" rel="noopener">${E(o.news.t)}<small>${E(o.news.s)}</small></a>` : ''}
      <div class="fav-f"><button class="bx" data-funsave="${E(f.id)}|${f.stat}|${f.k}|${E(f.n)}">Remove</button>${g ? `<button class="gel xs" data-open="${g.id}">Open court</button>` : ''}${o.pick && g?.state !== 'post' && o.p != null && o.p < 0.999 ? `<button class="addb${MYB.has(o.pick.id) ? ' on' : ''}" data-vadd="${E(g.id + '|' + o.pick.id)}" aria-label="Add to My Bets or a parlay"><i class="pl"></i><i class="ck"></i></button>` : ''}</div></article>`;
  }
  function renderFavs(force) {
    if (!force && (touching() || document.activeElement?.id === 'fQ')) return; const box = $('#favsView');
    if (!$('#fvList')) box.innerHTML = '<div class="vhead"><div class="eye st"><i></i></div><div><h2>Favorites</h2><p>Your saved picks, checked again before every game</p></div></div><div id="fvList" class="fvl"></div><div id="fvForm"></div>';
    const L = FAVS.list(); set($('#fvList'), L.map(favCard).join('') || '<div class="window vempty"><p>No saved picks yet. Save one below, or tap the star on any pick.</p></div>');
    if (force) set($('#fvForm'), favForm());
  }

  // ---------- Buddy ----------
  const CK = () => 'chat' + (NET.isDemo() ? ':demo' : ''); let chat = null, chatMode = null, talking = false;
  const HELLO = [{ h: 'Yo, I’m Buddy. I got every roster, injury report, rotation, price and headline this app pulls, plus everything the Visionary already worked out.' }, { h: 'Ask me about a player, a line, a game, or say “build me a 4 leg.” I’ll tell you straight, even when the answer is pass.' }];
  function msgs() { if (!chat || chatMode !== NET.isDemo()) { chatMode = NET.isDemo(); chat = U.store.get(CK()); if (!Array.isArray(chat) || !chat.length) chat = HELLO.map((x) => ({ ...x })); } return chat; }
  const saveChat = () => U.store.set(CK(), msgs().slice(-60).map(({ h, me, at }) => ({ h: String(h).replace(/<div class="leg-a">.*?<\/button><\/div>/g, '').replace(/<button class="gbtn[^>]*>.*?<\/button>/g, ''), me, at })));
  function bub(b) {
    if (b.leg) return legHTML(b.leg); if (b.ticket) return ticketHTML(b.ticket, b.name, { why: false });
    return b.t + (b.news ? `<span class="nws">${b.news.map((n) => `<a class="nw" href="${E(/^https?:/.test(n.u) ? n.u : '#')}" target="_blank" rel="noopener">${E(n.t)}<small>${E(n.s)}${n.at ? ' · ' + U.ago(n.at) : ''}</small></a>`).join('')}</span>` : '');
  }
  const bubHTML = (m) => `<div class="msg ${m.me ? 'me' : 'bd'}${m.card ? ' card' : ''}">${m.me ? E(m.h) : m.h}</div>`;
  function renderChat() {
    const box = $('#buddyView');
    if (!$('#chat')) box.innerHTML = `<div class="phone window"><div class="ph-top"><span class="bav" aria-hidden="true"></span><div><b>Buddy</b><small><i></i>Courtside, all night</small></div><button class="gel xs" id="chatClr">Clear</button></div><div class="chat" id="chat" role="log" aria-live="polite"></div><div class="chips" id="chips"></div><form class="send" id="send"><input id="ask" type="text" placeholder="Text Buddy" autocomplete="off" enterkeyhint="send" aria-label="Message Buddy"><button class="snd" aria-label="Send"></button></form></div>`;
    set($('#chat'), msgs().slice(-60).map(bubHTML).join('')); chips(); down();
  }
  const chips = () => set($('#chips'), BUDDY.chips().map((c) => `<button data-ask="${E(c)}">${E(c)}</button>`).join('')), down = () => { const c = $('#chat'); if (c) c.scrollTop = c.scrollHeight; };
  function chatOpen() { renderChat(); }
  function push(m) { const c = $('#chat'); msgs().push({ ...m, at: Date.now() }); if (c) { c.insertAdjacentHTML('beforeend', bubHTML(m)); c._h = null; down(); } }
  async function ask(q) {
    q = String(q || '').trim().slice(0, 240); if (!q || talking) return; talking = true; push({ me: 1, h: q });
    const c = $('#chat'); c.insertAdjacentHTML('beforeend', '<div class="msg bd typ"><i></i><i></i><i></i></div>'); down(); const t0 = Date.now(); let A;
    try { A = await BUDDY.answer(q); } catch (e) { console.warn('buddy', e); A = [{ t: 'My bad, a feed dropped while I was looking that up. Run it back in a sec.' }]; }
    await new Promise((r) => setTimeout(r, Math.max(0, 550 - (Date.now() - t0)))); $$('.typ').forEach((x) => x.remove());
    for (const b of A) { push({ h: bub(b), card: b.leg || b.ticket ? 1 : 0 }); await new Promise((r) => setTimeout(r, 190)); }
    talking = false; saveChat(); chips(); down();
  }

  // ---------- live box score ----------
  const BX = { side: {}, prev: new Map() };
  const COLS = [['reb', 'REB'], ['pts', 'PTS'], ['ast', 'AST'], ['blk', 'BLK'], ['stl', 'STL'], ['fg3m', '3PM'], ['fg', 'FG%']];
  function boxHTML(g) {
    const box = STATE.box.get(g.id); if (g.state === 'pre') return ''; if (!box?.players?.length) return '<p class="muted small">Loading the box score…</p>';
    const side = BX.side[g.id] || 'away', sideOf = (p) => p.ha || (String(p.teamId) === String(g.home.id) ? 'home' : 'away'), L = box.players.filter((p) => sideOf(p) === side && p.min > 0).sort((a, b) => (b.starter ? 1 : 0) - (a.starter ? 1 : 0) || b.min - a.min), now = Date.now();
    const pct = (m, a) => (a ? Math.round((m || 0) / a * 100) + '%' : '—'), sum = (k) => U.sum(L.map((p) => p[k] || 0));
    const cell = (p, k) => { const v = k === 'fg' ? pct(p.fgm, p.fga) : p[k] || 0, id = g.id + p.name + k, o = BX.prev.get(id); if (!o || o.v !== v) BX.prev.set(id, { v, at: o ? now : 0 }); return `<td class="${now - BX.prev.get(id).at < 4000 ? 'fl' : ''}${v === 0 || v === '—' ? ' z' : ''}">${v}</td>`; };
    return `<div class="segs t">${['away', 'home'].map((s) => `<button class="${s === side ? 'on' : ''}" data-bxs="${g.id}|${s}"><b>${E(g[s].name)}</b><small>${g[s].score}</small></button>`).join('')}</div>
      <table class="bxs"><thead><tr><th>Player</th>${COLS.map((c) => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${L.map((p) => `<tr class="${p.starter ? 'st' : ''}"><th><b>${E(p.short || p.name)}</b><small>${Math.round(p.min)}m · ${p.fgm ?? 0}/${p.fga ?? 0}${p.pf >= 4 ? ` · <em>${p.pf} fouls</em>` : ''}</small></th>${COLS.map((c) => cell(p, c[0])).join('')}</tr>`).join('')}<tr class="tt"><th>Team</th>${COLS.map(([k]) => `<td>${k === 'fg' ? pct(sum('fgm'), sum('fga')) : sum(k)}</td>`).join('')}</tr></tbody></table>
      <p class="muted small bxn">${g.state === 'in' ? `Checked every few seconds. Last update ${Math.max(0, Math.round((now - box.at) / 1000))}s ago.` : 'Final box score.'}</p>`;
  }

  // ---------- odds chart ----------
  const OC = { mode: {}, data: null };
  function oddsHTML(g) {
    if (g.state === 'post' && !(g.wpHist?.length > 3)) return '';
    const live = g.state === 'in', mode = OC.mode[g.id] || (live || g.state === 'post' ? 'game' : 'h2'), W = 340, H = 168, L = 26, R = 8, T = 10, B = 18, now = Date.now(), pj = live ? RADAR.projected(g) : null;
    const S = []; let x0, x1, ticks = [], fmt, mark = null, nowX = null, band = null;
    if (mode === 'game') {
      const h = g.wpHist || []; x0 = 0; x1 = Math.max(48, live ? g.ls.elapsed + g.ls.rem : h.length ? h[h.length - 1].el : 48);
      S.push({ k: 'exp', n: 'Expected before tip-off', d: RADAR.expected(g).map((p) => [p.el, p.p]) }); S.push({ k: 'mod', n: 'Real chance (model)', d: h.map((p) => [p.el, p.wp]) }); S.push({ k: 'kal', n: 'Kalshi price', d: h.filter((p) => p.kp != null).map((p) => [p.el, p.kp]) });
      if (pj) { S.push({ k: 'prj', n: 'Projected path', d: pj.mid.map((p) => [p.el, p.p]) }); band = [pj.hi.map((p) => [p.el, p.p]), pj.lo.map((p) => [p.el, p.p])]; nowX = g.ls.elapsed; }
      ticks = [0, 12, 24, 36].map((v, i) => [v + 6, 'Q' + (i + 1)]); mark = [12, 24, 36, 48].filter((v) => v < x1); fmt = (v) => { const q = Math.min(4, Math.floor(v / 12) + 1); return v >= 48 ? 'End / OT' : `Q${q} ${U.fmtClock((q * 12 - v) * 60)}`; };
    } else {
      const c = RADAR.clock(g, mode === 'h2' ? 2 : 0), all = [...c.k, ...c.m]; x0 = mode === 'h2' ? now - 2 * 3600e3 : all.length ? Math.min(...all.map((p) => p.t)) : now - 3600e3; const span = live ? g.ls.rem * 2.6 * 60e3 : 0; x1 = now + span; if (x1 - x0 < 6e5) x0 = x1 - 6e5;
      S.push({ k: 'mod', n: 'Real chance (model)', d: c.m.map((p) => [p.t, p.p]) }, { k: 'kal', n: 'Kalshi price', d: c.k.map((p) => [p.t, p.p]) });
      if (pj) { const f = (p) => [now + (p.el - g.ls.elapsed) / Math.max(0.1, g.ls.rem) * span, p.p]; S.push({ k: 'prj', n: 'Projected path', d: pj.mid.map(f) }); band = [pj.hi.map(f), pj.lo.map(f)]; nowX = now; }
      fmt = (v) => new Date(v).toLocaleString([], x1 - x0 > 20 * 3600e3 ? { weekday: 'short', hour: 'numeric' } : { hour: 'numeric', minute: '2-digit' }); ticks = [0.06, 0.5, 0.94].map((f) => [x0 + (x1 - x0) * f, fmt(x0 + (x1 - x0) * f)]); if (g.date > x0 && g.date < x1) mark = [g.date];
    }
    // before tip-off prices move a few cents: zoom the scale to them (always at least 20 points tall)
    let yl = 0, yh = 1, grid = [0, 0.25, 0.5, 0.75, 1]; if (!live && mode !== 'game') { const v = S.flatMap((s) => s.d.map((p) => p[1])); if (v.length) { const c = (Math.min(...v) + Math.max(...v)) / 2, h = Math.max(0.1, (Math.max(...v) - Math.min(...v)) / 2 + 0.03); yl = Math.max(0, Math.floor((c - h) * 20) / 20); yh = Math.min(1, Math.ceil((c + h) * 20) / 20); grid = []; for (let q = yl; q <= yh + 1e-9; q += 0.05 * Math.ceil((yh - yl) / 0.25)) grid.push(q); } }
    const X = (v) => L + (v - x0) / (x1 - x0) * (W - L - R), Y = (p) => T + (yh - p) / (yh - yl) * (H - T - B), path = (d) => d.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' '), vis = S.filter((s) => s.d.length > 1), lastOf = (k) => { const s = S.find((z) => z.k === k); return s?.d.length ? s.d[s.d.length - 1] : null; };
    OC.data = { S: vis, x0, x1, L, R, W, fmt, g };
    let s = `<svg viewBox="0 0 ${W} ${H}" class="oc" role="img" aria-label="${E(g.home.name)} win chance over time">`;
    for (const v of grid) s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 0.5 ? 'oh' : 'og'}"/><text x="${L - 4}" y="${Y(v) + 3}" text-anchor="end">${Math.round(v * 100)}</text>`;
    for (const m of mark || []) s += `<line x1="${X(m)}" x2="${X(m)}" y1="${T}" y2="${H - B}" class="og"/>`; for (const [v, t] of ticks) s += `<text x="${X(v).toFixed(1)}" y="${H - 5}" text-anchor="middle">${E(t)}</text>`;
    if (band) s += `<polygon points="${path(band[0])} ${path([...band[1]].reverse())}" class="ob"/>`;
    for (const z of vis) s += `<polyline points="${path(z.d)}" class="ol ${z.k}"/>`;
    if (nowX != null) s += `<line x1="${X(nowX)}" x2="${X(nowX)}" y1="${T}" y2="${H - B}" class="on"/>`; const lm = lastOf('mod'), lk = lastOf('kal');
    if (lm) s += `<circle cx="${X(lm[0])}" cy="${Y(lm[1])}" r="4" class="od mod"/>`; if (lk) s += `<circle cx="${X(lk[0])}" cy="${Y(lk[1])}" r="4" class="od kal"/>`;
    s += `<line class="ox" y1="${T}" y2="${H - B}" x1="-9" x2="-9"/></svg>`;
    const op = CLOUD.odds(g)[0], ch = op && g.kp != null ? g.kp - op.p : null;
    return `<div class="oc-h"><b>${E(g.home.name)} to win</b><span class="segs m">${[['h2', 'Last 2 hours'], ['game', 'Whole game'], ['all', 'Since open']].map(([k, t]) => `<button class="${mode === k ? 'on' : ''}" data-ocm="${g.id}|${k}">${t}</button>`).join('')}</span></div><div class="oc-w">${s}<div class="oc-tip" hidden></div></div><div class="oc-l">${vis.map((z) => `<span><i class="${z.k}"></i>${z.n}</span>`).join('')}</div>
      ${vis.some((z) => z.k === 'mod' || z.k === 'kal') ? '' : '<p class="muted small">Price history starts filling in as soon as this game has quotes.</p>'}
      <p class="oc-n">${live ? `Now ${P(g.wp)}${g.kp != null ? `, Kalshi ${P(g.kp)}` : ''}. ${pj ? `On course for ${E(pj.mu >= 0 ? g.home.name : g.away.name)} by about ${Math.abs(pj.mu).toFixed(0)}. The shaded range covers two outcomes in three.` : ''}` : g.kp != null ? `Kalshi has ${E(g.home.name)} at ${C(g.kp)}${ch != null && Math.abs(ch) >= 0.01 ? `, ${ch > 0 ? 'up' : 'down'} ${Math.round(Math.abs(ch) * 100)}¢ since it was first tracked` : ''}.` : ''}</p>`;
  }
  function ocMove(e) {
    const w = e.target.closest?.('.oc-w'); if (!w || !OC.data) return; const o = OC.data, r = w.querySelector('svg').getBoundingClientRect(), px = U.clamp((e.clientX - r.left) / r.width * o.W, o.L, o.W - o.R), v = o.x0 + (px - o.L) / (o.W - o.L - o.R) * (o.x1 - o.x0), tip = w.querySelector('.oc-tip'), cx = w.querySelector('.ox');
    const at = (d) => { if (v < d[0][0] - (o.x1 - o.x0) * 0.02 || v > d[d.length - 1][0] + (o.x1 - o.x0) * 0.02) return null; let b = d[0]; for (const p of d) if (Math.abs(p[0] - v) < Math.abs(b[0] - v)) b = p; return b[1]; };
    cx.setAttribute('x1', px); cx.setAttribute('x2', px); touchAt = Date.now(); tip.hidden = false; tip.innerHTML = `<b>${E(o.fmt(v))}</b>` + o.S.map((s) => [s, at(s.d)]).filter((x) => x[1] != null).map(([s, y]) => `<span><i class="${s.k}"></i>${P(y)}</span>`).join('');
    const x = px / o.W * r.width; tip.style.left = U.clamp(x, 48, r.width - 48) + 'px';
  }

  // ---------- comeback radar ----------
  function gaugeHTML(g, o = {}) {
    const c = RADAR.gauge(g); if (!c) return '';
    return `<div class="rad${c.hot ? ' hot' : ''}"${o.open ? ` data-open="${g.id}" role="button" tabindex="0"` : ''}><div class="rad-d" style="--v:${U.clamp(c.lead, 0, 1)}"><b>${P(c.lead)}</b></div><div class="rad-t"><b>${E(g[c.side].name)} down ${c.D}${c.max > c.D ? `, was ${c.max}` : ''}${c.hot ? '<em>COMEBACK</em>' : ''}</b><span>${P(c.lead)} to take the lead · ${P(c.win)} to win${c.up >= 0.03 ? ` · up ${Math.round(c.up * 100)} from the low` : ''}</span>${c.why.length ? `<small>${E(c.why.join(' · '))}</small>` : ''}</div></div>`;
  }
  let radOpen = false;
  /** a fast pick: what it is, what it is worth, the most to pay, and why, in one glance */
  function fastHTML(l) {
    const id = l.g.id + '|' + l.p.id, f = l.fast, m = Math.max(1, Math.round((Date.now() - f.since) / 60e3)), S = MODEL.LABEL[l.stat]; REG.set(id, l);
    return `<div class="fast${f.hot ? ' hot' : ''}"><div class="fast-h">${UI.avatarHTML(l.p, l.g)}<div class="leg-m"><b>${E(l.pl.name)}</b><span>${l.k}+ ${S}${f.hot ? ' <em class="tag y">Strong</em>' : ''}</span><small>${E(l.g.away.abbr)}@${E(l.g.home.abbr)} · tips ${U.localTime(l.g.date)} · open ${m} min</small></div><div class="leg-a"><button class="addb${MYB.has(l.p.id) ? ' on' : ''}" data-vadd="${E(id)}" aria-label="Add to My Bets or a parlay"><i class="pl"></i><i class="ck"></i></button></div></div>
      <div class="tkt-n"><span><label>Worth</label><b>${C(f.f)}</b></span><span><label>Ask now</label><b class="hi">${C(l.price)}</b></span><span><label>Edge</label><b class="ok">${U.signed(l.ev * 100, 1)}¢</b></span></div>
      <p class="nb">His ${f.lo.k}+ line sits at ${C(f.lo.p)} and his ${f.hi.k}+ at ${C(f.hi.p)}, so ${l.k}+ should cost about ${C(f.f)}. Last 10: <b>${l.h.l10.h}/${l.h.l10.n}</b>, season <b>${l.h.season.h}/${l.h.season.n}</b>.</p>
      <a class="gbtn green sm" href="${E(kurl(l))}" target="_blank" rel="noopener">Buy at ${C(f.max)} or less</a></div>`;
  }
  function phoneHTML() {
    const s = RADAR.PHONE.state(), repo = 'https://github.com/' + KALSHI.REPO;
    if (s === 'none') return ''; if (s === 'on') return '<div class="ph on"><b>Phone alerts are on</b><small>You’ll hear about fast picks and comebacks even with the app closed.</small><button class="gel xs" data-ph="off">Turn off</button></div>';
    if (s === 'denied') return '<div class="ph"><b>Phone alerts are blocked</b><small>Turn them on in Settings, Notifications, Courtside.</small></div>';
    if (s === 'home') return '<div class="ph"><b>Get alerts with the app closed</b><small>iPhone allows this only for apps on the Home Screen.</small><ol><li>Tap Share, then <b>Add to Home Screen</b></li><li>Open Courtside from its new icon</li><li>Come back here and turn alerts on</li></ol><small>The Home Screen app keeps its own saved bets and favorites, separate from Safari.</small></div>';
    if (s === 'off') return '<div class="ph"><b>Get alerts with the app closed</b><small>Fast picks before tip-off and comebacks during games.</small><button class="gbtn green sm" data-ph="on">Turn on phone alerts</button></div>';
    return `<div class="ph"><b>One step left</b><small>This phone made a private code. Save it in your GitHub repo once, and the cloud can reach you.</small><ol><li><button class="gel xs" data-ph="copy">Copy my code</button></li><li><a class="gel xs" href="${repo}/settings/secrets/actions/new" target="_blank" rel="noopener">Open GitHub secrets</a></li><li>Name it <b>PUSH_KEY</b>, paste the code, tap Add secret</li></ol><small>A test alert arrives within the hour. Keep the code private: it can send alerts to this phone.</small><button class="gel xs" data-ph="off">Cancel</button></div>`;
  }
  const goFast = () => { show('games', true); setTimeout(() => $('#radarBox').scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); };
  function renderRadar() {
    const now = Date.now(), L = STATE.list.filter((g) => g.state === 'in'), soon = STATE.list.some((g) => g.state === 'pre' && g.date > now && g.date - now < FLASH.HOURS * 3600e3), box = $('#radarBox'), F = VISION.fast(), H = L.map((g) => ({ g, h: gaugeHTML(g, { open: 1 }), u: RADAR.gauge(g)?.up || 0 })).filter((x) => x.h).sort((a, b) => b.u - a.u);
    box.hidden = NET.isDemo() ? !L.length : !L.length && !soon; if (box.hidden) return; const st = KALSHI.status(), age = st.snapAt ? Math.max(1, Math.round((now - st.snapAt) / 60e3)) : null, R = FLASH.RECORD;
    set($('#radN'), F.length ? `${F.length} fast pick${F.length > 1 ? 's' : ''} open` : '');
    set($('#radarList'), (soon && !NET.isDemo() ? `<h4 class="vh"><i></i>Fast picks</h4>${F.map(fastHTML).join('') || `<p class="muted small">${!st.watched || age == null ? 'Connecting to the price watcher…' : age > 6 ? `Prices are ${age} min old, so fast picks are paused.` : `No line is mispriced right now. Prices checked ${age} min ago.`}</p>`}${F.length ? `<p class="muted small">Tested on ${R.games} games: ${R.all.n} picks like these hit ${R.all.hit}% at a ${R.all.ask}¢ average price, ${U.signed(R.all.profit, 0)}¢ a contract after fees (likely range ${U.signed(R.all.lo, 0)} to ${U.signed(R.all.hi, 0)}). More lose than win; the price is what pays. About 1 in ${Math.round(100 / R.gone)} cost more within the hour.</p>` : ''}` : '')
      + (L.length ? `<h4 class="vh"><i></i>Comebacks</h4>${H.map((x) => x.h).join('') || '<p class="muted small">Every live game is close. The radar speaks up when a team that trailed by 8 or more starts turning it.</p>'}` : '')
      + `<details class="more"${radOpen ? ' open' : ''} data-radset><summary>Alerts</summary><div class="rad-f"><label class="swt"><input type="checkbox" data-rad="on"${RADAR.on ? ' checked' : ''}><i></i>Alerts in the app</label></div>${phoneHTML()}<p class="muted small">In ${RADAR.RECORD.alerts} past comeback alerts, ${RADAR.RECORD.led}% of the teams took the lead and ${RADAR.RECORD.won}% won, with about ${RADAR.RECORD.warn} minutes of warning. Buying every one of those teams to win made ${U.signed(RADAR.RECORD.buy[0], 0)}¢ a contract over the season, but ${U.signed(RADAR.RECORD.buy[1], 0)}¢ in the first half and ${U.signed(RADAR.RECORD.buy[2], 0)}¢ in the second, so treat a comeback alert as news, not a proven bet. Live player props get no fast alerts: on 40,030 real in-game prices, no edge survived testing.</p></details>`);
  }
  let alT = 0; const alQ = [];
  function alert(x) {
    if (x.k !== 'flash' && UI.finderId() === x.g) return; // already watching it
    if (!$('#alert').hidden) { if (alQ.length < 4) alQ.push(x); return; }
    const a = $('#alert'); a.innerHTML = `<i class="${x.k}"></i><span><b>${E(x.t)}</b><small>${E(x.n)} · ${E(x.clock)} · ${E(x.d)}</small></span>`; if (x.k === 'flash') { delete a.dataset.open; a.dataset.fast = '1'; } else { delete a.dataset.fast; a.dataset.open = x.g; } a.hidden = false; a.classList.remove('in'); void a.offsetWidth; a.classList.add('in'); clearTimeout(alT); alT = setTimeout(alDone, x.k === 'flash' ? 11000 : 7500);
  }

  function alDone() { clearTimeout(alT); $('#alert').hidden = true; const n = alQ.shift(); if (n) setTimeout(() => alert(n), 350); }

  /** panels inside the open game window */
  function finder(g, force) {
    if (!force && touching()) return; set($('#fOdds'), oddsHTML(g)); const h = gaugeHTML(g); set($('#fRadar'), h); const bx = $('#fBoxBox'); if (bx) { bx.hidden = g.state === 'pre'; if (!bx.hidden && bx.open) set($('#fBoxS'), boxHTML(g)); }
  }

  // ---------- wallpaper: a lit leather ball over a night court, drawn once ----------
  function wall() {
    const c = $('#wall'); if (!c) return; const w = window.innerWidth, h = Math.max(window.innerHeight, screen.height && w < 900 ? screen.height : 0), d = Math.min(2, window.devicePixelRatio || 1); if (c._w === w) return; c._w = w; c.width = w * d; c.height = h * d; c.style.height = h + 'px';
    const x = c.getContext('2d'), rnd = U.rng(7); x.scale(d, d);
    let gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0a1f45'); gr.addColorStop(0.45, '#061430'); gr.addColorStop(1, '#030a1a'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    const glow = (cx, cy, r, col) => { const q = x.createRadialGradient(cx, cy, 0, cx, cy, r); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, w, h); };
    glow(w * 0.1, 0, w * 0.9, 'rgba(40,130,255,.38)'); glow(w, h * 0.3, w * 0.8, 'rgba(0,190,220,.22)'); glow(w * 0.2, h, w, 'rgba(30,90,230,.25)');
    // sweeping ribbons
    x.lineCap = 'round'; for (let i = 0; i < 9; i++) { const y = h * (0.12 + i * 0.022); x.beginPath(); x.moveTo(-40, y + i * 9); x.bezierCurveTo(w * 0.3, y - h * 0.12, w * 0.6, y + h * 0.2, w + 40, y - h * 0.02 - i * 7); x.strokeStyle = `rgba(${i % 3 ? '110,200,255' : '180,240,255'},${0.05 + (i % 3 ? 0 : 0.07)})`; x.lineWidth = i % 3 ? 7 : 1.4; x.stroke(); }
    // rings and bokeh
    for (let i = 0; i < 18; i++) { const cx = rnd() * w, cy = rnd() * h * 0.75, r = 6 + rnd() * w * 0.09; x.beginPath(); x.arc(cx, cy, r, 0, 7); if (i % 3) { const q = x.createRadialGradient(cx - r * 0.3, cy - r * 0.4, 0, cx, cy, r); q.addColorStop(0, 'rgba(190,235,255,.16)'); q.addColorStop(1, 'rgba(60,150,255,.03)'); x.fillStyle = q; x.fill(); } x.strokeStyle = 'rgba(170,225,255,.13)'; x.lineWidth = 1; x.stroke(); }
    // floor boards
    const fy = h * 0.8; for (let i = -14; i <= 14; i++) { x.beginPath(); x.moveTo(w / 2 + i * w * 0.05, fy); x.lineTo(w / 2 + i * w * 0.26, h); x.strokeStyle = 'rgba(120,190,255,.08)'; x.lineWidth = 1; x.stroke(); } gr = x.createLinearGradient(0, fy, 0, h); gr.addColorStop(0, 'rgba(80,160,255,.18)'); gr.addColorStop(0.15, 'rgba(40,100,200,.07)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, fy, w, h - fy);
    // the ball
    const r = Math.min(w * 0.62, h * 0.4), bx = w * 0.86, by = h * 0.62; x.save(); x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 50; x.shadowOffsetY = 26; x.beginPath(); x.arc(bx, by, r, 0, 7); gr = x.createRadialGradient(bx - r * 0.38, by - r * 0.45, r * 0.06, bx, by, r); gr.addColorStop(0, '#d9752f'); gr.addColorStop(0.35, '#a34716'); gr.addColorStop(0.72, '#55200a'); gr.addColorStop(1, '#14080c'); x.fillStyle = gr; x.fill(); x.restore();
    x.save(); x.beginPath(); x.arc(bx, by, r, 0, 7); x.clip(); const N = Math.min(9000, Math.round(r * r / 14)); for (let i = 0; i < N; i++) { const a = i * 2.399963, z = Math.sqrt((i + 0.5) / N), s = Math.sin(z * Math.PI / 2), px = bx + Math.cos(a) * s * r, py = by + Math.sin(a) * s * r, k = Math.sqrt(Math.max(0.04, 1 - s * s)), q = 1.7 * k + 0.35; x.fillStyle = 'rgba(0,0,0,.26)'; x.beginPath(); x.arc(px + 0.6, py + 0.7, q, 0, 7); x.fill(); x.fillStyle = `rgba(255,170,110,${0.2 * k})`; x.beginPath(); x.arc(px - 0.4, py - 0.4, q * 0.6, 0, 7); x.fill(); }
    x.translate(bx, by); x.rotate(-0.42); for (const [col, lw, o] of [['rgba(255,170,110,.16)', r * 0.036, 1.4], ['#0c0608', r * 0.024, 0]]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.ellipse(0, o, r, r * 0.16, 0, 0, Math.PI); x.stroke(); x.beginPath(); x.ellipse(o, 0, r * 0.12, r, 0, -Math.PI / 2, Math.PI / 2); x.stroke(); x.beginPath(); x.ellipse(-r * 1.08 + o, 0, r * 0.62, r * 0.86, 0, -1.45, 1.45); x.stroke(); x.beginPath(); x.ellipse(r * 1.12 + o, 0, r * 0.62, r * 0.86, 0, Math.PI - 1.45, Math.PI + 1.45); x.stroke(); } x.rotate(0.42); x.translate(-bx, -by);
    gr = x.createRadialGradient(bx - r * 0.42, by - r * 0.52, 0, bx - r * 0.42, by - r * 0.52, r * 0.6); gr.addColorStop(0, 'rgba(255,240,225,.42)'); gr.addColorStop(0.35, 'rgba(255,220,190,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(bx - r, by - r, r * 2, r * 2); gr = x.createRadialGradient(bx, by, r * 0.8, bx, by, r); gr.addColorStop(0, 'rgba(60,150,255,0)'); gr.addColorStop(1, 'rgba(90,180,255,.42)'); x.fillStyle = gr; x.fillRect(bx - r, by - r, r * 2, r * 2); x.restore();
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(3,10,26,.1)'); gr.addColorStop(1, 'rgba(3,10,26,.42)'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
  }

  // ---------- loading screen ----------
  let spGone = false; const spT = window.__spT || Date.now(); // the loader page starts the clock
  function splash() {
    const s = $('#splash'); if (!s || spGone) return; const age = Date.now() - spT, L = slate(), n = L.filter((g) => INTEL.get(g.id)?.players.size).length, p = Math.min(1, 0.12 + Math.min(0.3, age / 9000) + (STATE.loaded ? 0.34 : 0) + (n ? 0.3 : 0)); $('#spBar').style.width = Math.round(p * 100) + '%';
    set($('#spMsg'), !STATE.loaded ? 'Opening the feeds' : n ? 'Ready' : 'Reading tonight’s games'); if ((STATE.loaded && age > 3200 && (n || age > 6000)) || age > 9000) hideSplash();
  }
  function hideSplash() { if (spGone) return; spGone = true; $('#spBar').style.width = '100%'; const s = $('#splash'); s.classList.add('out'); setTimeout(() => s.remove(), 650); }

  function onClick(e) {
    const t = (s) => e.target.closest(s); let b;
    if ((b = t('#dock [data-t]'))) { if (cur === b.dataset.t) window.scrollTo({ top: 0, behavior: 'smooth' }); return show(b.dataset.t); }
    if ((b = t('[data-vadd]'))) return addLeg(b); if ((b = t('[data-tix]'))) return addTix(b);
    if ((b = t('[data-star],[data-funsave]'))) { const [id, stat, k, n] = (b.dataset.star || b.dataset.funsave).split('|'), on = FAVS.toggle({ id, stat, k: +k, n }); b.classList.toggle('on', on); MYB.toast(on ? 'Saved to Favorites' : 'Removed from Favorites'); return cur === 'favs' ? renderFavs(true) : 0; }
    if ((b = t('[data-ask]'))) return ask(b.dataset.ask);
    if ((b = t('[data-vg]'))) { VS.gid = b.dataset.vg; const g = STATE.games.get(VS.gid); if (g && !INTEL.get(g.id)) INTEL.ensure(g, { props: true, deep: true }).catch(() => { }); renderVision(true); return b.scrollIntoView?.({ block: 'nearest', inline: 'center' }); }
    if ((b = t('[data-fac]'))) { const k = b.dataset.fac; VS.f.has(k) ? VS.f.delete(k) : VS.f.add(k); return renderVision(true); }
    if ((b = t('[data-vf]'))) return setF(...b.dataset.vf.split('|'));
    if (t('[data-vall]')) { VS.all = true; return renderVision(true); } if ((b = t('[data-buy]'))) return buyTix(b);
    if ((b = t('[data-bxs]'))) { const [g, s] = b.dataset.bxs.split('|'); BX.side[g] = s; return finder(STATE.games.get(g), true); } if ((b = t('[data-ocm]'))) { const [g, m] = b.dataset.ocm.split('|'); OC.mode[g] = m; return finder(STATE.games.get(g), true); }
    if (t('[data-fast]')) { alDone(); if (location.hash) location.hash = ''; return goFast(); }
    if ((b = t('[data-ph]'))) return phone(b.dataset.ph);
    if ((b = t('[data-open]'))) { if (b.id === 'alert') alDone(); location.hash = 'game-' + b.dataset.open; return; }
    if (t('#chatClr')) { chat = HELLO.map((x) => ({ ...x })); saveChat(); return renderChat(); } if (t('#splash')) return STATE.loaded && hideSplash();
    if ((b = t('[data-fopen]'))) { FS.open = b.dataset.fopen === '1'; FS.pick = null; FS.q = ''; FS.hits = []; set($('#fvForm'), favForm()); return FS.open && $('#fvForm').scrollIntoView({ block: 'end', behavior: 'smooth' }); }
    if ((b = t('[data-fhit]'))) { const [id, n] = b.dataset.fhit.split('|'); FS.pick = { id, n }; } else if (t('[data-fclear]')) FS.pick = null; else if ((b = t('[data-fstat]'))) { FS.stat = b.dataset.fstat; const R = VISION.RUNGS[FS.stat]; FS.k = R[Math.min(R.length - 1, FS.stat === 'dd' ? 0 : FS.stat === 'stl' || FS.stat === 'blk' ? 0 : 2)]; } else if ((b = t('[data-fk]'))) FS.k = +b.dataset.fk; else if (t('[data-fsave]') && FS.pick) { const x = { ...FS.pick, stat: FS.stat, k: FS.k }; if (!FAVS.has(x)) FAVS.toggle(x); FS.open = false; FS.pick = null; MYB.toast('Saved to Favorites'); FAVS.tick(); return renderFavs(true); } else return;
    set($('#fvForm'), favForm());
  }
  async function phone(a) {
    try {
      if (a === 'on') { const s = await RADAR.PHONE.connect(); if (s === 'denied') MYB.toast('This phone blocked notifications'); }
      else if (a === 'off') { await RADAR.PHONE.off(); MYB.toast('Phone alerts are off'); }
      else if (a === 'copy') { await navigator.clipboard.writeText(RADAR.PHONE.code()); MYB.toast('Code copied'); }
    } catch (e) { console.warn('phone alerts', e); MYB.toast(a === 'copy' ? 'Could not copy. Try again.' : 'Could not turn on alerts. Try again.'); }
    radOpen = true; renderRadar();
  }
  function setF(k, v) { VS[k] = k === 'n' ? +v : v; VS.all = false; U.store.set('vfilter', { tab: VS.tab, risk: VS.risk, n: VS.n, mix: VS.mix, sort: VS.sort }); renderVision(true); }
  /* The keyboard. iOS does not shrink the page for it: it lays the keyboard on top and slides the whole page up until the box
     you type in shows. So the chat (and any popup) is pinned to exactly the part of the screen that stays visible, it moves
     there before the keyboard arrives so iOS has nothing left to slide, and the page behind it cannot be dragged. */
  function keyboard() {
    const vv = window.visualViewport, R = document.documentElement, typing = () => { const e = document.activeElement; return e && /^(INPUT|TEXTAREA)$/.test(e.tagName) && !/^(checkbox|radio|button|submit|range)$/.test(e.type) ? e : null; };
    let full = 0, wide = 0, guess = 0, t = 0;
    const put = (h, top, kb) => { R.style.setProperty('--vh', Math.round(h) + 'px'); R.style.setProperty('--vt', Math.round(top) + 'px'); const was = document.body.classList.contains('kb'); document.body.classList.toggle('kb', kb); if (kb && cur === 'buddy') { if (window.scrollY) window.scrollTo(0, 0); if (!was) requestAnimationFrame(down); } };
    const fit = () => {
      const h = vv ? vv.height : window.innerHeight, w = window.innerWidth; if (w !== wide) { wide = w; full = 0; }
      const el = typing(); if (!el) full = Math.max(h, R.clientHeight); else full = Math.max(full, h, R.clientHeight);
      const real = el && full - h > 120; if (real) { guess = 0; U.store.set('kbh', { w, k: Math.round(full - h) }); }
      if (guess && el) return put(full - guess, vv ? vv.offsetTop : 0, true);
      put(real ? h : full, real && vv ? vv.offsetTop : 0, !!real); if (real && cur === 'buddy') down();
    };
    const pinned = (e) => e && (e.id === 'ask' || e.closest?.('.modal'));
    // before the keyboard slides in: take the size it had last time
    document.addEventListener('focusin', () => { const e = typing(); if (!pinned(e) || !matchMedia('(pointer: coarse)').matches) return; const k = U.store.get('kbh'); guess = k?.w === window.innerWidth ? k.k : Math.round(full * 0.44); fit(); clearTimeout(t); t = setTimeout(() => { guess = 0; fit(); }, 900); });
    document.addEventListener('focusout', () => { guess = 0; setTimeout(fit, 60); });
    vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); window.addEventListener('resize', fit); window.addEventListener('scroll', () => { if (document.body.classList.contains('kb')) fit(); }, { passive: true });
    document.addEventListener('touchmove', (e) => { if (!document.body.classList.contains('kb') || cur !== 'buddy' || document.querySelector('.modal:not([hidden])')) return; const c = e.target.closest?.('#chat'); if (e.target.closest?.('#chips') || (c && c.scrollHeight > c.clientHeight + 1)) return; e.preventDefault(); }, { passive: false });
    // send and the suggestion chips keep the keyboard up, like any messenger
    document.addEventListener('mousedown', (e) => { if (document.body.classList.contains('kb') && e.target.closest?.('.snd, #chips button')) e.preventDefault(); });
    fit();
  }
  function init() {
    document.addEventListener('click', onClick); for (const ev of ['pointerdown', 'touchmove']) document.addEventListener(ev, () => (touchAt = Date.now()), { passive: true, capture: true }); window.addEventListener('scroll', () => (touchAt = Date.now()), { passive: true });
    document.addEventListener('pointermove', ocMove, { passive: true }); document.addEventListener('pointerdown', ocMove, { passive: true }); document.addEventListener('submit', (e) => { if (e.target.id !== 'send') return; e.preventDefault(); const i = $('#ask'); const q = i.value; i.value = ''; ask(q); });
    document.addEventListener('toggle', (e) => { if (e.target.dataset?.radset != null) radOpen = e.target.open; const ko = e.target.dataset?.tko; if (ko && VS.open.has(ko) !== e.target.open) { e.target.open ? VS.open.add(ko) : VS.open.delete(ko); if (e.target.open && cur === 'vision') renderVision(true); } }, true); document.addEventListener('input', (e) => { if (e.target.id === 'fQ') search(e.target.value); }); document.addEventListener('change', async (e) => { if (e.target.dataset?.vs) return setF(e.target.dataset.vs, e.target.value); const k = e.target.dataset?.rad; if (k === 'on') RADAR.setOn(e.target.checked); });
    // app feel: no pinch or double-tap zoom
    for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }); document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false }); document.addEventListener('dblclick', (e) => e.preventDefault());
    keyboard();
    const go = (h) => { if (/^#fast/.test(h)) goFast(); else if (/^#game-\d+$/.test(h)) location.hash = h.slice(1); };
    navigator.serviceWorker?.addEventListener?.('message', (e) => { if (e.data?.go) go(String(e.data.go)); }); if (/^#fast/.test(location.hash)) setTimeout(goFast, 1200);
    (window.requestIdleCallback || setTimeout)(() => wall()); window.addEventListener('resize', () => setTimeout(wall, 120)); const t = setInterval(() => { splash(); if (spGone) clearInterval(t); }, 150); document.body.dataset.tab = 'games';
  }
  return { init, show, render, finder, alert, touching, touched: () => touchAt > 0, tab: () => cur, ask, VS };
})();
