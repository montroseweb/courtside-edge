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
    return cap(s.replace(/\bpullup\b/, 'pull-up').replace(/\bfade away\b/, 'fadeaway').replace(/\blayup shot putback\b/, 'putback layup').replace(/^tip$/, 'tip-in').trim());
  }
  /** one play in our words. k: make miss ft ftm block reb to foul sub time review period jump other */
  function read(g, r) {
    const t = r.text.replace(/\s+/g, ' ').trim(), o = { id: r.id, n: r.n, per: r.per, clk: r.clk, hs: r.hs, as: r.as, at: r.at, raw: t, k: 'other', a: null, b: null, h: cap(t), d: '', pts: 0, side: r.side }; let m;
    const W = (n) => who(g, n, r.ids);
    if ((m = t.match(/^(.+?) (makes|misses) (?:(technical) free throw|free throw ?(.*)|(.+?))(?: \((.+?) assists\))?$/))) {
      o.a = W(m[1]); const ok = m[2] === 'makes';
      if (m[5] == null) { o.k = ok ? 'ft' : 'ftm'; o.pts = ok ? 1 : 0; o.h = ok ? 'Free throw' : 'Missed free throw'; o.d = m[3] ? 'Technical' : cap((m[4] || '').replace(/^(flagrant|clear path) /, (x) => x)); return o; }
      o.three = r.att === 3 || /three/.test(m[5]) || r.pts === 3; const D = m[5].match(/^(\d+)-foot/); o.ft = D ? +D[1] : r.c ? Math.round(Math.hypot(r.c.x - 25, r.c.y)) : null;
      o.k = ok ? 'make' : 'miss'; o.pts = ok ? (o.three ? 3 : 2) : 0; o.c = r.c; o.h = (ok ? '' : 'Missed ') + (ok ? shotName(m[5], r.type, o.three) : shotName(m[5], r.type, o.three).toLowerCase()); o.b = m[6] ? W(m[6]) : null; o.sn = shotName(m[5], r.type, o.three).toLowerCase(); o.d = [o.ft >= 3 ? `${o.ft} ft` : '', o.b ? `assist ${o.b.name}` : ''].filter(Boolean).join(' · '); return o;
    }
    if ((m = t.match(/^(.+?) blocks (.+?) ?'s (.+)$/))) { o.k = 'block'; o.b = W(m[1]); o.a = W(m[2]); o.three = /three/.test(m[3]) || r.att === 3; o.c = r.c; o.h = 'Blocked'; const D = m[3].match(/^(\d+)-foot/); o.ft = D ? +D[1] : null; { const z = shotName(m[3], r.type, o.three).toLowerCase(); o.sn = z; o.d = `by ${o.b?.name || 'the defense'}${/^(two-point shot|three)$/.test(z) ? '' : ' · ' + z}`; } o.side = o.a?.side || (r.side === 'home' ? 'away' : 'home'); return o; }
    if ((m = t.match(/^(.+?) (offensive|defensive) (?:team )?rebound$/i))) { o.k = 'reb'; o.off = /off/i.test(m[2]); o.a = W(m[1]); o.c = r.c; o.h = `${cap(m[2].toLowerCase())} rebound`; return o; }
    if ((m = t.match(/^(.*?) ?((?:out of bounds )?(?:bad pass|lost ball)|steps out of bounds|traveling|double dribble|palming|back court|offensive foul|offensive goaltending|(?:5|8|3) second|shot clock)?(?: violation)? ?(turnover|violation)(?: \((.+?) steals\))?$/i)) && !/kicked|lane|delay|defensive goal/i.test(t)) {
      o.k = 'to'; o.a = m[1] ? W(m[1]) : null; o.b = m[4] ? W(m[4]) : null; o.c = r.c; const w = (m[2] || '').toLowerCase().replace(/^out of bounds /, ''); o.h = o.b ? 'Steal' : 'Turnover'; o.d = o.b ? `${o.b.name} strips it · ${w || 'turnover'}` : cap(w); if (o.b) o.d = `${w ? cap(w) : 'Turnover'} by ${o.a?.name || 'the offense'}`; return o;
    }
    if ((m = t.match(/^(.+?) (bad pass|lost ball|[a-z ]+?) \((.+?) steals\)$/))) { o.k = 'to'; o.a = W(m[1]); o.b = W(m[3]); o.c = r.c; o.h = 'Steal'; o.d = `${cap(m[2].toLowerCase())} by ${o.a?.name || 'the offense'}`; return o; }
    if ((m = t.match(/^(.+?) (?:(bad pass|lost ball) )?turnover[ ,(]+(.+?) steals?\)?$/i))) { o.k = 'to'; o.a = W(m[1]); o.b = W(m[3]); o.c = r.c; o.h = 'Steal'; o.d = `${cap((m[2] || 'turnover').toLowerCase())} by ${o.a?.name || 'the offense'}`; return o; } // the live feed's first wording
    if ((m = t.match(/^double technical foul: (.+?) and (.+)$/i))) { o.k = 'foul'; o.a = W(m[1]); o.b = W(m[2]); o.h = 'Double technical foul'; return o; }
    if ((m = t.match(/^(.+?) defensive 3-seconds/i))) { o.k = 'foul'; o.a = W(m[1]); o.h = 'Defensive three seconds technical'; return o; }
    if (/foul|ejected|techfoul/i.test(t) && (m = t.match(/^(.+?) ((?:reach(?:ing)?[- ]in|blocking|shooting|personal take|personal|loose ball|offensive|technical|flagrant|clear path|away from play|transition take)\b.*|ejected)$/i))) { o.k = 'foul'; o.a = W(m[1]); o.off = /^offensive/i.test(m[2]); o.c = r.c; o.h = cap(m[2].replace(/ type (\d)/, ' $1')); return o; }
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
  const TECH = /technical|delay|goaltend|kicked|lane|eject/i;
  /** walk the whole game once: after every play, what the men in it have now, and the fouls their team has in the quarter */
  function store(g, L) { // shots, momentum and the odds history all read the same list
    const T = new Map(), F = {}, at = (x) => { if (!x) return null; const k = x.id || x.name; return T.get(k) || T.set(k, { pts: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, reb: 0, ast: 0, stl: 0, blk: 0, to: 0, pf: 0 }).get(k); };
    for (const o of L) {
      const a = at(o.a), b = at(o.b); o.tot = o.tf = undefined;
      if (a) {
        a.pts += o.pts; if (/^(make|miss|block)$/.test(o.k)) { a.fga++; if (o.three) a.fg3a++; if (o.k === 'make') { a.fgm++; if (o.three) a.fg3m++; if (b) b.ast++; } else if (o.k === 'block' && b) b.blk++; }
        else if (o.k === 'ft' || o.k === 'ftm') { a.fta++; if (o.k === 'ft') a.ftm++; } else if (o.k === 'reb') a.reb++; else if (o.k === 'to') { a.to++; if (b) b.stl++; } else if (o.k === 'foul' && !TECH.test(o.h)) { a.pf++; if (!o.off && o.side) { const k = o.per + o.side; o.tf = F[k] = (F[k] || 0) + 1; } }
        if (o.pts) o.tot = a.pts;
      }
      o.la = a && { ...a }; o.lb = b && { ...b };
    }
    g.plays = L; g.shots = L.map((o, i) => ({ o, i })).filter(({ o }) => o.p && /^(make|miss|block)$/.test(o.k)).map(({ o, i }) => ({ id: o.id, i, x: o.p.x, y: o.p.y, side: o.side, made: o.k === 'make', three: o.three, t: o.at || 0 })); feed(g);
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
  function open(g) { clearTimeout(Q.timer); Object.assign(Q, { g: g.id, L: [], seen: new Set(), cur: null, busy: 0, live: true, fresh: 0, first: null, more: false, score: false }); if (g.plays?.length) feed(g); }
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
  /** the shots up to the play on screen: the court lights the last five of them */
  function lastShots(g, n = 5) { const S = g.shots || []; if (Q.g !== g.id || !g.plays) return S.slice(-n); if (Q._ls?.S !== S || Q._ls.cur !== Q.cur) { const i = g.plays.findIndex((p) => p.id === Q.cur); Q._ls = { S, cur: Q.cur, L: (i < 0 ? S : S.filter((s) => s.i <= i)).slice(-n) }; } return Q._ls.L; }
  const byId = (g, id) => (g.plays || []).find((p) => p.id === id);
  function show(g, p, anim, ms) { Q.cur = p.id; if (anim) UI.courtPlay(g, p, ms || DUR[p.k]); paint(g); }
  function step(g, d) { const L = g.plays || []; if (!L.length) return; let i = L.findIndex((p) => p.id === Q.cur); if (i < 0) i = L.length - 1; clearTimeout(Q.timer); Q.busy = 0; i = U.clamp(i + d, 0, L.length - 1); Q.live = false; show(g, L[i], true); }
  function jump(g, id) { const p = (g.plays || []).find((x) => x.id === id); if (!p) return; clearTimeout(Q.timer); Q.busy = 0; Q.live = false; show(g, p, true); }
  function live(g) { clearTimeout(Q.timer); Q.live = true; Q.busy = 0; const L = g.plays || []; Q.L = []; if (L.length) show(g, L[L.length - 1], true); }

  // ---------- the board over the court, and the play-by-play ----------
  const TAG = { ft: () => ['+1', 'g'], miss: () => ['MISS', 'r'], ftm: () => ['MISS', 'r'], block: () => ['BLOCK', 'v'], reb: () => ['REB', 'b'], to: (p) => (p.b ? ['STEAL', 'v'] : ['TO', 'r']), foul: () => ['FOUL', 'y'], sub: () => ['SUB', 'b'], time: () => ['TIME', 'b'], review: () => ['REVIEW', 'y'], jump: () => ['JUMP', 'b'] };
  const face = (g, x, side) => { const c = side ? U.pairColors(g.away, g.home)[side === 'away' ? 0 : 1] || '456' : '2c5fa8', ini = (x?.name || '').split(' ').map((w) => w[0]).slice(0, 2).join(''); return `<span class="pf" style="--c:#${c}">${x?.id && !NET.isDemo() ? `<img src="https://a.espncdn.com/i/headshots/nba/players/full/${E(x.id)}.png" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('i'),{textContent:'${E(ini)}'}))">` : side && !x ? UI.logoImg(g[side], 'pfl') : `<i>${E(ini || '•')}</i>`}</span>`; };
  const lead = (p) => (p.k === 'to' && p.b ? p.b : p.k === 'block' ? p.b : p.a), leadSide = (p) => ((p.k === 'to' && p.b) || p.k === 'block' ? (p.b?.side || (p.side === 'home' ? 'away' : 'home')) : p.side);
  const when = (p) => `${U.periodShort(p.per)} ${U.fmtClock(p.clk)}`, nth = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  /** “3pt step back shot from 26 ft”: points, the kind of shot when the feed names one, and the distance */
  function shotTxt(p) { const s = (p.sn || '').replace(/ ?three$/, '').replace(/ ?(jump shot|two-point shot|shot)$/, '').trim(), pt = p.three ? '3pt' : '2pt'; return `${pt} ${!s ? 'shot' : /(layup|dunk|hook|heave|roll|tip|tip-in)$/.test(s) ? s : s + ' shot'}${p.ft >= 1 ? ` from ${p.ft} ft` : ''}`; }
  /** the call exactly as the league's feed names it */
  function foulTxt(p) { const h = p.h.toLowerCase(); return /reach/.test(h) ? 'Reach-in foul' : /block/.test(h) ? 'Blocking foul' : /charge/.test(h) ? 'Charge' : /take/.test(h) ? 'Take foul' : /three seconds/.test(h) ? 'Defensive 3 seconds' : /flagrant/.test(h) ? cap(h).replace(/ foul/, ' foul') : p.h; }
  /** the sentence for the log */
  function say(g, p) {
    const n = (x) => `<b>${E(x.name)}</b>`, A = p.a ? n(p.a) : p.side ? `<b>${E(g[p.side].name)}</b>` : '', B = p.b && n(p.b), bare = (s) => E(s.toLowerCase());
    switch (p.k) {
      case 'make': return `${A} made ${E(shotTxt(p))}${B ? ` <i>(Assisted by ${E(p.b.name)})</i>` : ''}`;
      case 'miss': return `${A} missed ${E(shotTxt(p))}`;
      case 'block': return `${A} missed ${E(shotTxt(p))} <i>(Blocked by ${E(p.b?.name || 'the defense')})</i>`;
      case 'ft': case 'ftm': return `${A} ${p.k === 'ft' ? 'made' : 'missed'} ${/technical/i.test(p.d) ? 'technical free throw' : `free throw${/\d of \d/.test(p.d) ? ' ' + p.d.match(/\d of \d/)[0] : ''}`}`;
      case 'reb': return `${A} ${p.a ? 'grabbed' : 'get'} ${p.off ? 'an offensive' : 'a defensive'} rebound`;
      case 'to': { const w = (p.raw.match(/bad pass|lost ball|travel|double dribble|out of bounds|shot clock|offensive foul|back ?court|palming|\d second|goaltend/i) || [''])[0].toLowerCase(), t = { 'bad pass': 'threw a bad pass', 'lost ball': 'lost the ball', travel: 'traveled', 'double dribble': 'double dribbled', 'out of bounds': 'stepped out of bounds', 'shot clock': 'ran out the shot clock', 'offensive foul': 'turned it over on an offensive foul', backcourt: 'committed a backcourt violation', 'back court': 'committed a backcourt violation', palming: 'was called for palming', goaltend: 'was called for offensive goaltending' }[w]; return `${A || 'The offense'} ${t || (/second/.test(w) ? `was called for ${w}s` : 'turned it over')}${B ? ` <i>(Stolen by ${E(p.b.name)})</i>` : ''}`; }
      case 'foul': return /eject/i.test(p.h) ? `${A} was ejected` : /double technical/i.test(p.h) ? `Double technical on ${A} and ${B}` : `${E(foulTxt(p))}${A ? ` on ${A}` : ''}`;
      case 'sub': return `${A} checked in for ${B || 'a teammate'}`;
      case 'time': return `Timeout${p.d ? ` by <b>${E(p.d)}</b>` : ''}`;
      case 'review': return `${E(p.h)}${p.d ? `: <b>${E(p.d.replace(' · ', ', '))}</b>` : ''}`;
      case 'jump': return `${A} won the jump ball`;
      case 'period': return `<b>${E(p.h)}</b>`;
      default: return E(p.h);
    }
  }
  // five team fouls in a quarter (four in overtime) send the other team to the line
  const bon = (p) => (p.per > 4 ? 4 : 5), opp = (g, p) => g[p.side === 'home' ? 'away' : 'home'];
  /** what the play did to each man's line */
  function effect(g, p) {
    const l = p.la, m = p.lb, o = [], a = p.a && LASTN(p.a.name), b = p.b && LASTN(p.b.name), fg = (x) => `${x.fgm}/${x.fga} FG`, t3 = (x) => (p.three ? `, ${x.fg3m}/${x.fg3a} 3PT` : '');
    if (l) {
      if (p.k === 'make') o.push(['', `${l.pts} PTS`, `${fg(l)}${t3(l)}`]); else if (p.k === 'miss' || p.k === 'block') o.push(['', '', `${fg(l)}${t3(l)}`]); else if (p.k === 'ft' || p.k === 'ftm') o.push(['', `${l.pts} PTS`, `${l.ftm}/${l.fta} FT`]);
      else if (p.k === 'reb') o.push(['', `${l.reb} REB`, '']); else if (p.k === 'to') o.push(['', `${l.to} TO`, '']); else if (p.k === 'foul' && !TECH.test(p.h)) o.push(['', `${nth(l.pf)} foul`, l.pf >= 6 ? 'fouled out' : '']); else if (p.k === 'sub') o.push(['', `${l.pts} PTS`, `${l.reb} REB, ${l.ast} AST${l.pf > 2 ? `, ${l.pf} PF` : ''}`]);
    }
    if (m) { if (p.k === 'make') o.push([b, `${m.ast} AST`, '']); else if (p.k === 'block') o.push([b, `${m.blk} BLK`, '']); else if (p.k === 'to') o.push([b, `${m.stl} STL`, '']); else if (p.k === 'sub') o.push([`${b} out`, `${m.pts} PTS`, `${m.reb} REB, ${m.ast} AST${m.pf > 2 ? `, ${m.pf} PF` : ''}`]); }
    if (p.tf) o.push([g[p.side].abbr, `${p.tf} team foul${p.tf > 1 ? 's' : ''}`, p.tf >= bon(p) ? `${opp(g, p).abbr} in the bonus` : '']);
    return o;
  }
  const effHTML = (g, p) => effect(g, p).map(([n, v, d]) => `<span>${[E(n), v && `<b>${E(v)}</b>`, E(d)].filter(Boolean).join(' ')}</span>`).join('');

  /** the board: what just happened, or why play is stopped. Substitutions never hide the reason for a stoppage. */
  function board(g) {
    const L = g.plays || [], live = g.state === 'in', T = (lamp, c, t, s = '', pt = '') => ({ lamp, c, t, s, pt });
    if (g.state === 'pre') { const ms = g.date - Date.now(); return T('PREGAME', 'b', ms > 0 ? `TIP-OFF ${ms < 60 * 60e3 ? 'IN ' + U.countdown(ms) : U.localTime(g.date)}` : 'WAITING FOR TIP-OFF', g.venue?.name || ''); }
    let i = L.findIndex((p) => p.id === Q.cur); if (i < 0) i = L.length - 1; const back = !Q.live || !live;
    if (g.state === 'post' && (Q.live || i === L.length - 1)) { const w = g.home.score > g.away.score ? 'home' : 'away'; return T('FINAL', 'b', `${g[w].name.toUpperCase()} WIN`, `${g.away.abbr} ${g.away.score}, ${g.home.abbr} ${g.home.score}`); }
    if (i < 0) return T('LIVE', 'g', 'WAITING FOR THE FIRST PLAY');
    let subs = 0; const echo = (x) => x.k === 'to' && /offensive foul/i.test(x.raw || '') && !x.b; while (!back && i > 0 && (L[i].k === 'sub' || echo(L[i]))) { if (L[i].k === 'sub') subs++; i--; } const p = L[i];
    if (!back && /HALFTIME/.test(g.statusName)) return T('STOPPED', 'y', 'HALFTIME', `${g.away.abbr} ${g.away.score}, ${g.home.abbr} ${g.home.score}`);
    const stop = /^(time|review|period|foul)$/.test(p.k) || (p.k === 'to' && !p.b), line = /^ftm?$/.test(p.k) && /(\d) of (\d)/.test(p.d) && RegExp.$1 !== RegExp.$2, lamp = back ? ['REPLAY ' + when(p), 'b'] : stop ? [`PLAY STOPPED${p.tf ? ` · ${p.tf >= bon(p) ? `${opp(g, p).abbr} IN THE BONUS` : `${g[p.side].abbr} ${p.tf} TEAM FOUL${p.tf > 1 ? 'S' : ''}`}` : ''}`, 'y'] : line ? ['AT THE LINE', 'y'] : ['LIVE', 'g'], nm = p.a?.name || (p.side ? g[p.side].name : ''), ln = p.la, S = (...x) => { const j = (L) => L.filter(Boolean).join(' · '), L = [...x, subs ? `${subs} sub${subs > 1 ? 's' : ''}` : '']; return j(L).length > 36 && p.a ? j(L.map((t) => String(t || '').replace(p.a.name, LASTN(p.a.name)))) : j(L); }, sn = p.sn || '', kind = /dunk/.test(sn) ? 'DUNK' : /layup|finger roll/.test(sn) ? 'LAYUP' : /hook/.test(sn) ? 'HOOK SHOT' : p.three ? '3-POINTER' : /shot/.test(sn) ? 'JUMPER' : '2-POINTER';
    const o = (t, s, pt) => T(...lamp, t, s, pt);
    switch (p.k) {
      case 'make': return o(kind, S(nm, p.ft >= 4 ? `${p.ft} ft` : '', p.b ? `assist ${LASTN(p.b.name)}` : ''), '+' + p.pts);
      case 'miss': return o(p.three ? 'MISSED 3' : `MISSED ${kind === '2-POINTER' ? 'SHOT' : kind}`, S(nm, p.ft >= 4 ? `${p.ft} ft` : ''));
      case 'block': return o('BLOCKED', S(`by ${p.b?.name || 'the defense'}`, p.a ? `on ${LASTN(p.a.name)}` : ''));
      case 'ft': case 'ftm': return o(p.k === 'ft' ? 'FREE THROW' : 'MISSED FREE THROW', S(nm, (p.d.match(/\d of \d/) || [''])[0], ln ? `${ln.pts} PTS` : ''), p.k === 'ft' ? '+1' : '');
      case 'reb': return o(p.off ? 'OFFENSIVE BOARD' : 'REBOUND', S(nm, ln ? `${ln.reb} REB` : ''));
      case 'to': return p.b ? o('STEAL', S(p.b.name, p.a ? `from ${LASTN(p.a.name)}` : '')) : o('TURNOVER', S(nm, p.d));
      case 'foul': return o(foulTxt(p).toUpperCase(), S(nm ? (/eject/i.test(p.h) ? nm : `on ${p.b ? `${LASTN(nm)} and ${LASTN(p.b.name)}` : nm}`) : '', ln && !TECH.test(p.h) ? `${nth(ln.pf)} foul` : ''));
      case 'time': return o('TIMEOUT', S(p.d ? `by ${p.d}` : ''));
      case 'review': return o(/coach/i.test(p.h) ? 'COACH’S CHALLENGE' : /overturn/i.test(p.d) ? 'CALL OVERTURNED' : /support|stand|confirm/i.test(p.d) ? 'CALL STANDS' : 'UNDER REVIEW', S(...p.d.split(' · ')));
      case 'sub': return o('SUBSTITUTION', S(nm, p.b ? `in for ${LASTN(p.b.name)}` : ''));
      case 'jump': return o('JUMP BALL', S(nm ? `${nm} wins it` : '', p.d));
      case 'period': return o(p.h.toUpperCase(), S(p.d));
      default: return o('LATEST PLAY', p.h);
    }
  }
  function boardHTML(g) { const b = board(g), len = b.t.length; return `<span class="jb-l ${b.c}"><i></i>${E(b.lamp)}</span><b class="jb-t${len > 21 ? ' xs' : len > 13 ? ' s' : ''}">${E(b.t)}${b.pt ? ` <em>${b.pt}</em>` : ''}</b><small class="jb-s">${E(b.s) || '&nbsp;'}</small>`; }
  /** the replay bar */
  function cardHTML(g) {
    const L = g.plays || [], i = L.findIndex((p) => p.id === Q.cur), p = L[i]; if (!p) return ''; const end = i === L.length - 1;
    return `<div class="ptb"><button class="pbk" data-pl="-1" aria-label="Previous play"${i <= 0 ? ' disabled' : ''}><svg viewBox="0 0 24 24"><path d="M6 5h2.6v14H6zM20 5v14L9.6 12z"/></svg></button><button class="porb" data-pl="0" aria-label="Replay this play"><svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12z"/></svg></button><button class="pbk" data-pl="1" aria-label="Next play"${end ? ' disabled' : ''}><svg viewBox="0 0 24 24"><path d="M15.4 5H18v14h-2.6zM4 5v14l10.4-7z"/></svg></button>
        <span class="lgd"><span><i class="m"></i>Made</span><span><i class="x"></i>Missed</span><small>Last 5 shots</small></span>${g.state === 'in' ? `<button class="plv${Q.live ? ' on' : ''}" data-pl="live"><i></i>LIVE</button>` : `<span class="ptm">${when(p)}</span>`}</div>`;
  }
  const set = (el, h) => UI.morph(el, h);
  // ---------- the log: newest on top, ten at a time, back to the opening tip ----------
  const STEP = 10;
  function rowHTML(g, p, fresh) {
    if (p.k === 'period') return `<span class="pl-b">${E(p.h)}<b>${p.as ?? 0}–${p.hs ?? 0}</b></span>`; const s = leadSide(p), [tg, tc] = TAG[p.k]?.(p) || ['', ''], age = p.at ? Math.max(0, Date.now() - p.at) : null, ef = effHTML(g, p);
    return `<span class="pl-w"><b>${U.fmtClock(p.clk)}</b><small>${U.periodShort(p.per)}</small></span>${face(g, lead(p), s)}<span class="pl-m"><span>${say(g, p)}</span>${ef ? `<small>${ef}</small>` : ''}</span><span class="pl-r">${p.pts ? `<em class="tg g">+${p.pts}</em><b>${p.as}–${p.hs}</b>` : tg ? `<em class="tg ${tc}">${tg}</em>` : ''}${fresh && age != null && age < 60 * 60e3 ? `<small>${age < 8e3 ? 'now' : age < 60e3 ? Math.round(age / 1e3) + 's ago' : Math.round(age / 6e4) + 'm ago'}</small>` : ''}</span>`;
  }
  function logPaint(g) {
    const box = document.getElementById('fPlog'); if (!box) return; const A = (g.plays || []).filter((p) => !Q.score || p.pts), sig = `${A.length}|${A[A.length - 1]?.id}|${people(g).sig}|${Q.cur}|${Q.score}|${Q.first}|${g.state === 'in' ? Math.floor(Date.now() / 4000) : 0}`;
    if (box._src === g.plays && box._sig === sig) return; const top = box.scrollTop < 8, kids = box._k || (box._k = new Map()), first = !kids.size;
    if (Q.first == null || (top && !Q.more)) Q.first = Math.max(0, A.length - STEP); const R = A.slice(Q.first).reverse(), keep = new Set(R.map((p) => p.id)), h0 = box.scrollHeight, y0 = box.scrollTop; box._src = g.plays; box._sig = sig;
    for (const [id, el] of kids) if (!keep.has(id)) { el.remove(); kids.delete(id); }
    R.forEach((p, i) => {
      let el = kids.get(p.id); if (!el) { el = document.createElement('button'); el.dataset.plid = p.id; kids.set(p.id, el); if (!first && i < 4) el._new = Date.now(); }
      const pr = p.k === 'period', cls = `${pr ? 'pl per' : 'pl'}${p.pts ? ' hit' : ''}${p.id === Q.cur ? ' on' : ''}${Date.now() - (el._new || 0) < 2500 ? ' new' : ''}`; if (el.className !== cls) el.className = cls;
      if (!el._c) { el._c = 1; el.style.setProperty('--c', '#' + (U.pairColors(g.away, g.home)[leadSide(p) === 'away' ? 0 : 1] || '456')); }
      const h = rowHTML(g, p, i < STEP); if (el._t !== h) UI.morph(el, el._t = h); if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
    });
    let m = box._m; if (!m) { m = box._m = document.createElement('div'); m.className = 'pl-more'; } const n = Q.first, mh = !A.length ? `<small>${g.state === 'pre' ? 'Plays start here at tip-off.' : 'Loading the plays…'}</small>` : n ? `<button class="gel" data-plm>Load ${Math.min(STEP, n)} more</button><small>${n} earlier</small>` : '<small>That is the opening tip.</small>'; if (m._h !== mh) UI.morph(m, mh); if (box.lastElementChild !== m) box.appendChild(m);
    if (!top && !first && !Q.keepY) box.scrollTop = y0 + box.scrollHeight - h0; Q.keepY = false; // someone reading older plays is never pushed around
  }
  function paint(g) {
    if (Q.g !== g.id || typeof document === 'undefined') return; set(document.getElementById('fJumbo'), boardHTML(g)); set(document.getElementById('fPc'), cardHTML(g)); const d = document.getElementById('fPbpBox'); if (!d) return; d.hidden = g.state === 'pre'; const n = document.getElementById('fPbpN'), t = `${(g.plays || []).length} plays`; if (n && n.textContent !== t) n.textContent = t; const s = document.getElementById('fPbpS'); if (s) s.classList.toggle('on', !!Q.score); logPaint(g);
  }
  function click(e, g) {
    let b; if ((b = e.target.closest('[data-pl]'))) { if (b.dataset.pl === 'live') live(g); else step(g, +b.dataset.pl); return true; }
    if (e.target.closest('[data-plm]')) { Q.more = true; Q.keepY = true; Q.first = Math.max(0, (Q.first || 0) - STEP); paint(g); return true; }
    if (e.target.closest('[data-pls]')) { Q.score = !Q.score; Q.first = null; Q.more = false; const x = document.getElementById('fPlog'); if (x) x.scrollTop = 0; paint(g); return true; } if ((b = e.target.closest('[data-plid], [data-pj]'))) { jump(g, b.dataset.plid || b.dataset.pj); document.querySelector('.fhero .aero')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return true; }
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
  return { byId, lastShots, say, effect, board, poll, take, floor, fromEspn, fromNba, read, spot, tally, open, feed, paint, click, step, live, jump, boxSum, quarters, credit, Q, DUR, lead, leadSide };
})();
