/* ============================================================
   mybets.js — My Bets (tracked positions with live hold
   confidence and SELL NOW calls), the green + add flow, the
   bottom parlay pill, and the parlay builder with its
   strength analysis. Positions live in this browser only.
   ============================================================ */

const MYB = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const KEY = () => (NET.isDemo() ? 'bets:demo' : 'bets'), SKEY = () => (NET.isDemo() ? 'slip:demo' : 'slip');
  let mode = null, bets = [], slip = [];
  function load() { const k = KEY(); if (mode === k) return; mode = k; const okL = (L) => L && typeof L === 'object' && L.id && L.m && L.gameId, arr = (x) => (Array.isArray(x) ? x : []);
    bets = arr(U.store.get(k, [])).filter((b) => b && b.id && Array.isArray(b.legs) && b.legs.length && b.legs.every(okL)); slip = arr(U.store.get(SKEY(), [])).filter(okL); }
  const save = () => U.store.set(KEY(), bets);
  const saveSlip = () => U.store.set(SKEY(), slip);
  let view = 'games', pop = null, sheetOpen = false, toastT = 0, touchAt = 0;
  const touching = () => Date.now() - touchAt < 900;
  const pxAdded = new Set();
  const alerted = new Map(); // bet id → sell kind already announced

  // ---------- formatting ----------
  const cc = (x) => (x == null || !isFinite(x) ? '—' : Math.abs(x * 100 - Math.round(x * 100)) < 0.05 ? Math.round(x * 100) + '¢' : (x * 100).toFixed(1) + '¢');
  const pc = (x) => (x == null || !isFinite(x) ? '—' : Math.round(x * 100) + '%');
  const P2 = (x) => (x == null || !isFinite(x) ? '—' : (x * 100).toFixed(2) + '%');
  const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm' : Math.floor(s / 3600) + 'h'; };
  const uid = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // ---------- leg snapshots ----------
  function legFrom(p, g) {
    const m = p.m || {}, pl = p.data?.player;
    const [who, sel] = UI.heading(p, g);
    return {
      id: p.id, ticker: p.ticker, gameId: g.id, dateKey: g.dateKey, kind: p.kind, yes: !!p.yes, side: p.side, fam: p.fam || null,
      m: { kind: m.kind || p.kind, seg: m.seg || null, side: m.side || null, stat: m.stat || null, th: m.th || null, range: m.range || null, espnId: m.espnId || pl?.espnId || null, player: m.player || pl?.name || null },
      pside: pl?.side || null, who, sel, away: g.away.abbr, home: g.home.abbr, mn: p.kind === 'prop' && !p.live && pl?.proj ? PICKS.need(pl, m.stat, g) : undefined, ask0: p.price ?? null, fair0: p.fair ?? null, at: Date.now(),
    };
  }
  // relation-shaped descriptor (same shape as PARLAY.legOf) for a stored leg
  function descOf(L) {
    const m = L.m, d = { gameId: L.gameId, ticker: L.ticker, fam: m.kind === 'prop' ? 'prop' : 'line', kind: m.kind, seg: !!m.seg, segK: m.seg || 'G', p: { side: L.side, fam: L.fam, id: L.id } };
    if (m.kind === 'prop') { d.player = m.espnId || m.player; d.team = L.pside; d.stat = m.stat; d.name = m.player; }
    else if (['ml', 'spread', 'margin'].includes(m.kind)) d.team = L.yes ? m.side : m.side === 'home' ? 'away' : 'home';
    else if (m.kind === 'teamtotal') { d.team = m.side; d.over = L.yes; }
    else if (m.kind === 'total' || m.kind === 'ot') d.over = L.yes;
    return d;
  }

  // ---------- live evaluation ----------
  function evalLeg(L) {
    const g = STATE.games.get(L.gameId), mk = KALSHI.market(L.ticker);
    let ask = mk ? KALSHI.ask(mk, L.yes) : null, bid = mk ? KALSHI.bid(mk, L.yes) : null;
    if (!g) { const l = L.last || {}; return { p: l.p ?? null, status: l.status || 'pending', note: l.note || 'Game not on the current scoreboard', clock: l.clock || '', ask: ask ?? null, bid, g: null }; }
    const h = PICKS.holdProb(L, g);
    if (h.status === 'hit') { ask = ask ?? 1; bid = bid ?? 0.99; } else if (h.status === 'lost') { ask = ask ?? 0; bid = bid ?? 0; }
    const r = { p: h.p, status: h.status, note: h.note, clock: h.clock, ask, bid, g };
    const prev = L.last?.status;
    L.last = { p: r.p, status: r.status, note: r.note, clock: r.clock };
    if (prev !== r.status && (r.status === 'hit' || r.status === 'lost')) { L.last.at = Date.now(); dirty = true; if (r.status === 'hit' && prev && prev !== 'pending') { toast(`HIT ✓ ${L.who} — ${L.sel}`); try { navigator.vibrate?.(60); } catch { } } }
    return r;
  }
  let dirty = false;
  function evalTicket(legs) {
    const ev = legs.map(evalLeg);
    const lost = ev.some((e) => e.status === 'lost'), allHit = ev.length > 0 && ev.every((e) => e.status === 'hit');
    const live = legs.map((L, i) => ({ L, e: ev[i] })).filter((x) => x.e.status !== 'hit');
    let p = null, m = null;
    if (lost) p = 0; else if (allHit) p = 1;
    else if (live.every((x) => x.e.p != null)) { m = PARLAY.metrics(live.map((x) => descOf(x.L)), live.map((x) => x.e.p), live.map((x) => x.e.ask)); p = m.p; }
    const prodOf = (k) => (lost ? 0 : allHit ? 1 : live.every((x) => x.e[k] != null) ? live.reduce((a, x) => a * x.e[k], 1) : null);
    return { ev, p, ask: prodOf('ask'), bid: prodOf('bid'), status: lost ? 'lost' : allHit ? 'hit' : live.some((x) => x.e.status === 'pending') ? 'pending' : 'live', m };
  }

  // SELL NOW: strictly (a) cut a position that is all but dead while a buyer still pays more than it is worth,
  // (b) take a price the market overpays by ≥ 6¢ after the fee (locks a gain, or cuts a collapsing position).
  function sellCall(p, bid, paid, note, est) {
    if (p == null || bid == null || !(bid > 0.005) || p >= 0.995) return null;
    const net = bid - U.fee(bid), tag = est ? ' (estimated from the leg bids)' : '';
    if (p <= 0.06 && net >= Math.max(0.01, p + 0.01)) return { kind: 'cut', why: `${note ? note + '. ' : ''}Only ${pc(p)} to hit — selling at ${cc(bid)}${tag} gets back more than holding is worth (${cc(p)}).` };
    if (net - p >= 0.06 && net > paid + 0.005) return { kind: 'lock', why: `Buyers pay ${cc(bid)}${tag} but the real chance is ${pc(p)} — sell to lock in +${cc(net - paid)} per contract before the price catches up.` };
    if (net - p >= 0.08 && p <= 0.25) return { kind: 'cut', why: `${note ? note + '. ' : ''}The real chance fell to ${pc(p)} but buyers still pay ${cc(bid)}${tag} — sell now and cut the loss to ${cc(paid - net)}.` };
    return null;
  }

  function evalBet(b) {
    if (b.type === 'parlay') {
      const t = evalTicket(b.legs);
      const bad = t.ev.map((e, i) => ({ e, i })).filter((x) => x.e.status === 'live' || x.e.status === 'pending').sort((a, c) => (a.e.p ?? 1) - (c.e.p ?? 1))[0];
      const note = bad ? `Leg ${bad.i + 1} (${b.legs[bad.i].who} — ${b.legs[bad.i].sel}): ${bad.e.note}` : '';
      return { ...t, sell: t.status === 'live' ? sellCall(t.p, t.bid, b.paid, note, true) : null };
    }
    const e = evalLeg(b.legs[0]);
    return { ev: [e], p: e.p, ask: e.ask, bid: e.bid, status: e.status, sell: e.status === 'live' ? sellCall(e.p, e.bid, b.paid, e.note, false) : null, note: e.note, clock: e.clock };
  }

  // ---------- add flow (green +) ----------
  function parsePrice(v) {
    let s = String(v ?? '').trim().replace(/[¢c$\s]/gi, '');
    if (!s) return null;
    let x = parseFloat(s);
    if (!isFinite(x)) return null;
    if (x > 0 && x < 1 && s.includes('.')) x *= 100; // "0.42" = 42¢
    if (!(x > 0) || x >= 100) return null;
    return Math.round(x * 10) / 1000;
  }
  function openAdd(o) {
    load();
    pop = o;
    const el = $('#betPop');
    const def = o.quote != null ? String(Math.round(o.quote * 1000) / 10) : o.ask != null ? (Math.abs(o.ask * 100 - Math.round(o.ask * 100)) < 0.05 ? String(Math.round(o.ask * 100)) : (o.ask * 100).toFixed(1)) : '';
    el.innerHTML = `<div class="pop window" role="dialog" aria-label="Add to My Bets">
      <div class="titlebar"><span class="tb-t">${o.mode === 'complete' ? 'Complete parlay' : 'Add to My Bets'}</span><button class="wb cl" data-x aria-label="Close">✕</button></div>
      <div class="pbody">
        <div class="pop-pick"><b>${U.esc(o.title)}</b><small>${U.esc(o.sub || '')}</small></div>
        <div class="p2"><div><label for="popPrice">What price did you enter at?</label>
        <div class="pin"><input id="popPrice" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${def}" aria-describedby="popHint"><span>¢</span></div></div>
        <div><label for="popN">How many contracts?</label><div class="pin"><input id="popN" class="qin" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done"></div></div></div>
        <small class="muted" id="popHint">${o.ask != null ? `Ask now ${cc(o.ask)} a contract` : 'No live quote. Type what you paid'}${o.mode === 'complete' ? ' (combined leg asks)' : ''}</small>
        ${COACH.leakHTML(o.legs)}
        <div id="popCoach"></div>
        <button class="gbtn green" data-act="add">${o.mode === 'complete' ? 'Add parlay to my bets' : 'Add to my bets'}</button>
        ${o.mode === 'complete' ? '' : parlayBtn(o)}
      </div></div>`;
    calc();
    el.hidden = false;
    const inp = $('#popPrice');
    setTimeout(() => { try { inp.focus({ preventScroll: true }); inp.select(); } catch { } }, 60);
  }
  /** stake and combo verdict for the price typed so far */
  function calc() {
    const o = pop, el = $('#popCoach'); if (!o || !el) return; const q = parsePrice($('#popPrice').value), tix = o.legs.length > 1, t = tix ? evalTicket(o.legs) : null, l = tix ? null : COACH.legOf(o.legs[0]), p = tix ? t.p : l ? l.fair : evalLeg(o.legs[0]).p ?? o.legs[0].fair0, gids = [...new Set(o.legs.map((L) => L.gameId))];
    const live = gids.some((id) => STATE.games.get(id)?.state === 'in'), s = q == null || live ? null : COACH.stake({ p, price: q, gids, dateKey: o.legs[0].dateKey, tix }), h = q == null || p == null ? '' : live ? '<p class="stk no"><b>No stake advice in play</b><span>In testing, live prices were fair, so there was no edge to size.</span></p>' : `${s && !s.n && $('#betPop .leak') ? '' : COACH.stakeHTML({ p, price: q, min: tix ? undefined : o.legs[0].mn, gids, dateKey: o.legs[0].dateKey, tix })}`;
    if (el._h !== h) { el.innerHTML = h; el._h = h; } const hn = $('#popHint'); if (hn && tix && o.ask && q) { const v = Math.round((q / o.ask - 1) * 100); hn.textContent = v ? `${Math.abs(v)}% ${v > 0 ? 'above' : 'below'} the legs multiplied (${cc(o.ask)})` : `Same as the legs multiplied (${cc(o.ask)})`; } const n = $('#popN'); if (n && !o.nTyped) n.placeholder = s?.n ? String(s.n) : '';
  }
  const popN = () => { const v = $('#popN'); const n = parseInt(String(v?.value || '').replace(/[^0-9]/g, ''), 10); return n > 0 && n < 1e6 ? n : null; };
  function parlayBtn(o) {
    const inSlip = o.legs.every((L) => slip.some((x) => x.id === L.id));
    if (inSlip) return '<button class="gbtn blue" disabled>Already in your parlay ✓</button>';
    const n = slip.length;
    const t = n ? `Add to parlay · ${n} leg${n > 1 ? 's' : ''} so far` : o.legs.length > 1 ? 'Start a parlay with these legs' : 'Start a parlay';
    return `<button class="gbtn blue" data-act="parlay">${t}</button><small class="muted">${n ? 'No price needed — you enter the whole ticket’s price when you complete it.' : 'Adds this leg to a new parlay; keep tapping + to add more.'}</small>`;
  }
  function closePop(added) {
    const el = $('#betPop'); el.hidden = true; el.innerHTML = '';
    if (pop?.btn && !added && !isAdded(pop)) pop.btn.classList.remove('on');
    pop = null;
  }
  function isAdded(o) { return o.pxId ? pxAdded.has(o.pxId) || bets.some((b) => b.pxId === o.pxId) : o.legs.every((L) => has(L.id)); }
  function has(id) { load(); return slip.some((L) => L.id === id) || bets.some((b) => !b.done && b.legs.some((L) => L.id === id)); }
  function hasPx(px) { load(); return pxAdded.has(px) || bets.some((b) => b.pxId === px); }
  function act(kind) {
    const o = pop; if (!o) return;
    const wrap = $('#betPop .pin'), price = parsePrice($('#popPrice').value);
    if (kind === 'add') {
      if (price == null) { wrap.classList.remove('err'); void wrap.offsetWidth; wrap.classList.add('err'); $('#popHint').textContent = 'Type the price per contract in cents, e.g. 42 or 14.2'; return; }
      if (o.mode === 'complete') {
        bets.unshift({ id: uid(), type: 'parlay', at: Date.now(), paid: price, n: popN(), p0: slipNow(true)?.p ?? null, legs: slip.map((L) => ({ ...L, last: null })) });
        slip = []; saveSlip(); closeSheet();
        toast('Parlay added to My Bets');
      } else if (o.legs.length > 1) {
        bets.unshift({ id: uid(), type: 'parlay', at: Date.now(), paid: price, n: popN(), pxId: o.pxId || null, p0: evalTicket(o.legs).p ?? null, legs: o.legs.map((L) => ({ ...L, paid: L.ask0 })) });
        toast('Parlay added to My Bets');
      } else {
        bets.unshift({ id: uid(), type: 'single', at: Date.now(), paid: price, n: popN(), p0: evalLeg(o.legs[0]).p ?? o.legs[0].fair0 ?? null, legs: [{ ...o.legs[0], paid: price }] });
        toast('Added to My Bets');
      }
      save();
      closePop(true);
    } else {
      let n = 0;
      for (const L of o.legs) {
        if (slip.some((x) => x.id === L.id)) continue;
        slip.push({ ...L, paid: o.legs.length === 1 && price != null ? price : L.ask0 }); n++;
      }
      if (o.pxId) pxAdded.add(o.pxId);
      saveSlip();
      closePop(true);
      toast(n ? `Added to parlay · ${slip.length} leg${slip.length > 1 ? 's' : ''}` : 'Already in your parlay');
      bumpFab();
    }
    renderFab(); renderDatesBadge();
  }

  function toast(t) {
    const el = $('#toast');
    el.innerHTML = `<i></i><span>${U.esc(t)}</span>`; el.hidden = false;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 2000);
  }
  function bumpFab() { const f = $('#slipFab'); f.classList.remove('bump'); void f.offsetWidth; f.classList.add('bump'); }

  // ---------- bottom pill ----------
  let slipEval = null, slipEvalAt = 0;
  function slipNow(force) {
    if (!force && slipEval && Date.now() - slipEvalAt < 900) return slipEval;
    slipEvalAt = Date.now();
    return (slipEval = slip.length ? evalTicket(slip) : null);
  }
  function renderFab() {
    load();
    const f = $('#slipFab');
    if (!slip.length) { f.hidden = true; document.body.classList.remove('has-fab'); return; }
    const t = slipNow();
    const h = `<b>${slip.length}</b><span>pick${slip.length > 1 ? 's' : ''}</span><i></i><span>${t?.p != null ? P2(t.p) : '—'} real probability</span>`;
    if (f._h !== h) { f.innerHTML = h; f._h = h; }
    f.hidden = sheetOpen;
    document.body.classList.toggle('has-fab', !!slip.length);
  }

  // ---------- parlay builder ----------
  function openSheet() { sheetOpen = true; $('#slipWrap').hidden = false; renderFab(); renderSheet(true); }
  function closeSheet() { sheetOpen = false; $('#slipWrap').hidden = true; renderFab(); }

  // candidate legs for "best adds": survivors on every loaded game that is not final
  function candidates() {
    const out = [];
    for (const g of STATE.list) {
      if (!g.eval || g.state === 'post') continue;
      for (const p of g.eval.survivors || []) if (p.price != null && !p.book && !p.modelOnly && p.fair >= 0.45 && p.fair < 0.97 && !slip.some((L) => L.id === p.id)) out.push({ p, g });
    }
    return out.sort((a, b) => (b.p.netEdge + 0.3 * (b.p.fair - 0.5)) - (a.p.netEdge + 0.3 * (a.p.fair - 0.5))).slice(0, 30);
  }
  let anCache = null, anAt = 0, anSig = '', saMore = false;
  // the leg's line as shown to the bettor (spreads from the backed team's side), or null if it has none
  function legLine(L) {
    const th = L.m?.th; if (!th || !PICKS.ADJ.has(L.m.kind) || th.op === '<' || L.m.stat === 'dd' || L.m.stat === 'td') return null;
    const line = L.m.kind === 'prop' ? th.k - 0.5 : th.line;
    if (L.m.kind !== 'spread') return String(line);
    return (L.yes ? '−' : '+') + line;
  }
  function stepLeg(id, dir) {
    load();
    const i = slip.findIndex((L) => L.id === id); if (i < 0) return;
    const L = slip[i], g = STATE.games.get(L.gameId);
    if (!g) return toast('That game isn’t loaded right now');
    const kind = L.m.kind, line = kind === 'prop' ? L.m.th.k - 0.5 : L.m.th.line;
    const nl = line + (kind === 'spread' && L.yes ? -dir : dir);
    if (nl < 0.5) return;
    const v = PICKS.priceSide({ m: { ...L.m, th: PICKS.thAt(kind, nl) }, yes: L.yes, pside: L.pside }, g);
    const nL = { ...legFrom(v, g), paid: v.price ?? null };
    if (slip.some((x, j) => j !== i && x.id === nL.id)) return toast('That line is already in your parlay');
    slip[i] = nL; saveSlip(); anCache = null; slipEval = null;
    renderSheet(true); renderFab();
  }

  // ---------- build your own pick: any game, market, period, side and line ----------
  const CPS = {};
  const half = (v) => Math.floor(v) + 0.5;
  const other = (s) => (s === 'home' ? 'away' : 'home');
  function cpGames() { return STATE.list.filter((g) => g.state !== 'post' && (g.dateKey === STATE.todayKey || g.dateKey === STATE.dateKey)); }
  function cpState(scope, gid) {
    const s = CPS[scope] || (CPS[scope] = { open: false });
    if (gid && s.gid !== gid) Object.assign(s, { gid, kind: 'spread', seg: '', team: 'home', over: true, pid: '', stat: 'pts', line: null });
    return s;
  }
  function cpDefaultLine(s, g) {
    const ctx = { ls: g.ls || MODEL.liveState(g), sEff: g.sEff ?? g.pre?.spread ?? 2, tEff: g.tEff ?? g.pre?.total ?? 229 }, seg = s.seg || null;
    let mu = null, m = null;
    if (s.kind === 'spread') { mu = MODEL.lineProb({ kind: 'spread', seg, side: s.team, th: { op: '>', line: 0.5, k: 1 } }, g, ctx)?.mu; return mu == null ? -1.5 : -(Math.round(mu - 0.5) + 0.5) || 0.5; }
    if (s.kind === 'total') { mu = MODEL.lineProb({ kind: 'total', seg, th: { op: '>', line: 0.5, k: 1 } }, g, ctx)?.mu; m = { kind: 'total', seg }; }
    if (s.kind === 'teamtotal') { mu = MODEL.lineProb({ kind: 'teamtotal', seg, side: s.team, th: { op: '>', line: 0.5, k: 1 } }, g, ctx)?.mu; m = { kind: 'teamtotal', seg, side: s.team }; }
    if (s.kind === 'prop') { const pl = INTEL.get(g.id)?.players.get(s.pid); mu = pl?.proj?.proj[s.stat]?.mu; m = { kind: 'prop', stat: s.stat, espnId: s.pid, player: pl?.name }; }
    if (mu == null) return s.kind === 'prop' ? 9.5 : 100.5;
    const lad = m ? PICKS.ladder(m, g) : [];
    if (lad.length) return lad.sort((a, b) => Math.abs(a - mu) - Math.abs(b - mu))[0];
    return Math.max(0.5, half(mu));
  }
  function cpDesc(s, g) {
    const seg = s.seg || null, L = s.line;
    switch (s.kind) {
      case 'spread': return L < 0 ? { m: { kind: 'spread', seg, side: s.team, th: PICKS.thAt('spread', -L) }, yes: true } : { m: { kind: 'spread', seg, side: other(s.team), th: PICKS.thAt('spread', L) }, yes: false };
      case 'total': return { m: { kind: 'total', seg, th: PICKS.thAt('total', L) }, yes: s.over };
      case 'teamtotal': return { m: { kind: 'teamtotal', seg, side: s.team, th: PICKS.thAt('teamtotal', L) }, yes: s.over };
      case 'ml': return { m: { kind: 'ml', seg, side: s.team }, yes: true };
      case 'prop': { const pl = INTEL.get(g.id)?.players.get(s.pid); return pl ? { m: { kind: 'prop', stat: s.stat, espnId: s.pid, player: pl.name, th: PICKS.thAt('prop', L) }, yes: true, pside: pl.side } : null; }
    }
    return null;
  }
  const lineTxt = (s) => (s.kind === 'spread' ? (s.line > 0 ? '+' : '−') + Math.abs(s.line) : String(s.line));
  function cpPick(s, g) { const d = cpDesc(s, g); return d ? PICKS.priceSide(d, g) : null; }
  function cpPreview(s, g) {
    const p = g && (s.line != null || s.kind === 'ml') ? cpPick(s, g) : null;
    if (!p) return `<p class="muted small">${s.kind === 'prop' ? 'Pick a player.' : 'Loading this game’s model…'}</p>`;
    const [who, sel] = UI.heading(p, g);
    const vals = UI.statRow([[UI.askName(p), p.price != null ? cc(p.price) : 'no market'], ['True Probability', P2(p.fair)], ['Edge', p.netEdge == null ? '—' : U.signed(p.netEdge * 100, 2) + '%', p.netEdge == null ? '' : p.netEdge >= 0 ? 'pos' : 'neg']]).replace('pk-row', 'pk-row r3');
    return `<div class="cp-sel"><b>${U.esc(who)}</b> — ${U.esc(sel)} · ${UI.sideTxt(p, g)}</div>${vals}<small class="muted">${p.custom ? 'Not listed at this line — model probability only; type your price when you add it.' : p.playable ? 'Kalshi lists this line and the price beats its real chance after the fee.' : 'Kalshi lists this line.'}${p.note ? ' ' + U.esc(p.note) + '.' : ''}</small>`;
  }
  function customHTML(scope, s, g) {
    const games = cpGames();
    const chip = (attr, v, label, on) => `<button class="chip${on ? ' on' : ''}" ${attr}="${v}">${label}</button>`;
    const rec = g && INTEL.get(g.id);
    const players = rec ? [...rec.players.values()].filter((x) => x.proj).sort((a, b) => b.proj.minProj - a.proj.minProj) : [];
    if (s.kind === 'prop' && !s.pid && players[0]) s.pid = players[0].espnId;
    if (s.line == null && g && s.kind !== 'ml') s.line = cpDefaultLine(s, g);
    const lad = g && s.kind !== 'ml' && s.kind !== 'spread' ? PICKS.ladder(cpDesc(s, g)?.m || {}, g) : [];
    return `${scope === 'slip' ? `<label class="cp-l">Game <select data-cpf="gid">${games.map((x) => `<option value="${x.id}"${x.id === s.gid ? ' selected' : ''}>${U.esc(x.away.abbr)} @ ${U.esc(x.home.abbr)}${x.state === 'in' ? ' · LIVE' : ''}</option>`).join('')}</select></label>` : ''}
      <div class="cp-chips">${[['spread', 'Spread'], ['total', 'Total'], ['teamtotal', 'Team total'], ['ml', 'Moneyline'], ['prop', 'Player prop']].map(([k, l]) => chip('data-cpk', k, l, s.kind === k)).join('')}</div>
      ${s.kind !== 'prop' ? `<div class="cp-chips sm">${[['', 'Game'], ['1H', '1H'], ['2H', '2H'], ['Q1', 'Q1'], ['Q2', 'Q2'], ['Q3', 'Q3'], ['Q4', 'Q4']].map(([k, l]) => chip('data-cps', k, l, (s.seg || '') === k)).join('')}</div>` : ''}
      ${g && ['spread', 'teamtotal', 'ml'].includes(s.kind) ? `<div class="cp-chips">${chip('data-cpt', 'away', U.esc(g.away.abbr), s.team === 'away')}${chip('data-cpt', 'home', U.esc(g.home.abbr), s.team === 'home')}</div>` : ''}
      ${['total', 'teamtotal'].includes(s.kind) ? `<div class="cp-chips">${chip('data-cpo', '1', 'Over', s.over)}${chip('data-cpo', '0', 'Under', !s.over)}</div>` : ''}
      ${s.kind === 'prop' ? `<label class="cp-l">Player <select data-cpf="pid">${players.map((x) => `<option value="${x.espnId}"${x.espnId === s.pid ? ' selected' : ''}>${U.esc(x.name)} (${U.esc(g[x.side].abbr)})</option>`).join('') || '<option>Loading players…</option>'}</select></label><div class="cp-chips">${[['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST'], ['fg3m', '3PM'], ['pra', 'PRA']].map(([k, l]) => chip('data-cpst', k, l, s.stat === k)).join('')}</div>` : ''}
      ${s.kind !== 'ml' ? `<div class="cp-line"><button class="lsb" data-cpl="-1" aria-label="Lower the line">−</button><input data-cpf="line" type="text" inputmode="decimal" value="${s.line != null ? lineTxt(s) : ''}" aria-label="Line"><button class="lsb" data-cpl="1" aria-label="Raise the line">+</button>${s.kind === 'prop' ? '<em>over</em>' : ''}</div>${lad.length ? `<div class="cp-chips sm"><span class="muted small">Kalshi lines</span>${lad.slice(0, 8).map((L) => chip('data-cpset', L, String(L), Math.abs(L - s.line) < 1e-6)).join('')}</div>` : ''}` : ''}
      <div class="cp-prev">${cpPreview(s, g)}</div>
      <div class="cp-act"><button class="gbtn green" data-cpa="parlay">Add to parlay</button><button class="gbtn blue" data-cpa="bet">Add to my bets</button></div>`;
  }
  function renderCustom(box, scope, gid, force) {
    if (!box || box.closest('[hidden]')) return;
    const s = cpState(scope, gid || CPS[scope]?.gid || cpGames()[0]?.id);
    if (scope === 'slip' && !s.open) { const h = '<button class="bx cp-open" data-cpopen>＋ Add your own pick (any game, market or line)</button>'; if (box._h !== h) { box.innerHTML = h; box._h = h; } return; }
    const g = STATE.games.get(s.gid);
    const focused = box.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON';
    if (!force && (focused || touching())) { const pv = box.querySelector('.cp-prev'); if (pv) { const h = cpPreview(s, g); if (pv._h !== h) { pv.innerHTML = h; pv._h = h; } } return; }
    const h = `<div class="cpk" data-scope="${scope}">${scope === 'slip' ? '<div class="cp-head"><b>Your own pick</b><button class="bx" data-cpclose>Hide</button></div>' : ''}${customHTML(scope, s, g)}</div>`;
    if (box._h !== h) { box.innerHTML = h; box._h = h; }
  }
  function onCustom(e) {
    const root = e.target.closest('.cpk, [data-cpopen]'); if (!root) return;
    const wrap = root.closest('#slipCustom, #fCustom'), scope = wrap?.id === 'slipCustom' ? 'slip' : 'finder';
    if (e.target.closest('[data-cpopen]')) { cpState('slip').open = true; renderCustom(wrap, 'slip', null, true); return; }
    if (e.target.closest('[data-cpclose]')) { cpState('slip').open = false; wrap._h = null; renderCustom(wrap, 'slip', null, true); return; }
    const s = CPS[scope]; if (!s) return;
    const g = STATE.games.get(s.gid);
    const t = e.target.closest('[data-cpk],[data-cps],[data-cpt],[data-cpo],[data-cpst],[data-cpl],[data-cpset],[data-cpa]');
    if (e.type === 'change') {
      const f = e.target.dataset.cpf; if (!f) return;
      if (f === 'gid') { cpState(scope, e.target.value); }
      else if (f === 'pid') { s.pid = e.target.value; s.line = null; }
      else if (f === 'line') { let v = parseFloat(String(e.target.value).replace('−', '-')); if (isFinite(v)) { if (s.kind === 'prop') v = Math.max(0.5, Math.ceil(v) - 0.5); else if (s.kind !== 'spread') v = Math.max(0.5, v); s.line = v || 0.5; } }
      e.target.blur(); wrap._h = null; renderCustom(wrap, scope, null, true); return;
    }
    if (!t) return;
    touchAt = 0;
    if (t.dataset.cpk) { s.kind = t.dataset.cpk; s.line = null; }
    else if (t.dataset.cps != null) { s.seg = t.dataset.cps; s.line = null; }
    else if (t.dataset.cpt) { s.team = t.dataset.cpt; if (s.kind !== 'spread') s.line = null; else s.line = -s.line; }
    else if (t.dataset.cpo) s.over = t.dataset.cpo === '1';
    else if (t.dataset.cpst) { s.stat = t.dataset.cpst; s.line = null; }
    else if (t.dataset.cpset) s.line = +t.dataset.cpset;
    else if (t.dataset.cpl) { let v = (s.line ?? 0) + +t.dataset.cpl; if (s.kind === 'spread') { if (Math.abs(v) < 0.5) v = s.line > 0 ? -0.5 : 0.5; } else v = Math.max(0.5, v); s.line = v; }
    else if (t.dataset.cpa) {
      const p = g && cpPick(s, g); if (!p || p.fair == null) return toast('This pick can’t be priced yet');
      const L = legFrom(p, g);
      if (t.dataset.cpa === 'parlay') {
        load();
        if (slip.some((x) => x.id === L.id)) return toast('Already in your parlay');
        slip.push({ ...L, paid: p.price ?? null }); saveSlip(); anCache = null; slipEval = null;
        toast(`Added to parlay · ${slip.length} leg${slip.length > 1 ? 's' : ''}`); bumpFab(); renderFab(); if (sheetOpen) renderSheet(true);
      } else { const [who, sel] = UI.heading(p, g); openAdd({ mode: 'pick', legs: [L], ask: p.price ?? null, title: who, sub: `${sel} · ${UI.sideTxt(p, g)} · ${g.away.abbr}@${g.home.abbr}` }); }
      return;
    }
    wrap._h = null; renderCustom(wrap, scope, null, true);
  }
  function analyze(force) {
    if (!slip.length) return (anCache = { t: null, B: [], adds: [] });
    const t = slipNow(true);
    const sig = slip.map((L) => L.id).join('|') + '#' + t.ev.map((e) => `${e.status}:${e.p == null ? '-' : Math.round(e.p * 100)}:${e.ask == null ? '-' : Math.round(e.ask * 100)}`).join(',');
    if (!force && anCache && ((sig === anSig && Date.now() - anAt < 6000) || Date.now() - anAt < 1500)) return anCache;
    anSig = sig; anAt = Date.now();
    const n = slip.length, B = [];
    const nm = (i) => `Leg ${i + 1} (${slip[i].who})`;
    if (!n) return (anCache = { t, B, adds: [] });
    const ev = t.ev;
    const liveIdx = ev.map((e, i) => i).filter((i) => ev[i].status !== 'hit');
    const D = slip.map(descOf);
    const M = (idx, extra) => {
      const ds = idx.map((i) => D[i]), ps = idx.map((i) => ev[i].p), qs = idx.map((i) => ev[i].ask);
      if (extra) { ds.push(extra.d); ps.push(extra.p); qs.push(extra.q); }
      if (ps.some((p) => p == null)) return null;
      return PARLAY.metrics(ds, ps, qs);
    };
    const cur = t.m || (liveIdx.length ? M(liveIdx) : null);
    // ---- verdict ----
    const lostI = ev.findIndex((e) => e.status === 'lost');
    if (lostI >= 0) B.push({ c: 'bad', t: `${nm(lostI)} already lost — this parlay can't win. Remove it.` });
    else if (n === 1) B.push({ c: 'tip', t: 'One leg isn’t a parlay yet. Add a second leg that pairs well with it — see Best adds below.' });
    else if (cur && cur.ask == null) B.push({ c: 'warn', t: `Can't grade the price — a leg has no live quote. Real chance is ${P2(cur.p)}, so pay no more than ${cc(cur.be)}.` });
    else if (cur && cur.edge >= 0.04 && cur.ratio >= 1.15) B.push({ c: 'good', t: `Strong ticket: it hits about ${P2(cur.p)} of the time but costs only ${cc(cur.ask)} — about ${cc(cur.p - cur.cost)} of value per contract after the fee.` });
    else if (cur && cur.edge > 0) B.push({ c: 'warn', t: `Thin edge: ${P2(cur.p)} real chance vs a ${cc(cur.ask)} price — only ${cc(Math.max(0, cur.p - cur.cost))} of value after the fee. One better leg would help.` });
    else if (cur) B.push({ c: 'bad', t: `Bad price: it costs ${cc(cur.ask)} but this is only worth ${cc(cur.p)}. Don't buy above ${cc(cur.be)}.` });
    for (const [i, e] of ev.entries()) {
      if (e.status === 'hit') B.push({ c: 'good', t: `${nm(i)} already hit — it's locked in.` });
      else if (e.status === 'pending') B.push({ c: 'warn', t: `${nm(i)}: no live estimate yet (${e.note || 'waiting for data'}).` });
    }
    // ---- pair problems ----
    const R = cur?.rel || [];
    const rel = R.map((x) => ({ ...x, i: liveIdx[x.i], j: liveIdx[x.j] }));
    const pairTxt = { impossible: (x) => ({ c: 'bad', t: `Legs ${x.i + 1} & ${x.j + 1} can't both win: ${x.why}.` }), conflict: (x) => ({ c: 'bad', t: `Legs ${x.i + 1} & ${x.j + 1} work against each other — ${x.why}. When one wins, the other usually loses.` }), nested: (x) => ({ c: 'warn', t: `Legs ${x.i + 1} & ${x.j + 1} overlap: ${x.why}. You're paying twice for one outcome — keep the better-priced one.` }), dup: (x) => ({ c: 'warn', t: `Legs ${x.i + 1} & ${x.j + 1} are ${x.why}. Remove one.` }), 'same-player': (x) => ({ c: 'warn', t: `Legs ${x.i + 1} & ${x.j + 1} ${x.why}. Kalshi may also price that link into the combo.` }), redundant: (x) => ({ c: 'warn', t: `Legs ${x.i + 1} & ${x.j + 1} are really one bet: ${x.why}.` }) };
    for (const x of rel.filter((x) => pairTxt[x.flag]).slice(0, 4)) B.push(pairTxt[x.flag](x));
    // ---- biggest fix: drop / swap ----
    const adds = [];
    if (cur && liveIdx.length >= 2) {
      let best = null;
      for (const i of liveIdx) { const m = M(liveIdx.filter((k) => k !== i)); if (m && m.ask != null && cur.ask != null && m.growth > cur.growth + 1e-4 && (!best || m.growth > best.m.growth)) best = { i, m }; }
      if (best) B.push({ c: 'tip', t: `Biggest fix: drop ${nm(best.i)}. Real chance goes ${P2(cur.p)} → ${P2(best.m.p)} and edge ${U.signed(cur.edge * 100, 1)}% → ${U.signed(best.m.edge * 100, 1)}%.` });
    }
    const C = candidates();
    if (liveIdx.length && cur && cur.ask != null) {
      // weakest leg by its own edge; try swapping it for each candidate
      const w = liveIdx.slice().sort((a, b) => (ev[a].p - (ev[a].ask ?? ev[a].p)) - (ev[b].p - (ev[b].ask ?? ev[b].p)))[0];
      let sw = null;
      for (const { p, g } of C) {
        const d = PARLAY.legOf(p, g); if (D.some((x) => PARLAY.relation(x, d).flag !== 'ok')) continue;
        const m = M(liveIdx.filter((k) => k !== w), { d, p: p.fair, q: p.price });
        if (m && m.ask != null && m.growth > cur.growth + 2e-4 && m.p >= cur.p * 0.9 && (!sw || m.growth > sw.m.growth)) sw = { p, g, m };
      }
      if (sw && liveIdx.length >= 2) { const [who, sel] = UI.heading(sw.p, sw.g); B.push({ c: 'tip', t: `Better swap: replace ${nm(w)} with ${who} — ${sel} (${sw.g.away.abbr}@${sw.g.home.abbr}, ${cc(sw.p.price)}). Real chance ${P2(cur.p)} → ${P2(sw.m.p)}, edge ${U.signed(cur.edge * 100, 1)}% → ${U.signed(sw.m.edge * 100, 1)}%.` }); }
      // best adds: only legs that raise the ticket's long-run growth
      for (const { p, g } of C) {
        const d = PARLAY.legOf(p, g); if (D.some((x) => PARLAY.relation(x, d).flag !== 'ok')) continue;
        const m = M(liveIdx, { d, p: p.fair, q: p.price });
        if (m && m.ask != null && m.growth > cur.growth + 1e-4) adds.push({ p, g, m, link: Math.max(0, ...D.map((x) => PARLAY.relation(x, d).r)) });
      }
      adds.sort((a, b) => b.m.growth - a.m.growth);
    } else if (!liveIdx.length || n === 1) {
      for (const { p, g } of C.slice(0, 12)) { const d = PARLAY.legOf(p, g); if (D.some((x) => PARLAY.relation(x, d).flag !== 'ok')) continue; const m = M(liveIdx, { d, p: p.fair, q: p.price }); if (m && m.ask != null && m.edge > 0) adds.push({ p, g, m, link: 0 }); }
      adds.sort((a, b) => b.m.growth - a.m.growth);
    }
    // ---- leg-level warnings ----
    for (const i of liveIdx) { const e = ev[i]; if (e.p != null && e.ask != null && e.p < e.ask - 0.01) B.push({ c: 'warn', t: `${nm(i)} is overpriced: it costs ${cc(e.ask)} but wins only about ${pc(e.p)} — it drags the whole ticket down.` }); }
    if (liveIdx.length >= 2) { const w = liveIdx.slice().sort((a, b) => (ev[a].p ?? 1) - (ev[b].p ?? 1))[0]; if (ev[w].p != null && ev[w].p < 0.45) B.push({ c: 'warn', t: `Weakest link: ${nm(w)} at ${pc(ev[w].p)} — it's the most likely reason this loses.` }); }
    for (const x of rel.filter((x) => x.flag === 'ok' && x.r >= 0.1).slice(0, 2)) B.push({ c: 'good', t: `Legs ${x.i + 1} & ${x.j + 1} help each other: ${x.why}.` });
    if (cur && cur.p < 0.1 && n >= 2) B.push({ c: 'warn', t: `Long shot: it cashes about 1 in ${Math.max(2, Math.round(1 / Math.max(cur.p, 0.001)))} tries. Even with an edge, expect long losing streaks — keep the stake small.` });
    if (n >= 5) B.push({ c: 'warn', t: `${n} legs: every extra leg multiplies the risk — one bad bounce sinks the whole ticket.` });
    if (cur && cur.kelly > 0) B.push({ c: 'tip', t: 'Robinhood sets the combo price itself. Type it below and the check tells you to buy or skip, and how many contracts.' });
    for (const i of liveIdx) { const l = COACH.legOf(slip[i]), k = l ? COACH.legLeaks(l) : []; if (k.length) { const b = COACH.better(slip[i]); B.unshift({ c: 'warn', t: `${nm(i)} is a leak: ${COACH.LT[k[0]].toLowerCase()} lost ${Math.abs(COACH.per(k[0]))}¢ of every dollar this season.${b ? ` ${b.ev >= 0.01 ? 'Better' : 'Closer to fair'}: ${VISION.nameOf(b)} at ${cc(b.price)}.` : ''}` }); } }
    if (cur && n >= 2 && Math.pow(1 - cur.p, 5) >= 0.05) B.push({ c: 'tip', t: `Expect cold runs: at ${P2(cur.p)} this ticket loses 5 in a row about ${Math.round(Math.pow(1 - cur.p, 5) * 100)}% of the time even when the edge is real — keep each stake small enough that a streak doesn't hurt.` });
    if (cur && cur.ask != null && !adds.length && liveIdx.length >= 2 && cur.edge > 0) B.push({ c: 'good', t: 'No single add makes this stronger — it’s at its best size.' });
    return (anCache = { t, cur, B, adds: adds.slice(0, 3) });
  }

  function renderSheet(force) {
    if (!sheetOpen || (!force && touching())) return;
    load();
    const box = $('#slipBody');
    if (!slip.length) { closeSheet(); return; }
    const A = analyze(force), t = slipNow(force), ev = t.ev;
    const legs = slip.map((L, i) => {
      const e = ev[i] || {};
      const ln = legLine(L);
      const step = ln != null && e.status !== 'hit' && e.status !== 'lost' ? `<span class="sl-line"><button class="lsb s" data-sls="-1" data-id="${U.esc(L.id)}" aria-label="Lower the line">−</button><b>${ln}</b><button class="lsb s" data-sls="1" data-id="${U.esc(L.id)}" aria-label="Raise the line">+</button>${L.ticker.startsWith('CUSTOM') ? '<em>no Kalshi market</em>' : ''}</span>` : '';
      return `<li class="sl ${e.status || ''}"><b class="sl-n">${e.status === 'hit' ? '✓' : i + 1}</b><span class="sl-t"><b>${U.esc(L.who)}</b><small>${U.esc(L.sel)} · ${U.esc(L.away)}@${U.esc(L.home)}${e.clock ? ' · ' + U.esc(e.clock) : ''}</small>${step}</span><span class="sl-v"><em>${cc(e.ask)}</em><small>${e.status === 'hit' ? 'HIT' : e.status === 'lost' ? 'LOST' : pc(e.p)}</small></span><button class="sl-x" data-rmleg="${U.esc(L.id)}" aria-label="Remove ${U.esc(L.who)}">✕</button></li>`;
    }).join('');
    const ask = t.ask, p = t.p, edge = ask != null && p != null ? p - ask : null;
    const vals = UI.statRow([['Legs multiplied', cc(ask)], ['Real probability', P2(p)], ['Mathematical edge', edge == null ? '—' : U.signed(edge * 100, 2) + '%', edge == null ? '' : edge >= 0 ? 'pos' : 'neg']]).replace('pk-row', 'pk-row r3');
    const be = p != null ? U.breakEven(p) : null;
    const shown = saMore ? A.B : A.B.slice(0, 4);
    const sa = shown.map((x) => `<li class="sa-${x.c}"><i></i><span>${U.esc(x.t)}</span></li>`).join('') + (A.B.length > 4 ? `<li class="sa-toggle"><button class="bx" data-samore>${saMore ? 'Show less' : `Show all ${A.B.length} notes`}</button></li>` : '');
    const adds = A.adds.map(({ p: q, g, m }) => { const [who, sel] = UI.heading(q, g); return `<li><span><b>${U.esc(who)}</b><small>${U.esc(sel)} · ${U.esc(g.away.abbr)}@${U.esc(g.home.abbr)} · ${cc(q.price)} · true ${pc(q.fair)}</small><em>Ticket → ${P2(m.p)} real · ${U.signed(m.edge * 100, 1)}% edge</em></span><button class="addmini" data-addc="${U.esc(q.id)}" data-g="${g.id}" aria-label="Add ${U.esc(who)}">+</button></li>`; }).join('');
    const h = `<ol class="slegs">${legs}</ol>
      <h4 class="subh">Strength analysis</h4><ul class="sa">${sa}</ul>
      ${adds ? `<h4 class="subh">Best adds</h4><ul class="adds">${adds}</ul>` : ''}`;
    if (box._h !== h) { box.innerHTML = h; box._h = h; }
    const foot = `${vals}${be != null ? `<p class="be">Profitable at or below <b>${cc(be)}</b>/contract · Robinhood quotes combos itself, usually above the legs multiplied.</p>` : ''}${p > 0 && ask > 0 && slip.length > 1 && !ev.some((e) => e.g?.state === 'in') ? COACH.checkHTML('slip:' + slip.map((L) => L.id).sort().join('+'), { p, ask, n: slip.length, gids: [...new Set(slip.map((L) => L.gameId))], dk: slip[0].dateKey }) : ''}<button class="gbtn green" id="slipDone">Complete parlay · ${slip.length} leg${slip.length > 1 ? 's' : ''}</button>`;
    const fe = $('#slipFoot'); if (fe._h !== foot && !(COACH.typing() && fe.contains(document.activeElement))) { fe.innerHTML = foot; fe._h = foot; }
    renderCustom($('#slipCustom'), 'slip');
    $('#slipTitle').textContent = `Parlay Builder · ${slip.length} leg${slip.length > 1 ? 's' : ''}`;
  }

  // ---------- My Bets view ----------
  function show(on) {
    VIEWS.show(on ? 'bets' : 'games');
  }
  function setView(on) { view = on ? 'bets' : 'games'; if (on) { load(); render(true); } }
  /** open positions in short form (Buddy reads these) */
  function summary() { load(); return bets.filter((b) => !b.done).map((b) => { const e = evalBet(b); return { t: b.type === 'parlay' ? `${b.legs.length}-leg parlay` : `${b.legs[0].who} ${b.legs[0].sel}`, p: e.p, paid: b.paid, sell: e.sell?.why || null }; }); }
  function renderDatesBadge() {
    const c = $('#dock [data-t="bets"]'); if (!c) return;
    load();
    const open = bets.filter((b) => !b.done).length;
    const n = c.querySelector('.cnt'); if (n) n.textContent = open ? open : '';
    c.classList.toggle('alarm', [...alerted.values()].some(Boolean));
  }
  function legRow(L, e, i) {
    const paid = L.paid ?? L.ask0;
    const ask = e.ask, chg = paid && ask != null ? (ask - paid) / paid : null;
    const st = e.status;
    return `<li class="bl ${st}" data-g="${U.esc(L.gameId)}"><div class="bl-h"><b>${st === 'hit' ? '✓' : st === 'lost' ? '✕' : i + 1}</b><span><b>${U.esc(L.who)}</b> — ${U.esc(L.sel)}</span><em>${U.esc(L.away)}@${U.esc(L.home)}${e.clock ? ' · ' + U.esc(e.clock) : ''}</em></div>
      ${UI.statRow([['Paid price', cc(paid)], ['Live ask', cc(ask)], ['Change', chg == null ? '—' : U.signed(chg * 100, 1) + '%', chg == null ? '' : chg >= 0 ? 'pos' : 'neg'], ['Hold confidence', st === 'hit' ? '100%' : st === 'lost' ? '0%' : pc(e.p), holdCls(e.p, st)]]).replace('pk-row', 'pk-row mini')}
      ${e.note ? `<small class="bl-note">${U.esc(e.note)}</small>` : ''}</li>`;
  }
  const holdCls = (p, st) => (st === 'hit' ? 'pos' : st === 'lost' ? 'neg' : p == null ? '' : p >= 0.6 ? 'pos' : p < 0.3 ? 'neg' : 'mid');
  function avatarFor(L, e, hold) {
    const g = e.g; if (!g) return `<span class="av t-none"><i>${U.esc((L.who || '?').split(' ').map((w) => w[0]).slice(0, 2).join(''))}</i><b>${hold}</b></span>`;
    const fake = { kind: L.kind, data: L.kind === 'prop' ? { player: { name: L.m.player || L.who, espnId: L.m.espnId, side: L.pside || 'home' } } : null, m: { side: L.m.side }, yes: L.yes, tier: '', rating: hold };
    return UI.avatarHTML(fake, g);
  }
  function betHTML(b, R) {
    const st = R.status, hold = st === 'hit' ? 100 : st === 'lost' ? 0 : R.p == null ? '—' : Math.round(U.clamp(R.p, 0.01, 0.99) * 100);
    const ask = R.ask, chg = ask != null ? (ask - b.paid) / b.paid : null;
    const pill = b.noRes && st !== 'hit' && st !== 'lost' ? '<span class="bst pre">NO RESULT</span>' : st === 'hit' ? '<span class="bst hit">HIT ✓</span>' : st === 'lost' ? '<span class="bst lost">LOST</span>' : R.sell ? '<span class="bst sell">SELL</span>' : (R.ev[0]?.g?.state === 'in' || R.ev.some((e) => e.g?.state === 'in')) ? '<span class="bst live">LIVE</span>' : '<span class="bst pre">OPEN</span>';
    const row = UI.statRow([['Paid price', cc(b.paid)], ['Live ask', cc(ask)], ['Change', chg == null ? '—' : U.signed(chg * 100, 1) + '%', chg == null ? '' : chg >= 0 ? 'pos' : 'neg'], ['Hold confidence', hold === '—' ? '—' : hold + '%', holdCls(R.p, st)]]);
    const sell = R.sell ? `<div class="sellnow" role="alert"><b>SELL NOW</b><span>${U.esc(R.sell.why)}</span></div>` : '';
    const foot = `<div class="bfoot"><span>${b.n ? `${b.n} contracts · $${(b.n * (b.paid + U.fee(b.paid))).toFixed(2)} · ` : ''}Added ${new Date(b.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span><button class="bx" data-rm="${b.id}">Remove</button></div>`;
    if (b.type === 'parlay') {
      const hits = R.ev.filter((e) => e.status === 'hit').length;
      return `<div class="pk-h"><span class="badge plx">${b.legs.length}-LEG<b>${hits}/${b.legs.length}</b></span><span class="pk-t"><b>${b.legs.length}-Leg Parlay</b><small>${hits} of ${b.legs.length} legs hit${R.ev.some((e) => e.status === 'lost') ? ' · a leg lost' : ''}</small></span>${pill}</div>${row}${sell}<ol class="blegs">${b.legs.map((L, i) => legRow(L, R.ev[i], i)).join('')}</ol>${foot}`;
    }
    const L = b.legs[0], e = R.ev[0];
    return `<div class="pk-h">${avatarFor(L, e, hold)}<span class="pk-t"><b>${U.esc(L.who)}</b><small>${U.esc(L.sel)} · ${U.esc(L.away)}@${U.esc(L.home)}${e.clock ? ' · ' + U.esc(e.clock) : ''}</small></span>${pill}</div>${row}${sell}${e.note ? `<p class="bnote ${st}">${U.esc(e.note)}</p>` : ''}${foot}`;
  }
  // ---- track record: results vs what the model expected when each bet was placed ----
  // P(this few wins or fewer) under the model's own probabilities (Poisson-binomial), so a cold run can be read
  // honestly: ordinary variance, or a sign the model is wrong.
  function trackHTML(R) {
    const done = R.filter((x) => x.R.status === 'hit' || x.R.status === 'lost').map(({ b, R: r }) => {
      const p = b.p0 ?? (b.type === 'parlay' ? b.legs.reduce((a, L) => a * (L.fair0 ?? 0.5), 1) : b.legs[0].fair0 ?? null);
      return { p: p == null ? null : U.clamp(p, 0.01, 0.99), win: r.status === 'hit', paid: b.paid, parlay: b.type === 'parlay' };
    }).filter((x) => x.p != null);
    if (!done.length) return '';
    const wins = done.filter((x) => x.win).length, exp = done.reduce((a, x) => a + x.p, 0);
    // distribution of wins
    let dist = [1]; for (const x of done) { const nd = new Array(dist.length + 1).fill(0); dist.forEach((v, k) => { nd[k] += v * (1 - x.p); nd[k + 1] += v * x.p; }); dist = nd; }
    const tail = dist.slice(0, wins + 1).reduce((a, v) => a + v, 0);
    const pnl = done.reduce((a, x) => a + (x.win ? 1 : 0) - x.paid - U.fee(x.paid), 0), spent = done.reduce((a, x) => a + x.paid + U.fee(x.paid), 0);
    const verdict = tail >= 0.1 ? 'ordinary variance' : tail >= 0.02 ? 'a cold run — keep stakes small and watch the next 10' : 'worse than the model can explain — treat its numbers with caution';
    return `<div class="track"><b>Track record</b> ${done.length} settled · ${wins} won vs ${exp.toFixed(1)} expected · ${pnl >= 0 ? '+' : '−'}$${Math.abs(pnl).toFixed(2)} per contract set (${U.signed(spent ? pnl / spent * 100 : 0, 0)}%)<span>Chance of ${wins} or fewer wins with these probabilities: <b>${(tail * 100).toFixed(0)}%</b> — ${verdict}.</span></div>`;
  }
  let lastRender = 0;
  function render(force) {
    if (view !== 'bets') return;
    const root = $('#betsView');
    if (!force && (Date.now() - lastRender < 450 || touching() || COACH.typing())) return;
    lastRender = Date.now();
    load();
    if (!$('#bTabs')) root.innerHTML = '<div id="bTabs"></div><div id="bBody"></div><div id="bPane" class="vw"></div>';
    const tabs = $('#bTabs'), pane = $('#bPane'), box = $('#bBody'), th = COACH.tabsHTML(), ph = COACH.pane(), other = COACH.S.tab !== 'bets';
    if (tabs._h !== th) { tabs.innerHTML = th; tabs._h = th; } if (pane._h !== ph) { pane.innerHTML = ph; pane._h = ph; } box.hidden = other; pane.hidden = !other;
    if (!bets.length) {
      const h = `<div class="empty window"><div class="titlebar"><span class="tb-t">My Bets</span></div><p>No bets yet. Open any game, tap the green <b class="pos">+</b> on a pick or an optimal parlay, and enter the price you paid. Each bet then tracks its live Kalshi price, how likely it is to still hit, and when to sell.</p></div>`;
      if (box._h !== h) { box.innerHTML = h; box._h = h; box._rows = null; }
      return;
    }
    if (!box._rows) { box.innerHTML = '<div class="bets-h window"><span id="betsSum"></span></div><div class="bets" id="betsList"></div><details class="pane fold bold" id="betsOld"><summary><h3>Settled<small id="betsOldN"></small></h3></summary><div class="bets" id="betsDone"></div></details>'; box._h = null; box._rows = new Map(); }
    const list = $('#betsList', box);
    const R = bets.map((b) => ({ b, R: evalBet(b) }));
    // persist settlement
    for (const { b, R: r } of R) { const done = r.status === 'hit' || r.status === 'lost'; if (done !== !!b.done) { b.done = done; dirty = true; } }
    if (dirty) { dirty = false; save(); }
    const shut = (b) => b.done || b.noRes, rank = (x) => (shut(x.b) ? 2 : x.R.sell ? 0 : 1);
    R.sort((a, c) => rank(a) - rank(c) || (a.b.done ? (c.b.legs[0].last?.at || c.b.at) - (a.b.legs[0].last?.at || a.b.at) : c.b.at - a.b.at));
    const open = R.filter((x) => !shut(x.b)), won = R.filter((x) => x.R.status === 'hit').length, lost = R.filter((x) => x.R.status === 'lost').length, sells = open.filter((x) => x.R.sell).length, none = R.filter((x) => x.b.noRes && !x.b.done).length;
    $('#betsSum', box).innerHTML = `<b>${open.length}</b> open · <b class="pos">${won}</b> won · <b class="neg">${lost}</b> lost${sells ? ` · <b class="sellc">${sells} SELL NOW</b>` : ''}${trackHTML(R)}<small>Live prices refresh every second · positions are saved on this device</small>`;
    const old = $('#betsDone', box), shutN = R.length - open.length; $('#betsOld', box).hidden = !shutN; { const t = `${shutN}${none ? ` · ${none} with no result` : ''}`; if ($('#betsOldN', box).textContent !== t) $('#betsOldN', box).textContent = t; } if (!list._e) { list._e = document.createElement('p'); list._e.className = 'muted small bempty'; list._e.textContent = 'No open bets. Tap the green + on any pick to add one.'; } if (!open.length) list.prepend(list._e); else list._e.remove();
    const keep = new Set();
    for (const { b, R: r } of R) {
      keep.add(b.id);
      let el = box._rows.get(b.id);
      if (!el) { el = document.createElement('article'); el.dataset.bet = b.id; el.dataset.g = b.legs[0].gameId; box._rows.set(b.id, el); }
      const cls = `bet${b.type === 'parlay' ? ' parlay' : ''}${r.sell ? ' alert' : ''}${r.status === 'hit' ? ' won' : r.status === 'lost' ? ' lost' : ''}`;
      if (el.className !== cls) el.className = cls;
      const h = betHTML(b, r);
      if (el._h !== h) { el.innerHTML = h; el._h = h; }
      (shut(b) ? old : list).appendChild(el);
    }
    for (const [id, el] of box._rows) if (!keep.has(id)) { el.remove(); box._rows.delete(id); }
  }

  // alerts run whatever view is on screen
  function alerts() {
    load();
    let any = false;
    for (const b of bets) {
      if (b.done || b.noRes) { alerted.delete(b.id); continue; }
      const r = evalBet(b);
      const k = r.sell?.kind || null;
      if (k && alerted.get(b.id) !== k) {
        const L = b.legs[0];
        toast(`SELL NOW: ${b.type === 'parlay' ? b.legs.length + '-leg parlay' : L.who + ' — ' + L.sel}`);
        try { navigator.vibrate?.([220, 90, 220]); } catch { }
      }
      alerted.set(b.id, k);
      if (k) any = true;
    }
    if (dirty) { dirty = false; save(); }
    const c = $('#dates [data-k="bets"]'); if (c) c.classList.toggle('alarm', any);
  }

  let tickN = 0;
  function tick() {
    load();
    if (STATE.loaded && tickN % 6 === 0) expire();
    renderFab();
    if (view === 'bets') render();
    if (sheetOpen) renderSheet(false);
    if (++tickN % 2 === 0 && view !== 'bets') alerts();
    renderDatesBadge();
  }

  /** legs of games that are over leave the parlay builder, with a note; bets whose game day is two days gone with no result are filed */
  function expire() {
    const day = NET.isDemo() ? U.etDateKey() : U.dayKey(), over = (L) => { const g = STATE.games.get(L.gameId); return g ? g.state === 'post' : !!L.dateKey && L.dateKey < day; };
    const keep = slip.filter((L) => !over(L)), n = slip.length - keep.length; if (n) { slip = keep; saveSlip(); anCache = null; slipEval = null; if (sheetOpen) { if (slip.length) renderSheet(true); else closeSheet(); } toast(`Removed ${n} finished pick${n > 1 ? 's' : ''} from your parlay`); }
    const old = U.addDaysKey(day, -2); let ch = false; for (const b of bets) if (!b.done && !b.noRes && b.legs.every((L) => L.dateKey && L.dateKey < old)) { b.noRes = true; ch = true; } if (ch) save();
  }
  // games that need live data: unsettled bets and builder legs
  function watch() {
    load();
    const s = new Set();
    for (const b of bets) if (!b.done && !b.noRes) for (const L of b.legs) s.add(L.gameId);
    for (const L of slip) s.add(L.gameId);
    return [...s];
  }
  function dateKeys() { load(); const s = new Set(); for (const b of bets) if (!b.done && !b.noRes) for (const L of b.legs) if (L.dateKey) s.add(L.dateKey); for (const L of slip) if (L.dateKey) s.add(L.dateKey); return [...s]; }

  function init() {
    const add = (html) => { const d = document.createElement('div'); d.innerHTML = html; const el = d.firstElementChild; document.body.appendChild(el); return el; };
    add('<div id="betPop" class="modal" hidden></div>');
    add('<div id="toast" class="toast" role="status" aria-live="polite" hidden></div>');
    add('<button id="slipFab" class="fab" hidden aria-label="Open parlay builder"></button>');
    add(`<div id="slipWrap" class="modal sheetwrap" hidden><div class="slip window" role="dialog" aria-label="Parlay builder"><div class="titlebar big"><span class="ticon pl"></span><span class="tb-t" id="slipTitle">Parlay Builder</span><span class="wbtns"><button class="wb cl" id="slipClose" aria-label="Close parlay builder">✕</button></span></div><div class="sbody"><div id="slipBody"></div><div id="slipCustom" class="cpwrap"></div></div><div class="sfoot" id="slipFoot"></div></div></div>`);
    $('#betPop').addEventListener('click', (e) => {
      if (e.target.id === 'betPop' || e.target.closest('[data-x]')) return closePop(false);
      const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act);
    });
    $('#betPop').addEventListener('keydown', (e) => { if (e.key === 'Enter' && /^pop(Price|N)$/.test(e.target.id)) { e.preventDefault(); act('add'); } if (e.key === 'Escape') closePop(false); });
    $('#betPop').addEventListener('input', () => calc());
    $('#slipFab').onclick = openSheet;
    $('#slipClose').onclick = closeSheet;
    $('#slipWrap').addEventListener('click', (e) => {
      if (e.target.id === 'slipWrap') return closeSheet();
      const sl = e.target.closest('[data-sls]'); if (sl) { touchAt = 0; return stepLeg(sl.dataset.id, +sl.dataset.sls); }
      if (e.target.closest('[data-samore]')) { saMore = !saMore; renderSheet(true); return; }
      const x = e.target.closest('[data-rmleg]');
      if (x) { load(); slip = slip.filter((L) => L.id !== x.dataset.rmleg); saveSlip(); anCache = null; slipEval = null; if (!slip.length) { pxAdded.clear(); closeSheet(); toast('Parlay cleared'); } else renderSheet(true); renderFab(); UI.updateFinder(true); return; }
      const a = e.target.closest('[data-addc]');
      if (a) { const g = STATE.games.get(a.dataset.g), p = g?.eval?.picks.concat(g.eval.all || []).find((q) => q.id === a.dataset.addc); if (p) { slip.push({ ...legFrom(p, g), paid: p.price }); saveSlip(); anCache = null; slipEval = null; renderSheet(true); renderFab(); toast('Added to parlay'); } return; }
      if (e.target.closest('#slipDone')) { const t = slipNow(true), q = COACH.quoteFor('slip:' + slip.map((L) => L.id).sort().join('+')); openAdd({ mode: 'complete', legs: slip, ask: t.ask, quote: q, title: `${slip.length}-leg parlay`, sub: slip.map((L) => L.who).join(' · ') }); }
    });
    $('#betsView').addEventListener('click', (e) => {
      const hd = e.target.closest('.bet > .pk-h, .bl-h');
      if (hd && !e.target.closest('button')) { const el = e.target.closest('[data-g]') || e.target.closest('.bet'); const gid = el?.dataset.g || el?.querySelector('[data-g]')?.dataset.g; if (gid && STATE.games.has(gid)) location.hash = 'game-' + gid; return; }
      const r = e.target.closest('[data-rm]'); if (!r) return;
      // tap twice to remove (no browser dialogs: some hosts block them)
      if (!r.classList.contains('arm')) { r.classList.add('arm'); r.textContent = 'Tap again to remove'; touchAt = Date.now() + 2500; setTimeout(() => { r.classList.remove('arm'); r.textContent = 'Remove'; }, 3000); return; }
      load(); bets = bets.filter((b) => b.id !== r.dataset.rm); alerted.delete(r.dataset.rm); save(); render(true); renderDatesBadge();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetOpen && !pop) closeSheet(); });
    document.addEventListener('pointerdown', (e) => { if (e.target.closest?.('#slipWrap, #betsView')) touchAt = Date.now(); }, { capture: true, passive: true });
    document.addEventListener('click', onCustom);
    document.addEventListener('change', onCustom);
  }

  return {
    init, tick, show, render, openAdd, legFrom, has, hasPx, watch, dateKeys, evalBet, renderCustom,
    view: () => view, setView, summary, toast, modal: () => !!pop || sheetOpen,
    _state: () => ({ bets, slip }), _reset: () => { mode = null; },
  };
})();
