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
    return `<div class="leg${o.mini ? ' mini' : ''}">${UI.avatarHTML(l.p, l.g)}<div class="leg-m"><b>${E(who)}</b><span>${E(sel)}${st && !o.mini && !o.edge ? ` <em class="tag ${st[1]}">${st[0]}</em>` : ''}</span><small>${o.gm ? `${E(l.g.away.abbr)}@${E(l.g.home.abbr)} · ` : ''}${l.price != null ? `${o.edge && !o.top ? `Real <b>${P(l.fair)}</b> vs ask <b>${C(l.price)}</b>` : `Ask <b>${C(l.price)}</b>${o.mini || o.top ? '' : ` · max ${C(l.buy)}`}`}${o.form && l.h ? `<br>${o.top ? 'L10' : 'Last 10'} <b>${l.h.l10.h}/${l.h.l10.n}</b> · season <b>${l.h.season.h}/${l.h.season.n}</b>` : ''}` : l.p?.thin ? `No real price yet: ${C(l.p.thin.bid)} bid, ${C(l.p.thin.ask)} ask` : (l.buy >= 0.03 ? `Buy at <b>${C(l.buy)}</b> or less when it posts` : 'Wait for Kalshi’s price')}</small></div><div class="leg-p">${o.top && l.ev != null ? `<b>${P(l.fair)}</b><small>${l.ev >= minOf(l) ? `<i class="pos">${U.signed(l.ev * 100, 1)}¢ edge</i>` : `buy at ${C(buyAt(l))}`}</small></div>` : o.edge && l.ev != null ? (l.ev >= minOf(l) ? `<b class="ok">${U.signed(l.ev * 100, 1)}¢</b><small>edge</small></div>` : `<b class="hi">${C(buyAt(l))}</b><small>buy at</small></div>`) : `<b>${P(l.fair)}</b><small>${l.ev == null ? 'true' : o.mini ? (l.fair > l.price ? `<i class="pos">${U.signed((l.fair - l.price) * 100, 1)}¢ under real</i>` : 'at fair price') : `<i class="${l.ev >= 0 ? 'pos' : 'neg'}">${U.signed(l.ev * 100, 1)}¢ EV</i>`}</small></div>`}${o.noadd ? '' : `<div class="leg-a">${o.mini ? '' : star(l)}<button class="addb${MYB.has(l.p.id) ? ' on' : ''}" data-vadd="${E(id)}" aria-label="Add to My Bets or a parlay"><i class="pl"></i><i class="ck"></i></button></div>`}</div>`;
  }
  /** the most to pay for this leg and still have a real edge after fees */
  const minOf = (l) => l.min ?? VISION.MIN, buyAt = (l) => Math.max(0.01, Math.floor(U.breakEven(Math.max(0, l.fair - minOf(l))) * 100 + 1e-6) / 100);
  const dirTag = (c) => { const G = [...new Set(c.legs.map((l) => l.g))]; return G.length === 1 ? `${E(G[0].away.abbr)} @ ${E(G[0].home.abbr)}` : `${G.length} games`; };
  const kurl = (l) => { const m = KALSHI.marketsFor(l.g.kkey).find((x) => x.ticker === l.p.ticker); return KALSHI.link(m) || l.p.url || 'https://robinhood.com/us/en/prediction-markets/mens-pro-basketball/'; };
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
      <div class="duel"><div><label>Real chance</label><b>${P(c.p)}</b></div><div><label>${live ? 'Live price' : 'Pay up to'}</label><b class="lp">${live ? C(c.ask) : max}</b></div><div><label>${live ? (edge >= VISION.MIN ? 'Edge' : 'Buy at') : 'Fair payout'}</label><b class="${edge == null ? '' : edge >= VISION.MIN ? 'ok' : 'hi'}">${live ? (edge >= VISION.MIN ? U.signed(edge * 100, 1) + '¢' : max) : `${(1 / c.p).toFixed(1)}x`}</b></div></div>
      <div class="gap" role="img" aria-label="Real chance ${P(c.p)}${live ? `, live price ${C(c.ask)}` : ''}"><i style="width:${(c.p * 100).toFixed(1)}%"></i>${live ? `<u style="width:${(c.ask * 100).toFixed(1)}%"></u>` : ''}</div>
      <div class="tkt-legs">${c.legs.map((l) => legHTML(l, { mini: true, noadd: true, gm: !one, form: true })).join('')}</div>
      ${c.best && live ? bestHTML(c, max) : live ? `<p class="stress ${!c.near ? 'ok' : 'thin'}">${c.own != null ? `Our own read is ${P(c.own)}, the legs’ prices say ${P(c.ask)}. ` : ''}${!c.near ? `<b>Worth it at ${max} or less.</b>` : `<b>Too thin at this price.</b> It becomes a buy at ${max}.`} $10 pays $${(10 / c.cost).toFixed(0)}.</p>` : `<p class="stress">${noMax ? 'Kalshi has not posted every leg, and a rotation player was just ruled out. Kalshi reprices that better than we do, so wait for the real price.' : 'Kalshi has not posted every leg yet. Pay no more than the price above: it already allows for Kalshi knowing more than we do.'}</p>`}
      ${live && !c.live ? COACH.checkHTML(id, { p: c.p, ask: c.ask, n: c.n, rec: c.rec, late: c.late, lim: c.lim, gids: [...new Set(c.legs.map((l) => l.g.id))], dk: c.legs[0].g.dateKey }) : ''}
      ${o.why === false ? '' : `<details class="more"${op ? ' open' : ''} data-tko="${E(id)}"><summary>Why it wins, and what could beat it</summary>${op ? `${c.legs.map(caseHTML).join('')}
        <div class="case"><h5>How the legs work together</h5><ul class="bul">${talk.length ? talk.map((x) => `<li class="${x.up ? 'g' : 'b'}">When <b>${E(x.a)}</b> hits, ${E(x.b)} goes from ${P(x.from)} to <b>${P(x.to)}</b>: ${E(x.why)}.</li>`).join('') : ''}${VISION.whyTicket(c).slice(0, -1).filter((x) => !/^Most likely/.test(x)).map((x) => `<li>${E(x)}</li>`).join('')}<li class="b">${E(VISION.whyTicket(c).find((x) => /^Most likely/.test(x)) || '')}</li></ul></div>
        ${r ? `<p class="receipt"><b>Tested:</b> ${c.n}-leg tickets rated near ${r[0]}% hit ${r[1]}% over ${r[3]} past tickets${r[3] < 200 ? ', a small sample' : ''}.</p>` : ''}` : ''}</details>`}
      ${o.noadd ? '' : `<div class="tkt-b">${live ? `<a class="gbtn green sm" href="${E(kurl(c.legs[0]))}" target="_blank" rel="noopener" data-buy="${E(id)}">${!c.near || c.best ? 'Buy up to' : 'Bid'} ${max}</a>` : ''}<button class="gbtn sm" data-tix="${E(id)}">${live ? 'I bought it' : 'Save this ticket'}</button></div>`}</div>`;
  }
  // Robinhood quotes combos itself, so buying means: open the game there with the legs and the limit price in hand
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
      ${night ? '<p class="nb"><b>Night-before read.</b> Robinhood opens player props on game day, so these show the price to pay. They re-check themselves when injuries or lineups change.</p>' : ''}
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
  const PROOF = `<h4 class="vh"><i></i>How real is an edge here?</h4><ul class="bul proof"><li>We checked our past numbers against Kalshi’s real pre-game price on ${VISION.RECORD.price.props.toLocaleString('en-US')} props from ${VISION.RECORD.price.games} games. <b>Kalshi was the better forecast.</b></li><li>So every chance shown starts at Kalshi’s price and moves toward ours only as far as that test supports: about a quarter of the gap in the morning, a seventh near tip.</li><li>Tested both ways across the season, gaps under 1¢ did <b>not</b> make money, so the app no longer calls them edges. At Robinhood’s fees, ordinary gaps of 1–2¢ made nothing either, so a pick now needs 2¢, bought more than three hours early: ${PICKS.CALM.n} of those made ${PICKS.CALM.profit}¢ each, which is a lean and not proof.</li><li>One ticket per game built from steady 70–94% legs, chosen by chance against price, finished ahead when bought two or more hours before tip, in both halves of the season: +2.8¢ to +3.7¢ a contract for four legs after Robinhood’s fees. Bought in the last 90 minutes it lost a little. The swings are still large enough that luck could explain it. It assumes the combo costs what its legs multiply to; if Kalshi asks about 6% more, the profit is gone.</li><li><b>Next man up</b> is the one place our numbers beat the market: points and assists when 32+ regular minutes just went missing from the player’s own team. Players projected for 24+ minutes in that spot hit ${PICKS.NMU.rec.hit}% at a ${PICKS.NMU.rec.ask}¢ average ask, ${U.signed(PICKS.NMU.rec.profit, 1)}¢ a contract after fees on ${PICKS.NMU.rec.n} props, ahead in both halves of the season. The range runs from ${U.signed(PICKS.NMU.rec.lo, 1)}¢ to ${U.signed(PICKS.NMU.rec.hi, 1)}¢.</li><li>Live player props are priced fairly: on 40,030 real in-game prices, buying our “edges” lost money. So during games the app shows Kalshi’s chance and sells no live prop as an edge.</li><li>Live game lines and Kalshi’s combo quotes have not been tested this way. Bet small.</li></ul>`;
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
      ${S.wait.length ? `<h4 class="vh"><i></i>${PG.list.some((c) => c.ask == null) ? 'More tickets' : 'Waiting on a price'}</h4>${S.wait.slice(0, 6).map((c) => ticketHTML(c, VISION.RISK[c.risk]?.name)).join('')}` : ''}
      ${PROOF}<h4 class="vh"><i></i>Track record</h4><p class="receipt">${rec.tickets ? `<b>On this device:</b> ${rec.won} of ${rec.tickets} tickets hit (expected ${rec.exp.toFixed(1)}), ${rec.legHit} of ${rec.legs} legs.${rec.priced ? ` At the prices shown, ${rec.priced} tickets ${rec.profit >= 0 ? 'made' : 'lost'} ${Math.abs(rec.profit * 100).toFixed(0)}¢ per $1 contract in total.` : ''}` : 'Same-game tickets shown before tip-off are saved here with their price and graded from the final box score.'}</p></div></section>`;
  }
  function pickVision(L) {
    const G = VS.gid === 'all' ? L : L.filter((g) => g.id === VS.gid), S = VISION.singles(G), K = VISION.RISK[VS.risk], inB = (l) => !K || (l.price >= (VS.risk === 'long' ? 0 : K.lo) && l.price < K.hi), A = S.priced.filter(inB), good = A.filter((l) => l.ev >= minOf(l)).sort((a, b) => b.ev / (b.price + U.fee(b.price)) - a.ev / (a.price + U.fee(a.price))), near = A.filter((l) => l.ev < minOf(l) && l.ev > -0.03 && !COACH.legLeaks(l).length), TP = VISION.top(G, 40).filter(inB).filter((l) => l.ev < minOf(l)), show = VS.all ? near : near.slice(0, 10);
    const R = VISION.TOPREC, row = (l, i, L, top) => { const id = 's' + l.g.id + l.p.id, op = VS.open.has(id); return `<div class="vpick"><span class="rk cr">${i + 1}</span>${legHTML(l, { edge: true, gm: true, form: true, top: top === true })}${l.ev >= minOf(l) ? COACH.legStake(l) : ''}<details class="more"${op ? ' open' : ''} data-tko="${E(id)}"><summary>Why</summary>${op ? caseHTML(l) : ''}</details></div>`; };
    return `<section class="window vg"><div class="titlebar"><span class="tb-t">Single picks<small>${good.length ? `${good.length} real edge${good.length > 1 ? 's' : ''} right now` : ''}</small></span></div><div class="vbody">
      ${fchips('risk', RISKS)}${loading(G)}
      <h4 class="vh"><i></i>Buy now</h4>${good.map((l, i) => row(l, i)).join('') || `<p class="muted">${S.open.length && !S.priced.length ? 'Robinhood has not opened these props yet.' : 'No price beats its real chance after fees right now. The app checks every minute; edges show up most when a starter is ruled out.'}</p>`}
      ${TP.length ? `<h4 class="vh"><i></i>Most likely to hit</h4><p class="stress"><b>For parlays:</b> each night’s top ${R.n} picks chosen this way hit <b>${Math.round(R.hit[0])}–${Math.round(R.hit[1])}%</b> and finished ${U.signed(R.profit[0], 1)}¢ to ${U.signed(R.profit[1], 1)}¢ a contract after Robinhood’s fees. That is about break-even: likely, but not cheap. Use them as parlay legs, not as single bets.</p>${TP.map((l, i) => row(l, i, TP, true)).join('')}` : ''}
      ${show.length ? `<h4 class="vh"><i></i>Close, at the right price</h4><p class="nb">These are not buys at today’s ask. Each shows the price that would make it one.</p>${show.map((l, i) => row(l, i)).join('')}` : ''}
      ${near.length > show.length ? `<button class="gbtn sm" data-vall="1">Show all ${near.length}</button>` : ''}
      ${S.open.length && VS.risk === 'all' ? `<h4 class="vh"><i></i>Waiting on a price</h4>${S.open.slice(0, VS.all ? 60 : TP.length ? 12 : 30).map((l, i) => row(l, i)).join('')}` : ''}</div></section>`;
  }
  /** the open game: edges to buy now, then the closest lines with the price that turns them into a buy, then how the picks from before tip are doing */
  function gamePicks(g, buys, count) {
    const S = VISION.singles([g]).priced, on = new Set(buys.map((p) => p.id)), who = new Set(buys.map((p) => p.data?.player?.espnId).filter(Boolean)), live = g.state === 'in';
    const src = (p) => { const s = VISION.source(p, g); return `<div class="src ${s.k}"><b>${E(s.t)}</b><p>${E(s.x)}</p><small>${E(s.r)}</small></div>`; };
    const near = []; if (g.state !== 'post') for (const l of S.filter((l) => !on.has(l.p.id) && l.ev < minOf(l) && l.fair >= 0.3 && !COACH.legLeaks(l).length && (l.line || l.p.px === 'rh')).map((l) => ({ l, d: Math.round((l.price - buyAt(l)) * 100), n: !live && !l.line && PICKS.nextUp(l.pl, l.stat) ? 1 : 0 })).filter((x) => x.d <= 4).sort((a, b) => a.d - b.d || b.n - a.n || b.l.ev - a.l.ev)) { const k = l.l.line ? l.l.stat : l.l.pl.espnId; if (who.has(k)) continue; who.add(k); near.push(l); if (near.length === 6 || (near.length > 3 && l.d > 2)) break; }
    const row = ({ l, d }) => { const id = 'g' + l.g.id + l.p.id, op = VS.open.has(id); return `<div class="vpick">${legHTML(l, { edge: true, form: true })}<p class="tgt">${d > 0 ? `<b>${d}¢ away.</b> ` : ''}Buy at <b>${C(buyAt(l))}</b> or less. It costs ${C(l.price)} now.</p><details class="more"${op ? ' open' : ''} data-tko="${E(id)}"><summary>Why, and what could beat it</summary>${op ? src(l.p) + caseHTML(l) : ''}</details></div>`; };
    const T = g.state === 'pre' ? [] : COACH.tip(g), won = T.filter((x) => x.st === 'hit').length;
    return { n: near.length, src, tail: `${near.length ? `<h4 class="subh">Close: the price to wait for</h4>${near.map(row).join('')}` : ''}
      ${T.length ? `<h4 class="subh">Picks from before tip<small>${won} of ${T.length} hit${live ? ' so far' : ''}</small></h4>${T.map((x) => `<div class="tipr ${x.st}"><span><b>${E(x.name)}</b> ${x.k}+ ${E(MODEL.LABEL[x.stat] || '')}<small>${C(x.a)} ask before tip${x.tag ? ' · ' + E(x.tag) : ''}</small></span><i>${x.v == null ? '' : `${x.v}/${x.k}`}</i><em>${x.st === 'hit' ? 'Hit' : x.st === 'lost' ? 'Missed' : x.p != null ? P(x.p) : ''}</em></div>`).join('')}` : ''}
      ${count}` };
  }
  /** the game's one best parlay, same ticket as in Visionary */
  const gameTicket = (g) => (g.state === 'post' ? '' : VISION.perGame([g], { risk: 'all', n: 0, sort: 'edge', gid: g.id }).list.map((c) => ticketHTML(c, VISION.RISK[c.risk]?.name)).join(''));
  function renderVision(force) {
    if ((!force && touching()) || (COACH.typing() && $('#visionView').contains(document.activeElement))) return; const L = slate(), box = $('#visionView'), up = L.filter((g) => g.state !== 'post');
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
    if (!$('#fvList')) box.innerHTML = '<div class="vhead"><div class="eye st"><i></i></div><div><h2>Favorites</h2><p>Rechecked before every game</p></div></div><div id="fvList" class="fvl"></div><div id="fvForm"></div>';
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
  const COLS = [['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST'], ['t3', '3PT'], ['t2', '2PT'], ['blk', 'BLK'], ['stl', 'STL'], ['pm', '+/−']], MARK = { pts: [25, 8, 6], reb: [12, 5, 4], ast: [10, 4, 3] }; // big number whatever the minutes · smallest that can glow · smallest expectation that can disappoint
  const tail = (l, n) => { let s = 0, t = Math.exp(-l); for (let i = 0; i <= n; i++) { s += t; t *= l / (i + 1); } return s; }; // Poisson, n or fewer
  /** how he is doing: against his own season rate for the minutes played, or a number that is big or poor for anyone */
  function tone(g, p, k) {
    const v = p[k] || 0, m = p.min || 0, two = [(p.fgm || 0) - (p.fg3m || 0), (p.fga || 0) - (p.fg3a || 0)];
    if (k === 'pm') return v >= 10 ? 'hi' : v <= -10 ? 'lo' : ''; if (k === 'blk' || k === 'stl') return v >= 3 ? 'hi' : '';
    if (k === 't3') { const a = p.fg3a || 0, x = p.fg3m || 0; return x >= 5 || (x >= 3 && x / a >= 0.45) ? 'hi' : a >= 4 && x / a <= 0.2 ? 'lo' : ''; }
    if (k === 't2') return two[1] >= 4 && two[0] / two[1] >= 0.65 ? 'hi' : two[1] >= 5 && two[0] / two[1] <= 0.3 ? 'lo' : '';
    const [big, fl, need] = MARK[k]; if (v >= big) return 'hi'; const L = INTEL.get(g.id)?.players.get(p.espnId)?.logs?.filter((x) => x.min > 0); if (!L || L.length < 5) return '';
    const w = k === 'pts' ? 2 : 1, e = U.sum(L.map((x) => x[k] || 0)) / U.sum(L.map((x) => x.min)) * m; // points come in twos and threes, so half as many events
    if (m >= 6 && v >= fl && 1 - tail(e / w, Math.ceil(v / w) - 1) <= 0.1) return 'hi'; return m >= 12 && e >= need && tail(e / w, Math.floor(v / w)) <= 0.1 ? 'lo' : '';
  }
  function boxHTML(g) {
    const box = STATE.box.get(g.id); if (g.state === 'pre') return ''; if (!box?.players?.length) return '<p class="muted small">Loading the box score…</p>';
    const side = BX.side[g.id] || 'away', sideOf = (p) => p.ha || (String(p.teamId) === String(g.home.id) ? 'home' : 'away'), L = box.players.filter((p) => sideOf(p) === side && p.min > 0).sort((a, b) => (b.starter ? 1 : 0) - (a.starter ? 1 : 0) || b.min - a.min), now = Date.now();
    const sum = (k) => U.sum(L.map((p) => p[k] || 0)), val = (p, k) => (k === 't3' ? `${p.fg3m || 0}/${p.fg3a || 0}` : k === 't2' ? `${(p.fgm || 0) - (p.fg3m || 0)}/${(p.fga || 0) - (p.fg3a || 0)}` : k === 'pm' ? ((p.pm || 0) > 0 ? '+' : (p.pm || 0) < 0 ? '−' : '') + Math.abs(p.pm || 0) : String(p[k] || 0));
    const cell = (p, k) => { const v = val(p, k), id = g.id + p.name + k, o = BX.prev.get(id); if (!o || o.v !== v) BX.prev.set(id, { v, at: o ? now : 0 }); return `<td class="${[tone(g, p, k), now - BX.prev.get(id).at < 3000 ? 'fl' : '', v === '0' || v === '0/0' ? 'z' : '', /^t[23]$/.test(k) ? 'fr' : ''].filter(Boolean).join(' ')}">${v}</td>`; };
    const LN = new Map(); for (const p of L) { const n = last(p.name); LN.set(n, (LN.get(n) || 0) + 1); } const bn = (p) => (LN.get(last(p.name)) > 1 ? `${p.name[0]}. ${last(p.name)}` : last(p.name));
    const T = { pts: sum('pts'), reb: sum('reb'), ast: sum('ast'), fg3m: sum('fg3m'), fg3a: sum('fg3a'), fgm: sum('fgm'), fga: sum('fga'), blk: sum('blk'), stl: sum('stl'), pm: g[side].score - g[side === 'home' ? 'away' : 'home'].score };
    return `<div class="segs t">${['away', 'home'].map((s) => `<button class="${s === side ? 'on' : ''}" data-bxs="${g.id}|${s}"><b>${E(g[s].name)}</b><small>${g[s].score}</small></button>`).join('')}</div>
      <table class="bxs"><thead><tr><th>Player</th>${COLS.map((c) => `<th class="${/^t[23]$/.test(c[0]) ? 'fr' : ''}">${c[1]}</th>`).join('')}</tr></thead><tbody>${L.map((p) => `<tr class="${p.starter ? 'st' : ''}"><th aria-label="${E(p.name)}"><b>${p.jersey !== '' && p.jersey != null ? `<i class="jn">#${E(p.jersey)}</i> ` : ''}<span${bn(p).length > 10 ? ' class="lng"' : ''}>${E(bn(p))}</span></b><small>${Math.round(p.min)} min${p.pf >= 4 ? ` · <em>${p.pf} fouls</em>` : ''}</small></th>${COLS.map((c) => cell(p, c[0])).join('')}</tr>`).join('')}<tr class="tt"><th>Team</th>${COLS.map(([k]) => `<td${/^t[23]$/.test(k) ? ' class="fr"' : ''}>${val(T, k)}</td>`).join('')}</tr></tbody></table>
      <p class="muted small bxn"><i class="hi">Green</i> is well above his own average for the minutes, or big for anyone. <i class="lo">Red</i> is well below.${g.state === 'in' ? ` Updated ${Math.max(0, Math.round((now - box.at) / 1000))}s ago.` : ''}</p>`;
  }
  function boxPaint(g) { const bx = $('#fBoxBox'); if (!bx) return; bx.hidden = g.state === 'pre'; if (!bx.hidden && bx.open) UI.morph($('#fBoxS'), boxHTML(g)); }

  // ---------- odds chart ----------
  const OC = { mode: {}, data: null };
  /** the win chance at every play so far, from our own model, with the clock time and the score of each play */
  function past(g) {
    const P0 = g.plays; if (!P0?.length || g.sEff == null) return []; const k = Math.round(g.sEff * 2); if (g._past?.p === P0 && g._past.k === k) return g._past.d;
    const d = []; let last = ''; for (const p of P0) { if (p.hs == null || p.as == null || p.per < 1) continue; const el = U.minutesElapsed(p.per, p.clk ?? 0), sig = `${p.hs}|${p.as}|${Math.floor(el * 3)}`; if (sig === last) continue; last = sig; const rem = p.per > 4 ? (p.clk ?? 0) / 60 : 48 - el; d.push({ id: p.id, per: p.per, clk: p.clk ?? 0, el, t: p.at || 0, a: p.as, h: p.hs, p: MODEL.pHomeWin({ pre: false, post: false, margin: p.hs - p.as, elapsed: Math.max(el, 0.01), rem, tau: Math.max(0, rem / 48), period: p.per, clockSec: p.clk ?? 0 }, g.sEff) }); }
    g._past = { p: P0, k, d, turns: turns(d) }; return d;
  }
  /** the stretches (up to five game minutes) that moved the odds most, biggest three, in game order */
  function turns(d) {
    const C0 = []; for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length && d[j].el - d[i].el <= 5; j++) { const v = d[j].p - d[i].p; if (Math.abs(v) >= 0.09) C0.push({ i, j, v, w: Math.abs(v) - (d[j].el - d[i].el) * 0.004 }); }
    C0.sort((a, b) => b.w - a.w); const out = []; for (const c of C0) { if (out.some((o) => c.i < o.j && c.j > o.i)) continue; out.push(c); if (out.length === 3) break; }
    return out.sort((a, b) => a.i - b.i).map((c) => { const A = d[c.i], B = d[c.j], s = c.v > 0 ? 'home' : 'away', f = s === 'home' ? B.h - A.h : B.a - A.a, o = s === 'home' ? B.a - A.a : B.h - A.h; return { s, v: Math.abs(c.v), f, o, A, B }; });
  }
  /** where the odds would go: the trailing team level, or the leader stretching it, by the next checkpoint */
  function nextUp(g) {
    const ls = g.ls; if (g.state !== 'in' || ls.rem < 3.5) return ''; const q = Math.min(4, ls.period || 1), left = q * 12 - ls.elapsed, cp = q === 4 ? 46 : left >= 3 ? q * 12 : q === 3 ? 42 : (q + 1) * 12, at = cp === 46 ? 'with 2:00 left' : cp === 42 ? 'by midway in Q4' : cp === 24 ? 'by halftime' : `by the end of Q${cp / 12}`, pr = (m) => MODEL.pHomeWin({ pre: false, post: false, margin: m, elapsed: cp, rem: 48 - cp, tau: (48 - cp) / 48, period: 4, clockSec: 1 }, g.sEff), m = ls.margin;
    if (Math.abs(m) <= 2) return `<b>${E(g.home.abbr)} up 6 ${at}</b> → ${P(pr(6))} · <b>${E(g.away.abbr)} up 6</b> → ${P(1 - pr(-6))}`;
    const T = m > 0 ? 'away' : 'home', Z = m > 0 ? 'home' : 'away', w = (s, v) => (s === 'home' ? pr(v) : 1 - pr(v)), up = Math.abs(m) + 5; return `<b>${E(g[T].abbr)} ties it ${at}</b> → ${P(w(T, 0))} · <b>${E(g[Z].abbr)} up ${up}</b> → ${P(w(Z, m > 0 ? up : -up))}`;
  }
  function oddsHTML(g) {
    const D = past(g); if (g.state === 'post' && !D.length && !(g.wpHist?.length > 3)) return '';
    const live = g.state === 'in', pre = g.state === 'pre', mode = live ? OC.mode[g.id] || 'full' : pre && OC.mode[g.id] ? OC.mode[g.id] : 'full', W = 340, H = 118, L = 30, R = 10, T = 7, B = 15, now = Date.now(), pj = live && mode === 'full' ? RADAR.projected(g) : null, c = RADAR.clock(g, mode === 'h1' ? 1 : mode === 'm15' ? 0.25 : 0);
    const S = []; let x0, x1, ticks = [], fmt, mark = null, nowX = null, band = null, at = null;
    if (mode === 'full' && !pre) {
      const h = g.wpHist || [], m = D.length ? D.map((p) => [p.el, p.p]) : h.map((p) => [p.el, p.wp]); if (live && g.wp != null) m.push([Math.max(g.ls.elapsed, m.length ? m[m.length - 1][0] : 0), g.wp]);
      const W0 = D.filter((p) => p.t > 0), k = []; let i = 0; if (W0.length > 1) for (const q of c.k) { if (q.t < W0[0].t || q.t > W0[W0.length - 1].t + (live ? 9e5 : 6e4)) continue; while (i < W0.length - 1 && W0[i + 1].t <= q.t) i++; const u = W0[i], v = W0[i + 1]; k.push([v ? u.el + (v.el - u.el) * U.clamp((q.t - u.t) / Math.max(1, v.t - u.t), 0, 1) : live ? g.ls.elapsed : u.el, q.p]); } else for (const p of h) if (p.kp != null) k.push([p.el, p.kp]);
      x0 = 0; x1 = Math.max(48, live ? g.ls.elapsed + g.ls.rem : m.length ? m[m.length - 1][0] : 48);
      S.push({ k: 'mod', n: 'Real chance', d: m }, { k: 'kal', n: 'Market price', d: k });
      if (pj) { const q = (d) => d.slice(0, -1).map((p) => [p.el, p.p]); band = [q(pj.hi), q(pj.lo)]; nowX = g.ls.elapsed; }
      ticks = [0, 12, 24, 36].map((v, i) => [v + 6, 'Q' + (i + 1)]); mark = [12, 24, 36, 48].filter((v) => v < x1); fmt = (v) => { const q = Math.min(4, Math.floor(v / 12) + 1); return v >= 48 ? 'End / OT' : `Q${q} ${U.fmtClock((q * 12 - v) * 60)}`; }; at = (v) => { let b = null; for (const p of D) { if (p.el > v + 0.01) break; b = p; } return b && (!live || v <= g.ls.elapsed + 0.2) ? b : null; };
    } else {
      const span = mode === 'h1' ? 36e5 : mode === 'm15' ? 9e5 : 0, w = D.filter((p) => p.t > 0), M = w.length > 1 ? w.map((p) => [p.t, p.p]) : c.m.map((p) => [p.t, p.p]), K = c.k.map((p) => [p.t, p.p]); x1 = now; x0 = span ? now - span : Math.min(now - 6e5, ...K.map((p) => p[0]), ...M.map((p) => p[0]));
      // the value the window opens with, so a quiet stretch still draws a line from edge to edge
      const cut = (d) => { const i = d.findIndex((p) => p[0] >= x0), o = i < 0 ? d.slice(-1) : i ? [d[i - 1]] : []; return [...o.map((p) => [x0, p[1]]), ...(i < 0 ? [] : d.slice(i))]; }, k = cut(K.length || !span ? K : RADAR.clock(g).k.map((p) => [p.t, p.p])), m = cut(M); if (g.kp != null && k.length) k.push([now, g.kp]); if (g.wp != null) m.push([now, g.wp]);
      S.push({ k: 'mod', n: 'Real chance', d: m }, { k: 'kal', n: 'Market price', d: k });
      fmt = (v) => new Date(v).toLocaleString([], x1 - x0 > 20 * 3600e3 ? { weekday: 'short', hour: 'numeric' } : { hour: 'numeric', minute: '2-digit' }); ticks = [0.08, 0.5, 0.92].map((f) => [x0 + (x1 - x0) * f, fmt(x0 + (x1 - x0) * f)]); if (g.date > x0 && g.date < x1) mark = [g.date]; at = (v) => { let b = null; for (const p of w) { if (p.t > v) break; b = p; } return b; };
    }
    // the short windows and the hours before tip-off move a few points: zoom the scale to them (always at least 20 points tall)
    let yl = 0, yh = 1, grid = [0.25, 0.5, 0.75]; if (pre || mode !== 'full') { const v = S.flatMap((s) => s.d.map((p) => p[1])); if (v.length) { const c = (Math.min(...v) + Math.max(...v)) / 2, h = Math.max(0.1, (Math.max(...v) - Math.min(...v)) / 2 + 0.03); yl = Math.max(0, Math.floor((c - h) * 20) / 20); yh = Math.min(1, Math.ceil((c + h) * 20) / 20); grid = []; for (let q = yl + 0.05; q < yh - 0.02; q += 0.05 * Math.ceil((yh - yl) / 0.2)) grid.push(q); } }
    // the away team pulls the line up, the home team pulls it down: the same order as the score table above
    const X = (v) => L + (v - x0) / (x1 - x0) * (W - L - R), flip = yl >= 0.5, Y = (p) => T + (flip ? yh - p : p - yl) / (yh - yl) * (H - T - B), path = (d) => d.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' '), vis = S.filter((s) => s.d.length > 1 && !(pre && s.k === 'mod')), lastOf = (k) => { const s = S.find((z) => z.k === k); return s?.d.length ? s.d[s.d.length - 1] : null; }, [ac, hc] = U.pairColors(g.away, g.home), side = (p) => (p >= 0.5 ? 'home' : 'away'), lab = (p) => (Math.abs(p - 0.5) < 0.004 ? '50' : `${Math.round(Math.max(p, 1 - p) * 100)}`);
    OC.data = { S: vis, x0, x1, L, R, W, fmt, g, at }; const mid = U.clamp(Y(0.5), T, H - B), M = S.find((z) => z.k === (pre ? 'kal' : 'mod'))?.d || [], tn = mode === 'full' && !pre && D.length ? g._past.turns : [];
    let s = `<svg viewBox="0 0 ${W} ${H}" class="oc" role="img" aria-label="Win chance over time: ${E(g.away.name)} above the middle line, ${E(g.home.name)} below"><defs><clipPath id="ocU"><rect x="0" y="0" width="${W}" height="${mid}"/></clipPath><clipPath id="ocD"><rect x="0" y="${mid}" width="${W}" height="${H}"/></clipPath><linearGradient id="ocA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${U.shade('#' + ac, 0.4)}"/><stop offset="1" stop-color="#${ac}" stop-opacity="0.5"/></linearGradient><linearGradient id="ocH" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#${hc}" stop-opacity="0.5"/><stop offset="1" stop-color="${U.shade('#' + hc, 0.3)}"/></linearGradient><linearGradient id="ocF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${U.shade('#' + hc, 0.3)}"/><stop offset="1" stop-color="#${hc}" stop-opacity="0.35"/></linearGradient></defs>`;
    for (const v of grid) s += `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="${Math.abs(v - 0.5) < 0.004 ? 'oh' : 'og'}"/><text x="${L - 4}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end">${lab(v)}</text>`;
    for (const m of mark || []) s += `<line x1="${X(m)}" x2="${X(m)}" y1="${T}" y2="${H - B}" class="og"/>`; for (const [v, t] of ticks) s += `<text x="${X(v).toFixed(1)}" y="${H - 3}" text-anchor="middle">${E(t)}</text>`;
    if (band) s += `<polygon points="${path(band[0])} ${path([...band[1]].reverse())}" class="ob"/>`;
    if (M.length > 1) { const pg = `${X(M[0][0]).toFixed(1)},${mid.toFixed(1)} ${path(M)} ${X(M[M.length - 1][0]).toFixed(1)},${mid.toFixed(1)}`; s += `<polygon points="${pg}" fill="url(#ocA)" clip-path="url(#ocU)"${flip ? ' style="display:none"' : ''}/><polygon points="${pg}" fill="url(#${flip ? 'ocF' : 'ocH'})"${flip ? '' : ' clip-path="url(#ocD)"'}/>`; }
    for (const z of [...vis].reverse()) s += `<polyline points="${path(z.d)}" class="ol ${z.k}"/>`;
    s += `<text x="${L + 4}" y="${T + 11}" class="ot">${E(g[flip ? 'home' : 'away'].abbr)}</text>`; if (!flip && yh > 0.5) s += `<text x="${L + 4}" y="${H - B - 4}" class="ot">${E(g.home.abbr)}</text>`;
    const lm = lastOf(pre ? 'kal' : 'mod'); if (lm && (live || pre)) s += `<circle cx="${X(lm[0]).toFixed(1)}" cy="${Y(lm[1]).toFixed(1)}" r="4.5" class="od mod${live ? ' pulse' : ''}"/>`;
    tn.forEach((t, i) => { const x = X((t.A.el + t.B.el) / 2), y = U.clamp(Y((t.A.p + t.B.p) / 2) + (t.s === 'home' ? -13 : 13), T + 8, H - B - 8); s += `<g class="oturn" data-pj="${E(t.B.id)}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8"/><text x="${x.toFixed(1)}" y="${(y + 3.6).toFixed(1)}" text-anchor="middle">${i + 1}</text></g>`; });
    s += `<line class="ox" y1="${T}" y2="${H - B}" x1="-9" x2="-9"/></svg>`;
    const op = CLOUD.odds(g)[0], ch = op && g.kp != null ? g.kp - op.p : null, fs = side(g.kp ?? g.wp ?? 0.5), pf = (p) => (fs === 'home' ? p : 1 - p), gap = g.kp != null && g.wp != null ? Math.round((pf(g.kp) - pf(g.wp)) * 100) : null, nx = nextUp(g);
    return `<div class="oc-h"><span class="oc-m">${g.kp != null && g.state !== 'post' ? `<i></i>Market <b>${E(g[fs].abbr)} ${C(pf(g.kp))}</b>` : `<b>${g.state === 'post' ? 'How it was won' : 'Win chance'}</b>`}</span>${g.state === 'post' ? '' : `<span class="segs m">${[['full', pre ? 'Since open' : 'Full game'], ['h1', '1 hour'], ['m15', '15 min']].map(([k, t]) => `<button class="${mode === k ? 'on' : ''}" data-ocm="${g.id}|${k}" aria-label="${k === 'h1' ? 'Last hour' : k === 'm15' ? 'Last 15 minutes' : t}">${t}</button>`).join('')}</span>`}</div>
      <div class="oc-w">${s}<div class="oc-tip" hidden></div></div>
      ${tn.length ? `<div class="otl">${tn.map((t, i) => `<button data-pj="${E(t.B.id)}" style="--c:#${t.s === 'home' ? hc : ac}"><em>${i + 1}</em><span><b>${E(g[t.s].abbr)} ${t.f}–${t.o}</b><small>${U.periodShort(t.B.per)} · +${Math.round(t.v * 100)}%</small></span></button>`).join('')}</div>` : ''}
      ${vis.length ? '' : '<p class="muted small">Price history starts filling in as soon as this game has quotes.</p>'}${nx ? `<p class="oc-n"><span>${nx}</span>${gap != null && Math.abs(gap) >= 4 ? `<span>Market is ${Math.abs(gap)}¢ ${gap > 0 ? 'above' : 'below'} our number, but it can be a minute old</span>` : ''}</p>` : pre && ch != null && Math.abs(ch) >= 0.01 ? `<p class="oc-n">${E(g.home.abbr)} is ${ch > 0 ? 'up' : 'down'} ${Math.round(Math.abs(ch) * 100)}¢ since it was first tracked.</p>` : ''}`;
  }
  function ocMove(e) {
    const w = e.target.closest?.('.oc-w'); if (!w || !OC.data) return; const o = OC.data, r = w.querySelector('svg').getBoundingClientRect(), px = U.clamp((e.clientX - r.left) / r.width * o.W, o.L, o.W - o.R), v = o.x0 + (px - o.L) / (o.W - o.L - o.R) * (o.x1 - o.x0), tip = w.querySelector('.oc-tip'), cx = w.querySelector('.ox');
    const at = (d) => { if (v < d[0][0] - (o.x1 - o.x0) * 0.02 || v > d[d.length - 1][0] + (o.x1 - o.x0) * 0.02) return null; let b = d[0]; for (const p of d) if (Math.abs(p[0] - v) < Math.abs(b[0] - v)) b = p; return b[1]; };
    cx.setAttribute('x1', px); cx.setAttribute('x2', px); touchAt = Date.now(); tip.hidden = false; tip.innerHTML = `<b>${E(o.fmt(v))}${o.at?.(v) ? ` · ${E(o.g.away.abbr)} ${o.at(v).a}–${o.at(v).h} ${E(o.g.home.abbr)}` : ''}</b>` + o.S.map((s) => [s, at(s.d)]).filter((x) => x[1] != null).map(([s, y]) => `<span><i class="${s.k}"></i>${E(o.g[y >= 0.5 ? 'home' : 'away'].abbr)} ${s.k === 'kal' ? C(Math.max(y, 1 - y)) : P(Math.max(y, 1 - y))}</span>`).join('');
    const x = px / o.W * r.width; tip.style.left = U.clamp(x, 48, r.width - 48) + 'px';
  }

  // ---------- comeback radar ----------
  function gaugeHTML(g, o = {}) {
    const c = RADAR.gauge(g); if (!c || (c.lead < 0.04 && !c.hot)) return ''; // a 39-point hole is not a comeback watch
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
    box.classList.toggle('quiet', !F.length && !H.some((x) => RADAR.gauge(x.g)?.hot));
    set($('#radN'), F.length ? `${F.length} fast pick${F.length > 1 ? 's' : ''} open` : '');
    set($('#radarList'), (soon && !NET.isDemo() ? `<h4 class="vh"><i></i>Fast picks</h4>${F.map(fastHTML).join('') || `<p class="muted small">${!st.watched || age == null ? 'Connecting to the price watcher…' : age > 6 ? `Prices are ${age} min old, so fast picks are paused.` : `No line is mispriced right now. Prices checked ${age} min ago.`}</p>`}${F.length ? `<p class="muted small">Tested on ${R.games} games: ${R.all.n} picks like these hit ${R.all.hit}% at a ${R.all.ask}¢ average price, ${U.signed(R.all.profit, 0)}¢ a contract after fees (likely range ${U.signed(R.all.lo, 0)} to ${U.signed(R.all.hi, 0)}). The price is what pays, and so is speed: the ones still open an hour later lost ${Math.abs(R.still.profit)}¢ a contract.</p>` : ''}` : '')
      + (L.length ? `<h4 class="vh"><i></i>Comebacks</h4>${H.map((x) => x.h).join('') || '<p class="muted small">No comeback building. The radar speaks up when a team that trailed by 8 or more starts turning it.</p>'}` : '')
      + `<details class="more"${radOpen ? ' open' : ''} data-radset><summary>Alerts</summary><div class="rad-f"><label class="swt"><input type="checkbox" data-rad="on"${RADAR.on ? ' checked' : ''}><i></i>Alerts in the app</label></div>${phoneHTML()}<p class="muted small">In ${RADAR.RECORD.alerts} past comeback alerts, ${RADAR.RECORD.led}% of the teams took the lead and ${RADAR.RECORD.won}% won, with about ${RADAR.RECORD.warn} minutes of warning. Buying every one of those teams to win made ${U.signed(RADAR.RECORD.buy[0], 0)}¢ a contract over the season, but ${U.signed(RADAR.RECORD.buy[1], 0)}¢ in the first half and ${U.signed(RADAR.RECORD.buy[2], 0)}¢ in the second, so treat a comeback alert as news, not a proven bet. (That test paid Kalshi’s fees; Robinhood’s cost up to 1¢ more.) Live player props get no fast alerts: on 40,030 real in-game prices, no edge survived testing.</p></details>`);
  }
  let alT = 0; const alQ = [], SV = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`, ALI = { flash: SV('<path d="M13 2.500 5 13.500h6l-1 8 8-11h-6z" fill="currentColor"/>'), nmu: SV('<circle cx="9" cy="8" r="3.600"/><path d="M2.500 20c.6-4 3-6 6.500-6 1.500 0 2.800.4 3.800 1.100M18 21v-8M14.500 16l3.500-3.500 3.500 3.500"/>'), come: SV('<path d="M3 17l6-6 4 4 8-9M15 6h6v6"/>') };
  function alert(x) {
    if (x.k !== 'flash' && UI.finderId() === x.g) return; // already watching it
    if (!$('#alert').hidden) { if (alQ.length < 4) alQ.push(x); return; }
    const a = $('#alert'); a.innerHTML = `<i class="${x.k}">${ALI[x.k] || ALI.come}</i><span><b>${E(x.t)}</b><small>${E(x.d)} ${E(x.n)}, ${E(x.clock)}.</small></span><span class="alx" data-alx role="button" aria-label="Dismiss">✕</span>`; if (x.k === 'flash') { delete a.dataset.open; a.dataset.fast = '1'; } else { delete a.dataset.fast; a.dataset.open = x.g; } a.hidden = false; a.classList.remove('in'); void a.offsetWidth; a.classList.add('in'); clearTimeout(alT); alT = setTimeout(alDone, x.k === 'flash' ? 11000 : 7500);
  }

  function alDone() { clearTimeout(alT); $('#alert').hidden = true; const n = alQ.shift(); if (n) setTimeout(() => alert(n), 350); }

  /** panels inside the open game window */
  function finder(g, force) {
    boxPaint(g); LIVE.paint(g); if (!force && touching()) return; set($('#fOdds'), oddsHTML(g)); set($('#fRadar'), gaugeHTML(g));
  }

  // ---------- wallpaper: a lit leather ball over a night court, drawn once ----------
  function wall() {
    const c = $('#wall'); if (!c) return; const w = window.innerWidth, h = Math.max(window.innerHeight, screen.height && w < 900 ? screen.height : 0), d = Math.min(2, window.devicePixelRatio || 1); if (c._w === w) return; c._w = w; c.width = w * d; c.height = h * d; c.style.height = h + 'px';
    const x = c.getContext('2d'), rnd = U.rng(7); x.scale(d, d);
    let gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#36b3ff'); gr.addColorStop(0.2, '#1684ea'); gr.addColorStop(0.52, '#0a55b8'); gr.addColorStop(1, '#052a6c'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    const glow = (cx, cy, r, col) => { const q = x.createRadialGradient(cx, cy, 0, cx, cy, r); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, w, h); };
    glow(w * 0.1, 0, w * 0.9, 'rgba(190,240,255,.55)'); glow(w, h * 0.3, w * 0.8, 'rgba(60,225,255,.4)'); glow(w * 0.2, h, w, 'rgba(40,150,255,.4)');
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
    if (t('[data-alx]')) { alQ.length = 0; return alDone(); }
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
    document.addEventListener('toggle', (e) => { if (e.target.dataset?.radset != null) radOpen = e.target.open; const ko = e.target.dataset?.tko; if (ko && VS.open.has(ko) !== e.target.open) { e.target.open ? VS.open.add(ko) : VS.open.delete(ko); if (e.target.open && e.target.closest('#fList, #fParlays')) UI.updateFinder(true); else if (e.target.open && cur === 'vision') renderVision(true); } }, true); document.addEventListener('input', (e) => { if (e.target.id === 'fQ') search(e.target.value); }); document.addEventListener('change', async (e) => { if (e.target.dataset?.vs) return setF(e.target.dataset.vs, e.target.value); const k = e.target.dataset?.rad; if (k === 'on') RADAR.setOn(e.target.checked); });
    // app feel: no pinch or double-tap zoom
    for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }); document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false }); document.addEventListener('dblclick', (e) => e.preventDefault());
    keyboard();
    const go = (h) => { if (/^#fast/.test(h)) goFast(); else if (/^#game-\d+$/.test(h)) location.hash = h.slice(1); };
    navigator.serviceWorker?.addEventListener?.('message', (e) => { if (e.data?.go) go(String(e.data.go)); }); if (/^#fast/.test(location.hash)) setTimeout(goFast, 1200);
    (window.requestIdleCallback || setTimeout)(() => wall()); window.addEventListener('resize', () => setTimeout(wall, 120)); const t = setInterval(() => { splash(); if (spGone) clearInterval(t); }, 150); document.body.dataset.tab = 'games';
  }
  return { gamePicks, gameTicket, boxPaint, init, show, render, finder, alert, touching, touched: () => touchAt > 0, tab: () => cur, ask, VS };
})();
