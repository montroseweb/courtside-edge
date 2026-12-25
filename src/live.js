/* ============================================================
   live.js — the open game, as it happens. One small single-game
   feed is read every second; the full box score is fetched the
   moment that feed changes. Plays are read from the official text (all
   84 play types ESPN writes), shown on the court one at a time,
   and kept in a history you can replay.
   ============================================================ */

const LIVE = (() => {
  const E = U.esc, cap = (s) => s.charAt(0).toUpperCase() + s.slice(1), LASTN = (n) => VISION.last(n);
  // ---------- who is who: names in the play text → player id and team, from the box score and rosters ----------
  function people(g) {
    const box = STATE.box.get(g.id)?.players, rec = INTEL.get(g.id), sig = (box?.length || 0) + '|' + (rec?.rosters?.home?.length || 0) + '|' + (rec?.rosters?.away?.length || 0);
    if (g._ppl?.sig === sig) return g._ppl; const m = new Map(), id = new Map(), add = (n, x) => { const k = U.normName(n); if (k && !m.has(k)) m.set(k, x); if (x.id && !id.has(x.id)) id.set(x.id, x); };
    for (const p of box || []) add(p.name, { id: p.espnId || '', name: p.name, side: p.ha || (String(p.teamId) === String(g.home.id) ? 'home' : 'away') });
    for (const s of ['home', 'away']) for (const p of rec?.rosters?.[s] || []) add(p.name, { id: p.espnId, name: p.name, side: s });
    return (g._ppl = { sig, m, id });
  }
  const who = (g, n, ids = []) => { if (n && ['home', 'away'].some((s) => U.normName(n) === U.normName(g[s].name) || U.normName(n) === U.normName(g[s].abbr))) return null; const P = people(g), x = n && P.m.get(U.normName(n)); if (x) return x; for (const i of ids) if (P.id.has(i) && U.normName(P.id.get(i).name) === U.normName(n)) return P.id.get(i); return n ? { id: '', name: n, side: null } : null; };
  /** plain words for a shot: the specific type when the text only says "two point shot" */
  function shotName(txt, type, three) {
    let s = String(txt).replace(/^\d+-foot\s*/, '').replace(/jumpshot/g, 'jump shot').replace(/three point(er)? ?/g, (m, e) => (e ? 'three' : '')).replace(/\bjumper\b/, 'jump shot').trim();
    if (!s || /^(two point shot|shot|pullup shot)$/.test(s)) s = String(type).replace(/ Shot$/, '').replace(/^Layup Driving Reverse$/, 'driving reverse layup').replace(/^Layup Running Reverse$/, 'running reverse layup').replace(/^Hook Driving Bank$/, 'driving bank hook').replace(/^Hook Turnaround Bank$/, 'turnaround bank hook').replace(/^Jump( Shot)?$/, 'jump shot').replace(/ Jump$/, ' jump shot').toLowerCase();
    if (/no shot|default/.test(s)) s = 'shot'; if (s === 'shot') s = three ? 'three' : 'two-point shot'; if (three && !/three|heave/.test(s)) s = /^jump shot$/.test(s) ? 'three' : s.replace(/ ?jump shot$/, '') + ' three';
    return cap(s.replace(/\bpullup\b/, 'pull-up').replace(/\bfade away\b/, 'fadeaway').trim());
  }
  /** one play in our words. k: make miss ft ftm block reb to foul sub time review period jump other */
  function read(g, r) {
    const t = r.text.replace(/\s+/g, ' ').trim(), o = { id: r.id, n: r.n, per: r.per, clk: r.clk, hs: r.hs, as: r.as, at: r.at, raw: t, k: 'other', a: null, b: null, h: cap(t), d: '', pts: 0, side: r.side }; let m;
    const W = (n) => who(g, n, r.ids);
    if ((m = t.match(/^(.+?) (makes|misses) (?:(technical) free throw|free throw ?(.*)|(.+?))(?: \((.+?) assists\))?$/))) {
      o.a = W(m[1]); const ok = m[2] === 'makes';
      if (m[5] == null) { o.k = ok ? 'ft' : 'ftm'; o.pts = ok ? 1 : 0; o.h = ok ? 'Free throw' : 'Missed free throw'; o.d = m[3] ? 'Technical' : cap((m[4] || '').replace(/^(flagrant|clear path) /, (x) => x)); return o; }
      o.three = r.att === 3 || /three/.test(m[5]) || r.pts === 3; const D = m[5].match(/^(\d+)-foot/); o.ft = D ? +D[1] : r.c ? Math.round(Math.hypot(r.c.x - 25, r.c.y)) : null;
      o.k = ok ? 'make' : 'miss'; o.pts = ok ? (o.three ? 3 : 2) : 0; o.c = r.c; o.h = (ok ? '' : 'Missed ') + (ok ? shotName(m[5], r.type, o.three) : shotName(m[5], r.type, o.three).toLowerCase()); o.b = m[6] ? W(m[6]) : null; o.d = [o.ft >= 3 ? `${o.ft} ft` : '', o.b ? `assist ${o.b.name}` : ''].filter(Boolean).join(' · '); return o;
    }
    if ((m = t.match(/^(.+?) blocks (.+?) ?'s (.+)$/))) { o.k = 'block'; o.b = W(m[1]); o.a = W(m[2]); o.three = /three/.test(m[3]) || r.att === 3; o.c = r.c; o.h = 'Blocked'; const D = m[3].match(/^(\d+)-foot/); o.ft = D ? +D[1] : null; { const z = shotName(m[3], r.type, o.three).toLowerCase(); o.d = `by ${o.b?.name || 'the defense'}${/^(two-point shot|three)$/.test(z) ? '' : ' · ' + z}`; } o.side = o.a?.side || (r.side === 'home' ? 'away' : 'home'); return o; }
    if ((m = t.match(/^(.+?) (offensive|defensive) (?:team )?rebound$/i))) { o.k = 'reb'; o.off = /off/i.test(m[2]); o.a = W(m[1]); o.c = r.c; o.h = `${cap(m[2].toLowerCase())} rebound`; return o; }
    if ((m = t.match(/^(.*?) ?((?:out of bounds )?(?:bad pass|lost ball)|steps out of bounds|traveling|double dribble|palming|back court|offensive foul|offensive goaltending|(?:5|8|3) second|shot clock)?(?: violation)? ?(turnover|violation)(?: \((.+?) steals\))?$/i)) && !/kicked|lane|delay|defensive goal/i.test(t)) {
      o.k = 'to'; o.a = m[1] ? W(m[1]) : null; o.b = m[4] ? W(m[4]) : null; o.c = r.c; const w = (m[2] || '').toLowerCase().replace(/^out of bounds /, ''); o.h = o.b ? 'Steal' : 'Turnover'; o.d = o.b ? `${o.b.name} strips it · ${w || 'turnover'}` : cap(w); if (o.b) o.d = `${w ? cap(w) : 'Turnover'} by ${o.a?.name || 'the offense'}`; return o;
    }
    if ((m = t.match(/^(.+?) (bad pass|lost ball|[a-z ]+?) \((.+?) steals\)$/i))) { o.k = 'to'; o.a = W(m[1]); o.b = W(m[3]); o.c = r.c; o.h = 'Steal'; o.d = `${cap(m[2].toLowerCase())} by ${o.a?.name || 'the offense'}`; return o; }
    if (/foul|ejected|techfoul/i.test(t) && (m = t.match(/^(.+?) ((?:shooting|personal take|personal|loose ball|offensive|technical|flagrant|clear path|away from play|transition take)\b.*|ejected)$/i))) { o.k = 'foul'; o.a = W(m[1]); o.off = /^offensive/i.test(m[2]); o.c = r.c; o.h = cap(m[2].replace(/ type (\d)/, ' $1')); return o; }
    if ((m = t.match(/^(.+?) offensive charge$/i))) { o.k = 'foul'; o.off = true; o.a = W(m[1]); o.c = r.c; o.h = 'Offensive charge'; return o; }
    if ((m = t.match(/^(.+?) enters the game for (.+)$/))) { o.k = 'sub'; o.a = W(m[1]); o.b = W(m[2]); o.h = 'Checks in'; o.d = `for ${o.b?.name || 'a teammate'}`; return o; }
    if ((m = t.match(/^(?:\([\d:.]+\) )?\[?(.*?)\]? ?(COACH'S CHALLENGE|REF-INITIATED REVIEW)(?: \((.+?)\))?/i))) { o.k = 'review'; o.h = /coach/i.test(m[2]) ? "Coach's challenge" : 'Referee review'; o.d = [m[1], m[3] ? cap(m[3].toLowerCase().replace(/^replay /, '').replace('call replaycenter', 'at the replay center')) : ''].filter(Boolean).join(' · '); return o; }
    if (/timeout$/i.test(t)) { o.k = 'time'; o.h = 'Timeout'; o.d = t.replace(/ ?(full|short)? ?timeout$/i, ''); return o; }
    if (/^(end|start) of/i.test(t)) { o.k = 'period'; o.h = t; o.d = o.as != null ? `${g.away.abbr} ${o.as}, ${g.home.abbr} ${o.hs}` : ''; return o; }
    if ((m = t.match(/^(.+?) vs\. (.+?) \((.+?) gains possession\)/))) { o.k = 'jump'; o.a = W(m[3]); o.h = 'Jump ball'; o.d = `${LASTN(m[1])} vs ${LASTN(m[2])}`; return o; }
    if (/^delay/i.test(t)) { o.k = 'foul'; o.h = /tech/i.test(t) ? 'Delay of game technical' : 'Delay of game'; return o; }
    if ((m = t.match(/^(.+?) (defensive goaltending|kicked ball|lane)\b/i))) { o.k = 'foul'; o.a = W(m[1]); o.h = cap(m[2].toLowerCase()); o.c = r.c; }
    return o;
  }
  const EDGE = 5.25; // ESPN measures from the rim (checked against the shot distances in the play text), so the baseline is 5.25 ft further
  /** where it happened, in court feet: away attacks the left rim, home the right; each end is the other turned around */
  function spot(o) {
    if (!o.c) return null; const def = o.k === 'reb' ? !o.off : o.k === 'foul' ? !o.off : false, s = def ? (o.side === 'home' ? 'away' : 'home') : o.side; if (!s) return null;
    const dep = U.clamp(o.c.y + EDGE, 1.2, 92.5); return s === 'away' ? { x: dep, y: 50 - o.c.x, end: s } : { x: 94 - dep, y: o.c.x, end: s };
  }
  function fin(g, o) { if (o.a?.side) o.side = o.a.side; o.p = o.xy || spot(o); return o; }
  function store(g, L) { // running points for the scorer, then shots, momentum and the odds history all read the same list
    const T = new Map(); for (const o of L) if (o.pts && o.a) { const k = o.a.id || o.a.name; T.set(k, (T.get(k) || 0) + o.pts); o.tot = T.get(k); }
    g.plays = L; g.shots = L.filter((o) => o.p && /^(make|miss|block)$/.test(o.k)).map((o) => ({ x: o.p.x, y: o.p.y, side: o.side, made: o.k === 'make', three: o.three, t: o.at || 0 })); feed(g);
  }
  function fromEspn(g, plays) {
    const sig = plays.length + '|' + plays[plays.length - 1]?.id + '|' + (people(g).sig); if (g._plSig === sig || !plays.length) return; g._plSig = sig;
    const L = plays.map((p) => fin(g, read(g, { id: p.id, n: p.seq, per: p.period, clk: p.clockSec ?? 0, hs: p.hs, as: p.as, at: p.wall || 0, text: p.text, type: p.type.replace(/\s+/g, ' '), att: p.att, pts: p.value, ids: p.who, side: p.teamId === String(g.home.id) ? 'home' : p.teamId === String(g.away.id) ? 'away' : null, c: p.x >= 0 && p.x <= 50 && p.y >= -5 && p.y < 95 ? { x: p.x, y: p.y } : null })));
    store(g, L);
  }
  function fromNba(g, acts) { // the league's own feed (demo, and wherever it can be reached)
    const L = []; for (const a of acts) {
      if (/^(block|steal)$/.test(a.type)) continue; const side = a.team === g.home.code ? 'home' : a.team === g.away.code ? 'away' : null, xy = a.shot && a.x != null ? COURT.mapShot(side, { src: 'nba', x: a.x, y: a.y }) : null;
      const o = read(g, { id: 'n' + a.n, n: a.n, per: a.period, clk: a.clockSec ?? 0, hs: a.hs, as: a.as, at: a.ts, text: a.desc, type: a.sub, att: /3pt/.test(a.type) ? 3 : 2, pts: 0, ids: [], side, c: null }); if (xy && !o.ft) o.ft = Math.round(Math.hypot(xy.x - (side === 'away' ? EDGE : 94 - EDGE), xy.y - 25)); if (xy) o.xy = xy; L.push(fin(g, o));
    } store(g, L);
  }

  // ---------- one play at a time on the court ----------
  const Q = { g: null, L: [], seen: new Set(), cur: null, busy: 0, live: true, timer: 0, fresh: 0 }, DUR = { make: 2500, miss: 1900, block: 2100, ft: 1700, ftm: 1500, reb: 1300, to: 1900, foul: 1700, sub: 1100, time: 1800, review: 2000, period: 2200, jump: 1700, other: 1200 };
  function open(g) { clearTimeout(Q.timer); Object.assign(Q, { g: g.id, L: [], seen: new Set(), cur: null, busy: 0, live: true, fresh: 0, per: null, score: false }); if (g.plays?.length) feed(g); }
  function feed(g) {
    if (Q.g !== g.id) return; const L = g.plays || []; if (!L.length) return;
    if (!Q.seen.size) { for (const p of L) Q.seen.add(p.id); Q.cur = L[L.length - 1].id; show(g, L[L.length - 1], false); return; }
    for (const p of L) if (!Q.seen.has(p.id)) { Q.seen.add(p.id); const bx = `box:${p.hs}:${p.as}`; if (p.pts && p.id !== bx && Q.seen.has(bx)) { if (Q.cur === bx) Q.cur = p.id; Q.L = Q.L.map((id) => (id === bx ? p.id : id)); continue; } if (g.state === 'in' && (!p.at || Date.now() - p.at < 4 * 60e3)) Q.L.push(p.id); }
    if (!L.some((p) => p.id === Q.cur)) Q.cur = L[L.length - 1].id; // the league took a play back or replaced it
    pump(g);
  }
  function pump(g) {
    if (Q.g !== g.id || !Q.live || Q.busy || !Q.L.length) return; if (typeof document !== 'undefined' && document.hidden) { Q.L = Q.L.slice(-1); }
    // several plays at once: keep the important ones, never fall far behind the game
    if (Q.L.length > 5) { const by = new Map(g.plays.map((p) => [p.id, p])); Q.L = Q.L.filter((id, i) => i >= Q.L.length - 2 || !/^(sub|reb|ftm|other)$/.test(by.get(id)?.k)).slice(-7); }
    const p = g.plays.find((x) => x.id === Q.L[0]); Q.L.shift(); if (!p) return pump(g);
    const rate = Q.L.length > 4 ? 0.5 : Q.L.length > 2 ? 0.7 : 1, ms = DUR[p.k] * rate; Q.busy = 1; show(g, p, true, ms); Q.timer = setTimeout(() => { Q.busy = 0; const n = STATE.games.get(Q.g); if (n) pump(n); }, ms);
  }
  function show(g, p, anim, ms) { Q.cur = p.id; if (anim) UI.courtPlay(g, p, ms || DUR[p.k]); paint(g); }
  function step(g, d) { const L = g.plays || []; if (!L.length) return; let i = L.findIndex((p) => p.id === Q.cur); if (i < 0) i = L.length - 1; clearTimeout(Q.timer); Q.busy = 0; i = U.clamp(i + d, 0, L.length - 1); Q.live = false; show(g, L[i], true); }
  function jump(g, id) { const p = (g.plays || []).find((x) => x.id === id); if (!p) return; clearTimeout(Q.timer); Q.busy = 0; Q.live = false; show(g, p, true); }
  function live(g) { clearTimeout(Q.timer); Q.live = true; Q.busy = 0; const L = g.plays || []; Q.L = []; if (L.length) show(g, L[L.length - 1], true); }

  // ---------- the player under the court, and the history ----------
  const TAG = { make: (p) => ['+' + p.pts, 'g'], ft: () => ['+1', 'g'], miss: () => ['MISS', 'r'], ftm: () => ['MISS', 'r'], block: () => ['BLOCK', 'v'], reb: () => ['REB', 'b'], to: (p) => (p.b ? ['STEAL', 'v'] : ['TO', 'r']), foul: () => ['FOUL', 'y'], sub: () => ['SUB', 'b'], time: () => ['TIME', 'b'], review: () => ['REVIEW', 'y'], period: () => ['', ''], jump: () => ['JUMP', 'b'], other: () => ['', ''] };
  const face = (g, x, side) => { const c = side ? U.pairColors(g.away, g.home)[side === 'away' ? 0 : 1] || '456' : '2c5fa8', ini = (x?.name || '').split(' ').map((w) => w[0]).slice(0, 2).join(''); return `<span class="pf" style="--c:#${c}">${x?.id && !NET.isDemo() ? `<img src="https://a.espncdn.com/i/headshots/nba/players/full/${E(x.id)}.png" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('i'),{textContent:'${E(ini)}'}))">` : side && !x ? UI.logoImg(g[side], 'pfl') : `<i>${E(ini || '•')}</i>`}</span>`; };
  const lead = (p) => (p.k === 'to' && p.b ? p.b : p.k === 'block' ? p.b : p.a), leadSide = (p) => ((p.k === 'to' && p.b) || p.k === 'block' ? (p.b?.side || (p.side === 'home' ? 'away' : 'home')) : p.side);
  const when = (p) => `${U.periodShort(p.per)} ${U.fmtClock(p.clk)}`;
  const line2 = (p) => (p.k === 'time' ? p.h : p.k === 'block' ? `Blocks ${p.a ? LASTN(p.a.name) : 'the shot'}${p.d.includes('·') ? ' · ' + p.d.split('· ')[1] : ''}` : [p.h, p.d].filter(Boolean).join(' · ')) + (p.tot && p.pts ? ` · ${p.tot} pts` : '');
  function cardHTML(g) {
    const L = g.plays || [], i = L.findIndex((p) => p.id === Q.cur), p = L[i]; if (!p) return g.state === 'pre' ? '' : '<div class="pc"><span class="pc-t"><b>Waiting for the first play</b><small>Plays show here and on the court as they happen.</small></span></div>';
    const x = lead(p), s = leadSide(p), [tg, tc] = TAG[p.k](p), end = i === L.length - 1;
    return `<div class="pc" data-k="${p.k}">${face(g, x, s)}<span class="pc-t"><b>${E(x?.name || (s && p.k !== 'period' ? g[s].name : p.h))}</b><small>${E(x || (s && p.k !== 'period') ? line2(p) : p.d || (g.state === 'in' ? 'Live' : ''))}</small></span>${tg ? `<em class="tg ${tc}">${tg}</em>` : ''}</div>
      <div class="ptb"><button class="pbk" data-pl="-1" aria-label="Previous play"${i <= 0 ? ' disabled' : ''}><svg viewBox="0 0 24 24"><path d="M6 5h2.6v14H6zM20 5v14L9.6 12z"/></svg></button><button class="porb" data-pl="0" aria-label="Replay this play"><svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12z"/></svg></button><button class="pbk" data-pl="1" aria-label="Next play"${end ? ' disabled' : ''}><svg viewBox="0 0 24 24"><path d="M15.4 5H18v14h-2.6zM4 5v14l10.4-7z"/></svg></button>
        <span class="ptr"><i style="width:${L.length > 1 ? (i / (L.length - 1) * 100).toFixed(1) : 100}%"></i></span><span class="ptm">${when(p)}<b>${p.as ?? '–'}–${p.hs ?? '–'}</b></span>${g.state === 'in' ? `<button class="plv${Q.live ? ' on' : ''}" data-pl="live"><i></i>LIVE</button>` : ''}</div>`;
  }
  const set = (el, h) => UI.morph(el, h);
  function histHTML(g) {
    const L = g.plays || []; if (!L.length) return '<p class="muted small">The list starts with the opening tip.</p>'; const last = L[L.length - 1].per, per = Q.per ?? last, S = L.filter((p) => p.per === per && (!Q.score || p.pts)).reverse();
    return `<div class="segs m hys">${Array.from({ length: last }, (_, i) => `<button class="${per === i + 1 ? 'on' : ''}" data-plq="${i + 1}">${U.periodShort(i + 1)}</button>`).join('')}<button class="${Q.score ? 'on' : ''}" data-pls="1">Scores only</button></div>
      <div class="hyl">${S.map((p) => { const x = lead(p), s = leadSide(p), [tg, tc] = TAG[p.k](p); return p.k === 'period' ? `<div class="hyb">${E(p.h)}<b>${p.as}–${p.hs}</b></div>` : `<button class="hy${p.pts ? ' sc' : ''}${p.id === Q.cur ? ' on' : ''}" data-plid="${E(p.id)}" style="--c:#${U.pairColors(g.away, g.home)[s === 'away' ? 0 : 1] || '456'}"><i class="hy-c">${U.fmtClock(p.clk)}</i>${face(g, x, s)}<span><b>${E(x?.name || (s ? g[s].name : p.h))}</b><small>${E(x || s ? line2(p) : p.d)}</small></span>${p.pts ? `<em class="hy-s">${p.as}–${p.hs}</em>` : tg ? `<em class="tg ${tc}">${tg}</em>` : ''}</button>`; }).join('') || '<p class="muted small">Nothing yet in this quarter.</p>'}</div>`;
  }
  function paint(g) {
    if (Q.g !== g.id || typeof document === 'undefined') return; set(document.getElementById('fPc'), cardHTML(g)); const d = document.getElementById('fPbpBox'); if (!d) return; d.hidden = g.state === 'pre'; const n = document.getElementById('fPbpN'), t = `${(g.plays || []).length} plays`; if (n && n.textContent !== t) n.textContent = t; if (d.open) set(document.getElementById('fPbp'), histHTML(g));
  }
  function click(e, g) {
    let b; if ((b = e.target.closest('[data-pl]'))) { if (b.dataset.pl === 'live') live(g); else step(g, +b.dataset.pl); return true; }
    if ((b = e.target.closest('[data-plq]'))) { Q.per = +b.dataset.plq; const L = g.plays || []; if (Q.per === L[L.length - 1]?.per) Q.per = null; paint(g); return true; }
    if (e.target.closest('[data-pls]')) { Q.score = !Q.score; paint(g); return true; } if ((b = e.target.closest('[data-plid], [data-pj]'))) { jump(g, b.dataset.plid || b.dataset.pj); document.querySelector('.fhero .aero')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return true; }
    return false;
  }

  // ---------- one score for the whole screen ----------
  const boxSum = (g, s) => { const L = STATE.box.get(g.id)?.players; if (!L?.length) return null; return U.sum(L.filter((p) => (p.ha || (String(p.teamId) === String(g.home.id) ? 'home' : 'away')) === s).map((p) => p.pts || 0)); };
  /** the current quarter is always the total minus the finished quarters, so the breakdown can never disagree with the score */
  function quarters(g) { if (g.state !== 'in' || !g.period) return; for (const s of ['home', 'away']) { const L = g[s].line = (g[s].line || []).slice(0, g.period), i = g.period - 1; while (L.length < g.period) L.push(0); const q = g[s].score - U.sum(L.slice(0, i)); if (q >= 0) L[i] = q; } }
  /** every player's line counted from the plays themselves */
  function tally(g) {
    if (g._tal?.p === g.plays) return g._tal.T; const T = new Map(), at = (x) => (x?.id ? T.get(x.id) || T.set(x.id, { pts: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, reb: 0, ast: 0, stl: 0, blk: 0 }).get(x.id) : {});
    for (const p of g.plays || []) {
      const x = at(p.a); x.pts += p.pts; if (p.k === 'make' || p.k === 'miss' || p.k === 'block') { x.fga++; if (p.three) x.fg3a++; if (p.k === 'make') { x.fgm++; if (p.three) x.fg3m++; if (p.b) at(p.b).ast++; } if (p.k === 'block') at(p.b).blk++; }
      else if (p.k === 'ft' || p.k === 'ftm') { x.fta++; if (p.k === 'ft') x.ftm++; } else if (p.k === 'reb') x.reb++; else if (p.k === 'to' && p.b) at(p.b).stl++;
    }
    g._tal = { p: g.plays, T }; return T;
  }
  /** the plays often run seconds ahead of the box score and sometimes behind it: show whichever has counted more */
  function credit(g) { const b = STATE.box.get(g.id); if (g.state !== 'in' || !b?.players?.length || !g.plays?.length) return; for (const [id, t] of tally(g)) { const p = b.players.find((x) => x.espnId === id); if (!p) continue; const a = Math.max(0, t.fgm - (p.fgm || 0)), b3 = Math.max(0, t.fg3m - (p.fg3m || 0)); for (const k in t) if (!/^fg3?a$/.test(k) && t[k] > (p[k] || 0)) p[k] = t[k]; p.fga = (p.fga || 0) + a; p.fg3a = (p.fg3a || 0) + b3; } } // attempts come from the box: a missed shot with a foul is not one
  /** the newest play is in the small feed first: show it now, the full list replaces it (and adds the spot) when it catches up */
  function early(g) {
    const lp = g.lastPlay, L = g.plays; if (g.state !== 'in' || !lp?.id || !lp.text || !L?.length || +lp.id <= +L[L.length - 1].id || L.some((p) => p.id === lp.id)) return;
    const side = lp.teamId === String(g.home.id) ? 'home' : lp.teamId === String(g.away.id) ? 'away' : null, o = fin(g, read(g, { id: lp.id, n: 0, per: g.period, clk: g.clockSec ?? 0, hs: g.home.score, as: g.away.score, at: Date.now(), text: lp.text, type: lp.type || '', att: 0, pts: lp.value, ids: lp.who || [], side, c: null })); if (o.k === 'other') return; o.soon = true; store(g, [...L.filter((p) => !(p.soon && (p.pts ? o.pts && p.hs === o.hs && p.as === o.as : true))), o]);
  }

  /** sometimes the box score is first: one player's points are ahead of the play list by exactly one basket, so that basket just happened */
  function fromBox(g) {
    const B = STATE.box.get(g.id)?.players, L = (g.plays || []).filter((p) => !p.soon), z = g.plays?.[g.plays.length - 1]; if (g.state !== 'in' || !B?.length || !L.length || !z) return;
    const dh = g.home.score - z.hs, da = g.away.score - z.as; if ((dh > 0) === (da > 0) || dh < 0 || da < 0 || Math.max(dh, da) > 3 || boxSum(g, 'home') !== g.home.score || boxSum(g, 'away') !== g.away.score) return;
    const s = dh > 0 ? 'home' : 'away', d = Math.max(dh, da), T = new Map(), at = (id) => T.get(id) || T.set(id, { pts: 0, t3: 0, fg: 0, ast: 0 }).get(id); for (const p of g.plays) { if (p.pts && p.a) { const x = at(p.a.id); x.pts += p.pts; if (p.k === 'make') { x.fg++; if (p.three) x.t3++; if (p.b) at(p.b.id).ast++; } } }
    const up = B.filter((p) => p.pts > at(p.espnId).pts); if (up.length !== 1 || up[0].pts - at(up[0].espnId).pts !== d) return; const p = up[0], x = at(p.espnId), fg = p.fgm - x.fg, t3 = p.fg3m - x.t3; if (String(p.teamId) !== String(g[s].id) || (d === 3 ? t3 !== 1 || fg !== 1 : d === 2 ? fg !== 1 || t3 : fg)) return;
    const h = d > 1 ? B.filter((q) => String(q.teamId) === String(g[s].id) && q.espnId !== p.espnId && q.ast - at(q.espnId).ast === 1) : [], W = (q) => ({ id: q.espnId, name: q.name, side: s });
    store(g, [...g.plays, { id: `box:${g.home.score}:${g.away.score}`, n: 0, per: g.period, clk: g.clockSec ?? 0, hs: g.home.score, as: g.away.score, at: Date.now(), raw: '', k: d === 1 ? 'ft' : 'make', a: W(p), b: h.length === 1 ? W(h[0]) : null, three: d === 3, pts: d, side: s, h: d === 1 ? 'Free throw' : d === 3 ? 'Three' : 'Two-point basket', d: h.length === 1 ? `assist ${h[0].name}` : '', p: null, soon: true }]);
  }

  // ---------- the feed race for the open game: whichever source is ahead sets the score, and nothing on screen may disagree with it ----------
  const F = { id: null, sig: '', done: '', at: 0, busy: false, small: false };
  /** scores never step back while a box score from the last 15 seconds supports them */
  function floor(g, hs, as) { const f = g.floor && Date.now() - g.floor.t < 15e3 ? g.floor : null; return f ? [Math.max(hs, f.hs), Math.max(as, f.as)] : [hs, as]; }
  async function poll(g, merge) { // called every second
    if (F.id !== g.id) Object.assign(F, { id: g.id, sig: '', done: '', at: 0 });
    if (!F.small) { F.small = true; ESPN.one(g.id).then((L) => { merge(L); early(g); credit(g); fromBox(g); UI.livePaint(g); }).catch(() => { }).finally(() => { F.small = false; }); }
    const sig = `${g.lastPlay?.id}|${g.home.score}|${g.away.score}|${g.period}|${g.state}`, wait = Date.now() - F.at;
    if (F.busy || (sig === F.done ? wait < 4000 : F.sig === sig && wait < 1900)) return;
    F.sig = sig; F.at = Date.now(); F.busy = true;
    try {
      const s = await ESPN.fresh(g.id, g); if (!s) return; const rec = INTEL.get(g.id); if (rec) { rec.summary = { ...rec.summary, ...s }; rec.sumAt = Date.now(); }
      if (s.live) merge([s.live], true); take(g, s, merge.box); merge.score(g); early(g); credit(g); fromBox(g); UI.livePaint(g); STATE.liveAt = Date.now();
      if (!g.lastPlay?.id || (s.plays.some((p) => p.id === g.lastPlay.id) && boxSum(g, 'home') === g.home.score && boxSum(g, 'away') === g.away.score)) F.done = `${g.lastPlay?.id}|${g.home.score}|${g.away.score}|${g.period}|${g.state}`;
    } catch { } finally { F.busy = false; }
  }
  /** one full summary → box, score floor, plays */
  function take(g, s, setBox) {
    if (s.box?.length) { setBox(g, { players: s.box, at: Date.now() }, 'espn'); const h = boxSum(g, 'home'), a = boxSum(g, 'away'); const hs = Math.max(h, g.home.score), as = Math.max(a, g.away.score); if (g.state === 'in' && hs + as > g.home.score + g.away.score - 1 && hs + as - g.home.score - g.away.score <= 9) g.floor = { hs, as, t: Date.now() }; }
    if (s.plays?.length) fromEspn(g, s.plays);
  }
  return { poll, take, floor, fromEspn, fromNba, read, spot, tally, open, feed, paint, click, step, live, jump, boxSum, quarters, credit, Q, DUR, lead, leadSide };
})();
