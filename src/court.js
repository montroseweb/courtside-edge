/* ============================================================
   court.js — the arena on canvas. The floor (wood, paint, lines,
   logo) is drawn flat once, then projected through a sideline
   camera with stands, lights and baskets, and cached; each frame
   adds the real shots and the play being shown. Away team attacks the LEFT rim, home the
   RIGHT rim (matching the scoreboard layout).
   ============================================================ */

const COURT = (() => {
  const FT_W = 102, FT_H = 58, AP = 4;     // court 94×50 plus 4ft apron
  const RIM = '#ff6a13';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const instances = new Set();
  const logoCache = new Map();
  const staticCache = new Map();
  let raf = 0, frame = 0;

  function loadLogo(url) {
    if (!url) return null;
    if (logoCache.has(url)) return logoCache.get(url);
    const o = { img: new Image(), ok: false, cbs: [] };
    o.img.onload = () => { o.ok = true; o.cbs.forEach((f) => f()); };
    o.img.onerror = () => { o.ok = false; };
    o.img.src = url;
    logoCache.set(url, o);
    return o;
  }

  const WOOD = { maple: '#e9c690', honey: '#ddaa69', amber: '#cf9152', dark: '#a86f3c', parquet: '#c98d52', herring: '#cbc1ae' };

  function woodLayer(ctx, x, y, w, h, k, prof, seed) {
    const R = U.rng(seed);
    const base = WOOD[prof.wood] || WOOD.maple;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = base; ctx.fillRect(x, y, w, h);
    if (prof.wood === 'parquet') {
      const sq = 5 * k;
      for (let i = 0; i * sq < w + sq; i++) for (let j = 0; j * sq < h + sq; j++) {
        const horiz = (i + j) % 2 === 0;
        const tone = horiz ? 0.06 : -0.08;
        ctx.fillStyle = U.shade(base, tone + (R() - 0.5) * 0.05);
        ctx.fillRect(x + i * sq, y + j * sq, sq, sq);
        ctx.strokeStyle = 'rgba(70,40,15,0.22)'; ctx.lineWidth = Math.max(0.6, k * 0.05);
        for (let s = 1; s < 5; s++) {
          ctx.beginPath();
          if (horiz) { ctx.moveTo(x + i * sq, y + j * sq + s * sq / 5); ctx.lineTo(x + (i + 1) * sq, y + j * sq + s * sq / 5); }
          else { ctx.moveTo(x + i * sq + s * sq / 5, y + j * sq); ctx.lineTo(x + i * sq + s * sq / 5, y + (j + 1) * sq); }
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(60,30,10,0.35)'; ctx.strokeRect(x + i * sq, y + j * sq, sq, sq);
      }
    } else if (prof.wood === 'herring') {
      const pw = 1.2 * k, pl = 4.5 * k;
      ctx.lineWidth = Math.max(0.5, k * 0.05);
      for (let i = -2; i * pw < w + pl * 2; i++) for (let j = -2; j * pl < h + pl; j++) {
        const cx = x + i * pw * 2, cy = y + j * pl + (i % 2) * pl / 2;
        ctx.fillStyle = U.shade(base, (R() - 0.5) * 0.09);
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.PI / 4); ctx.fillRect(0, 0, pl, pw); ctx.strokeStyle = 'rgba(60,50,40,0.25)'; ctx.strokeRect(0, 0, pl, pw); ctx.restore();
        ctx.fillStyle = U.shade(base, (R() - 0.5) * 0.09 - 0.03);
        ctx.save(); ctx.translate(cx + pw * 1.4, cy); ctx.rotate(-Math.PI / 4 + Math.PI / 2); ctx.fillRect(0, 0, pl, pw); ctx.strokeStyle = 'rgba(60,50,40,0.25)'; ctx.strokeRect(0, 0, pl, pw); ctx.restore();
      }
    } else {
      const ph = Math.max(2, 0.75 * k);
      for (let yy = y, row = 0; yy < y + h; yy += ph, row++) {
        let xx = x - R() * 10 * k;
        while (xx < x + w) {
          const len = (6 + R() * 10) * k;
          ctx.fillStyle = U.shade(base, (R() - 0.5) * 0.11);
          ctx.fillRect(xx, yy, len, ph);
          ctx.fillStyle = 'rgba(80,45,15,0.28)';
          ctx.fillRect(xx + len - 0.6, yy, 0.8, ph);
          xx += len;
        }
        ctx.fillStyle = 'rgba(90,50,20,0.20)'; ctx.fillRect(x, yy, w, Math.max(0.5, k * 0.04));
      }
      // grain streaks
      ctx.globalAlpha = 0.07;
      for (let i = 0; i < 260; i++) {
        ctx.strokeStyle = R() > 0.5 ? '#5a3311' : '#fff3df';
        ctx.lineWidth = 0.6;
        const gx = x + R() * w, gy = y + R() * h, gl = (2 + R() * 9) * k;
        ctx.beginPath(); ctx.moveTo(gx, gy); ctx.bezierCurveTo(gx + gl * 0.3, gy + (R() - 0.5) * 2, gx + gl * 0.7, gy + (R() - 0.5) * 2, gx + gl, gy); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // varnish
    const gl = ctx.createLinearGradient(x, y, x, y + h);
    gl.addColorStop(0, 'rgba(255,255,255,0.20)'); gl.addColorStop(0.45, 'rgba(255,255,255,0.04)'); gl.addColorStop(0.5, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(0,0,0,0.10)');
    ctx.fillStyle = gl; ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  function buildFloor(W, H, dpr, game) {
    const home = game.home, prof = home.meta?.court || TEAMS.byCode[home.code]?.court || { wood: 'maple', paint: '#' + home.color, apron: U.shade('#' + home.color, -0.4), line: '#fff', accent: '#' + home.alt };
    const logo = NET.isDemo() ? null : loadLogo(home.logo);
    const key = `${home.code}:${W}:${H}:${dpr}:${logo?.ok ? 1 : 0}`;
    if (staticCache.has(key)) return staticCache.get(key);
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const c = cv.getContext('2d');
    c.scale(dpr, dpr);
    const k = W / FT_W;
    const X = (ft) => (AP + ft) * k, Y = (ft) => (AP + ft) * k;
    // apron
    const ap = c.createLinearGradient(0, 0, 0, H);
    ap.addColorStop(0, U.shade(prof.apron, 0.12)); ap.addColorStop(1, U.shade(prof.apron, -0.25));
    c.fillStyle = ap; c.fillRect(0, 0, W, H);
    if (prof.pinstripes) { c.strokeStyle = 'rgba(255,255,255,0.10)'; c.lineWidth = 1; for (let x = 0; x < W; x += k * 1.6) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); } }
    if (prof.honeycomb) {
      c.strokeStyle = 'rgba(255,255,255,0.08)'; c.lineWidth = 1; const r = k * 1.3;
      for (let yy = 0, row = 0; yy < H + r; yy += r * 1.5, row++) for (let xx = (row % 2) * r * 0.87; xx < W + r; xx += r * 1.74) {
        c.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; c.lineTo(xx + r * Math.cos(a), yy + r * Math.sin(a)); } c.closePath(); c.stroke();
      }
    }
    // wood
    woodLayer(c, X(0), Y(0), 94 * k, 50 * k, k, prof, U.hash(home.code));
    // arc stain
    const lw = Math.max(1, k * 0.2);
    const threePath = (end) => {
      const bx = end ? 94 - 5.25 : 5.25, dir = end ? -1 : 1;
      const ang = Math.asin(22 / 23.75);
      c.beginPath();
      c.moveTo(X(end ? 94 : 0), Y(3));
      c.lineTo(X(bx + dir * 23.75 * Math.cos(ang)), Y(3));
      if (!end) c.arc(X(bx), Y(25), 23.75 * k, -ang, ang, false);
      else c.arc(X(bx), Y(25), 23.75 * k, Math.PI + ang, Math.PI - ang, true);
      c.lineTo(X(end ? 94 : 0), Y(47));
    };
    if (prof.stain) for (const e of [0, 1]) { threePath(e); c.closePath(); c.fillStyle = prof.stain; c.fill(); }
    if (prof.sunburst) {
      c.save(); c.translate(X(47), Y(25)); c.globalAlpha = 0.10; c.fillStyle = prof.accent;
      for (let i = 0; i < 16; i++) { c.rotate(Math.PI / 8); c.beginPath(); c.moveTo(0, 0); c.lineTo(30 * k, -2.5 * k); c.lineTo(30 * k, 2.5 * k); c.closePath(); c.fill(); }
      c.restore();
    }
    // paint
    const paintGrad = (x0, x1) => { const gp = c.createLinearGradient(0, Y(17), 0, Y(33)); gp.addColorStop(0, U.shade(prof.paint, 0.12)); gp.addColorStop(0.5, prof.paint); gp.addColorStop(1, U.shade(prof.paint, -0.15)); return gp; };
    c.fillStyle = paintGrad(); c.fillRect(X(0), Y(17), 19 * k, 16 * k); c.fillRect(X(94 - 19), Y(17), 19 * k, 16 * k);
    if (prof.mountains) {
      c.save(); c.globalAlpha = 0.18; c.fillStyle = '#ffffff';
      for (const e of [0, 1]) {
        const x0 = e ? X(94 - 19) : X(0);
        c.beginPath(); c.moveTo(x0, Y(33)); c.lineTo(x0 + 4 * k, Y(27)); c.lineTo(x0 + 7 * k, Y(30)); c.lineTo(x0 + 11 * k, Y(24)); c.lineTo(x0 + 15 * k, Y(29)); c.lineTo(x0 + 19 * k, Y(26)); c.lineTo(x0 + 19 * k, Y(33)); c.closePath(); c.fill();
      }
      c.restore();
    }
    // center circle fill
    c.beginPath(); c.arc(X(47), Y(25), 6 * k, 0, Math.PI * 2); c.fillStyle = U.rgba(prof.paint.replace('#', ''), 0.85); c.fill();
    // lines
    c.strokeStyle = prof.line; c.lineWidth = lw; c.lineCap = 'butt';
    c.strokeRect(X(0), Y(0), 94 * k, 50 * k);
    c.beginPath(); c.moveTo(X(47), Y(0)); c.lineTo(X(47), Y(50)); c.stroke();
    c.beginPath(); c.arc(X(47), Y(25), 6 * k, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(X(47), Y(25), 2 * k, 0, Math.PI * 2); c.stroke();
    for (const e of [0, 1]) {
      const bx = e ? 94 - 5.25 : 5.25, kx = e ? 94 - 19 : 19, dir = e ? -1 : 1;
      c.strokeRect(X(e ? 94 - 19 : 0), Y(17), 19 * k, 16 * k);
      // FT circle: outer half solid, inner half dashed
      c.beginPath(); c.arc(X(kx), Y(25), 6 * k, e ? Math.PI / 2 : -Math.PI / 2, e ? Math.PI * 1.5 : Math.PI / 2, !!e); c.stroke();
      c.save(); c.setLineDash([k * 1.2, k * 1.0]); c.beginPath(); c.arc(X(kx), Y(25), 6 * k, e ? -Math.PI / 2 : Math.PI / 2, e ? Math.PI / 2 : Math.PI * 1.5, !!e); c.stroke(); c.restore();
      // restricted area
      c.beginPath(); c.arc(X(bx), Y(25), 4 * k, e ? Math.PI / 2 : -Math.PI / 2, e ? Math.PI * 1.5 : Math.PI / 2, !!e); c.stroke();
      // 3pt
      c.strokeStyle = prof.accent && prof.accent !== prof.paint ? prof.line : prof.line;
      threePath(e); c.stroke();
      // hash marks
      for (const h of [7, 8, 11, 14]) { c.beginPath(); c.moveTo(X(e ? 94 - h : h), Y(17)); c.lineTo(X(e ? 94 - h : h), Y(16.4)); c.moveTo(X(e ? 94 - h : h), Y(33)); c.lineTo(X(e ? 94 - h : h), Y(33.6)); c.stroke(); }
      // backboard + rim
      c.save(); c.lineWidth = Math.max(2, k * 0.45); c.strokeStyle = 'rgba(255,255,255,0.95)';
      c.beginPath(); c.moveTo(X(e ? 90 : 4), Y(22)); c.lineTo(X(e ? 90 : 4), Y(28)); c.stroke(); c.restore();
      c.beginPath(); c.arc(X(bx), Y(25), 0.75 * k, 0, Math.PI * 2); c.strokeStyle = RIM; c.lineWidth = Math.max(1.4, k * 0.25); c.stroke();
      c.strokeStyle = prof.line; c.lineWidth = lw;
    }
    // accent pinline inside boundary
    c.strokeStyle = prof.accent; c.globalAlpha = 0.85; c.lineWidth = Math.max(1, k * 0.25);
    c.strokeRect(X(0) - k * 0.9, Y(0) - k * 0.9, 94 * k + k * 1.8, 50 * k + k * 1.8); c.globalAlpha = 1;
    // apron words
    c.fillStyle = 'rgba(255,255,255,0.88)'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const fs = Math.max(7, k * 2.3);
    c.font = `700 ${fs}px Teko, "Arial Narrow", sans-serif`;
    const spaced = (s) => s.toUpperCase().split('').join(String.fromCharCode(8202));
    c.fillText(spaced(home.city || ''), W / 2, k * AP / 2 + 0.5);
    c.fillText(spaced(home.name || ''), W / 2, H - k * AP / 2 + 0.5);
    // center logo
    const cr = 5.2 * k;
    c.save(); c.beginPath(); c.arc(X(47), Y(25), cr, 0, Math.PI * 2); c.clip();
    if (logo?.ok) {
      c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(X(47) - cr, Y(25) - cr, cr * 2, cr * 2);
      const s = cr * 1.7; c.drawImage(logo.img, X(47) - s / 2, Y(25) - s / 2, s, s);
    } else {
      const gr = c.createRadialGradient(X(47), Y(25) - cr * 0.4, cr * 0.1, X(47), Y(25), cr);
      gr.addColorStop(0, U.shade('#' + home.color, 0.25)); gr.addColorStop(1, U.shade('#' + home.color, -0.3));
      c.fillStyle = gr; c.fillRect(X(47) - cr, Y(25) - cr, cr * 2, cr * 2);
      c.fillStyle = '#ffffff'; c.textAlign = 'center';
      let fsz = cr * 1.05; c.font = `700 ${fsz}px Teko, "Arial Narrow", sans-serif`;
      const tw = c.measureText(home.abbr).width; if (tw > cr * 1.5) { fsz *= (cr * 1.5) / tw; c.font = `700 ${fsz}px Teko, "Arial Narrow", sans-serif`; }
      c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 3; c.fillText(home.abbr, X(47), Y(25) + cr * 0.08); c.shadowBlur = 0;
    }
    c.restore();
    c.beginPath(); c.arc(X(47), Y(25), cr, 0, Math.PI * 2); c.strokeStyle = '#' + (home.alt && U.lum(home.alt) > 0.12 ? home.alt : 'ffffff'); c.lineWidth = Math.max(1.2, k * 0.35); c.stroke();
    const out = { cv, k, X, Y };
    staticCache.set(key, out);
    if (staticCache.size > 60) staticCache.delete(staticCache.keys().next().value);
    if (logo && !logo.ok) logo.cbs.push(() => { for (const i of instances) if (i.game?.home?.logo === home.logo) i.dirty = true; });
    return out;
  }

  // league feed coordinates → our court (away attacks left, home right)
  function mapShot(side, s) {
    let x = s.x * 0.94, y = s.y * 0.5; // league feed: percent of the full court; both halves are drawn on the shooter's end
    if (x > 47) { x = 94 - x; y = 50 - y; }
    if (side === 'home') { x = 94 - x; y = 50 - y; }
    return { x, y };
  }

  // ---------- the arena: the flat floor above, seen from the sideline seats, under lights and behind glass ----------
  const DN = 184, FAR = 58, scenes = new Map();
  /** camera for a canvas size: court feet (x along the floor, y toward us, z up) → screen */
  function camera(W, H, big) {
    const F = W * DN / FT_W, ext = big ? W * 0.462 : H * 0.765, HC = ext / (F * (1 / DN - 1 / (DN + FAR))), yh = H * (big ? 0.966 : 0.992) - F * HC / DN, sc = (y) => F / (DN + 54 - y);
    return { sc, P: (x, y, z = 0) => { const s = sc(y); return { x: W / 2 + (x - 47) * s, y: yh + (HC - z) * s, s }; }, row: (sy) => 54 - (F * HC / (sy - yh) - DN), top: yh + HC * F / (DN + FAR), tilt: (y) => HC / (DN + 54 - y) };
  }
  function buildScene(W, H, dpr, game, big) {
    const home = game.home, logo = NET.isDemo() ? null : loadLogo(home.logo), key = `${home.code}:${W}:${H}:${dpr}:${logo?.ok ? 1 : 0}:${game.away.code}`; if (scenes.has(key)) return scenes.get(key);
    const cam = camera(W, H, big), { P } = cam, fl = buildFloor(W, Math.round(W * FT_H / FT_W), Math.min(3, dpr * 1.15), game), cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const c = cv.getContext('2d'); c.scale(dpr, dpr); const k = W / FT_W, R = U.rng(U.hash(home.code + 'crowd')), [ac, hc] = U.pairColors(game.away, game.home), top = cam.top;
    // the bowl: dark stands, rows of people, camera sparkles
    let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#01040c'); g.addColorStop(0.2, '#0b1c3d'); g.addColorStop(1, '#04091a'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    const rows = big ? 13 : 6, tones = ['#6f88b5', '#4c6596', '#93a5c8', '#364b78', '#b69a86', '#8a6d5c', U.shade('#' + hc, 0.15), '#' + hc];
    for (let r = 0; r < rows; r++) { const y = top * (0.12 + 0.74 * r / rows), sz = k * (0.62 + 0.4 * r / rows); for (let x = -2; x < W + 2; x += sz * 1.55) { c.globalAlpha = 0.2 + 0.5 * (r + 1) / rows * R(); c.fillStyle = tones[R() * tones.length | 0]; c.beginPath(); c.arc(x + R() * sz * 0.6, y + R() * sz * 0.5, sz * 0.52, 0, 7); c.fill(); c.globalAlpha *= 0.7; c.fillRect(x - sz * 0.45, y + sz * 0.55, sz * 1.1, sz * 0.9); } } c.globalAlpha = 1;
    if (big) for (const e of [0, 1]) { // the seats along both ends, right down to the floor
      const A0 = P(-4, -4), D0 = P(-4, 54); for (let y = top; y < H * 0.95; y += k * 1.5) { const f = (y - A0.y) / (D0.y - A0.y), edge = A0.x + (D0.x - A0.x) * f - k * 3.2, sz = k * (0.85 + f * 0.75); for (let x = edge; x > -sz; x -= sz * 1.5) { const X = e ? W - x : x; c.globalAlpha = 0.22 + 0.5 * R(); c.fillStyle = tones[R() * tones.length | 0]; c.beginPath(); c.arc(X, y + R() * sz * 0.4, sz * 0.5, 0, 7); c.fill(); c.globalAlpha *= 0.65; c.fillRect(X - sz * 0.6, y + sz * 0.5, sz * 1.2, sz * 0.9); } } c.globalAlpha = 1;
    }
    // light rig
    c.save(); c.globalCompositeOperation = 'lighter'; for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) { const x = W * fx, rr = W * 0.12; g = c.createRadialGradient(x, 0, 0, x, 0, rr); g.addColorStop(0, 'rgba(225,240,255,0.75)'); g.addColorStop(0.16, 'rgba(140,195,255,0.3)'); g.addColorStop(1, 'rgba(90,160,255,0)'); c.fillStyle = g; c.fillRect(x - rr, 0, rr * 2, rr); g = c.createLinearGradient(0, 0, 0, H * 0.8); g.addColorStop(0, 'rgba(170,215,255,0.13)'); g.addColorStop(1, 'rgba(170,215,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x - k, 0); c.lineTo(x + k, 0); c.lineTo(x + W * 0.13, H * 0.8); c.lineTo(x - W * 0.13, H * 0.8); c.fill(); } c.restore();
    // LED ribbon with the building's name, glass over it
    const bh = Math.max(9, k * 4.1), by = top - bh - k * 0.5; g = c.createLinearGradient(0, by, 0, by + bh); g.addColorStop(0, U.shade('#' + hc, 0.1)); g.addColorStop(0.49, U.shade('#' + hc, -0.35)); g.addColorStop(0.5, U.shade('#' + hc, -0.62)); g.addColorStop(1, U.shade('#' + hc, -0.4)); c.fillStyle = g; c.fillRect(0, by, W, bh); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(0, by, W, 0.8); c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillRect(0, by + bh, W, k * 0.5);
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 ${bh * 0.82}px Teko, "Arial Narrow", sans-serif`; c.shadowColor = 'rgba(190,225,255,0.95)'; c.shadowBlur = big ? 7 : 4; c.fillStyle = '#fff'; c.fillText((game.venue?.name || home.meta?.arena || home.name || '').toUpperCase(), W / 2, by + bh * 0.57, W * 0.6);
    if (big) { c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,0.72)'; for (const x of [0.12, 0.88]) c.fillText((home.name || '').toUpperCase(), W * x, by + bh * 0.57, W * 0.2); } c.restore();
    // floor, one screen row at a time
    const S = fl.cv.width / FT_W; for (let py = Math.floor(top * dpr); py < cv.height; py++) { const y = cam.row((py + 0.5) / dpr); if (y > 54.6) break; const sy = (y + AP) * S, s = cam.sc(y), w = FT_W * s, x0 = W / 2 - 51 * s; if (sy < 0 || sy >= fl.cv.height - 1) continue; c.drawImage(fl.cv, 0, sy, fl.cv.width, 1.5, x0, py / dpr, w, 1.6 / dpr); }
    // varnish: the lights lie on the wood, the far end falls into shade
    c.save(); const A = P(-4, -4), B = P(98, -4), C2 = P(98, 54), D = P(-4, 54); c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(B.x, B.y); c.lineTo(C2.x, C2.y); c.lineTo(D.x, D.y); c.clip(); c.globalCompositeOperation = 'lighter';
    for (const x of [9, 28, 47, 66, 85]) { const p = P(x, 16), rx = k * 7, ry = H * 0.42; c.save(); c.translate(p.x, p.y); c.scale(1, ry / rx); g = c.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, 'rgba(255,250,235,0.34)'); g.addColorStop(0.4, 'rgba(255,245,220,0.12)'); g.addColorStop(1, 'rgba(255,245,220,0)'); c.fillStyle = g; c.fillRect(-rx, -rx, rx * 2, rx * 2); c.restore(); }
    c.globalCompositeOperation = 'source-over'; g = c.createLinearGradient(0, top, 0, H); g.addColorStop(0, 'rgba(0,6,24,0.42)'); g.addColorStop(0.22, 'rgba(0,6,24,0.06)'); g.addColorStop(0.75, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,4,16,0.34)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(0,4,16,0.34)'); g.addColorStop(0.14, 'rgba(0,0,0,0)'); g.addColorStop(0.86, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,4,16,0.34)'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
    c.strokeStyle = 'rgba(210,235,255,0.55)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(B.x, B.y); c.stroke();
    if (big) {
      // the lit ribbon and the lights shine back off the varnish
      c.save(); c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(B.x, B.y); c.lineTo(C2.x, C2.y); c.lineTo(D.x, D.y); c.clip(); c.globalCompositeOperation = 'lighter';
      g = c.createLinearGradient(0, top, 0, top + H * 0.17); g.addColorStop(0, U.rgba(U.shade('#' + hc, 0.25).replace('#', ''), 0.42)); g.addColorStop(0.35, U.rgba(hc, 0.14)); g.addColorStop(1, U.rgba(hc, 0)); c.fillStyle = g; c.fillRect(0, top, W, H * 0.17);
      for (const x of [16, 31.5, 47, 62.5, 78]) { const p = P(x, 1), w = k * 1.5; g = c.createLinearGradient(0, p.y, 0, p.y + H * 0.34); g.addColorStop(0, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(p.x - w, p.y); c.lineTo(p.x + w, p.y); c.lineTo(p.x + w * 2.4, p.y + H * 0.34); c.lineTo(p.x - w * 2.4, p.y + H * 0.34); c.fill(); }
      c.restore();
      // scorer's table and benches on the far side
      const box = (x0, x1, y, z, face, lid) => { const a = P(x0, y), b = P(x1, y), d = P(x1, y, z), e = P(x0, y, z), l = P(x0, y - 2.4, z), m = P(x1, y - 2.4, z); c.fillStyle = 'rgba(0,0,0,0.42)'; c.fillRect(a.x - 2, a.y - 1, b.x - a.x + 4, 3.4); c.fillStyle = lid; c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(l.x, l.y); c.lineTo(m.x, m.y); c.lineTo(d.x, d.y); c.fill(); const q = c.createLinearGradient(0, e.y, 0, a.y); q.addColorStop(0, U.shade(face, 0.32)); q.addColorStop(0.48, face); q.addColorStop(0.5, U.shade(face, -0.35)); q.addColorStop(1, U.shade(face, -0.1)); c.fillStyle = q; c.fillRect(e.x, e.y, d.x - e.x, a.y - e.y); c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(e.x, e.y, d.x - e.x, 0.7); };
      const men = (x0, x1, n, y, z, col) => { for (let i = 0; i < n; i++) { const p = P(x0 + (x1 - x0) * (i + 0.5) / n, y, z), r = k * 0.62; c.fillStyle = col; c.beginPath(); c.ellipse(p.x, p.y + r * 1.9, r * 1.25, r * 1.5, 0, 0, 7); c.fill(); c.fillStyle = ['#c99a76', '#8a5f45', '#6d4632', '#e0b592'][i % 4]; c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fill(); } };
      men(16, 34, 8, -2.6, 4.6, U.shade('#' + ac, -0.1)); box(16, 34, -2, 1.7, U.shade('#' + ac, -0.25), '#16305c'); men(60, 78, 8, -2.6, 4.6, U.shade('#' + hc, -0.1)); box(60, 78, -2, 1.7, U.shade('#' + hc, -0.25), '#16305c'); men(39, 55, 6, -3.6, 5.6, '#22324f'); box(38, 56, -2, 3.2, '#1a6fd6', '#0d2347');
      { const a = P(38, -2, 3.2), b = P(56, -2), s = 'COURTSIDE EDGE'; c.save(); c.font = `400 ${Math.max(5, (b.y - a.y) * 0.72)}px "Racing Sans One", Teko, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#eaf7ff'; c.shadowColor = '#7fd4ff'; c.shadowBlur = 5; c.fillText(s, W / 2, (a.y + b.y) / 2 + 0.4, (b.x - a.x) * 0.92); c.restore(); }
      // the thickness of the floor: lacquered edge, metal trim, shadow underneath
      const e0 = P(-4, 54), e1 = P(98, 54), th = H * 0.028; g = c.createLinearGradient(0, e0.y, 0, e0.y + th); g.addColorStop(0, '#fff2d6'); g.addColorStop(0.12, '#d79a52'); g.addColorStop(0.55, '#7a4617'); g.addColorStop(0.62, '#0c1c38'); g.addColorStop(1, '#02060f'); c.fillStyle = g; c.fillRect(e0.x, e0.y - 0.4, e1.x - e0.x, th + 1);
    }
    // baskets: base, arm, glass, rim, net
    for (const e of [0, 1]) hoop(c, P, e, k);
    const out = { cv, cam, k }; scenes.set(key, out); if (scenes.size > 40) scenes.delete(scenes.keys().next().value); if (logo && !logo.ok) logo.cbs.push(() => { for (const i of instances) if (i.game?.home?.logo === home.logo) i.dirty = true; }); return out;
  }
  const rimAt = (end) => (end === 'home' || end === 1 ? 94 - 5.25 : 5.25);
  function hoop(c, P, e, k) {
    const X = (x) => (e ? 94 - x : x), L = (a, b, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); }; c.save(); c.lineCap = 'round';
    const sh = P(X(3), 25); c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(sh.x, sh.y, k * 4, k * 1.5, 0, 0, 7); c.fill();
    L(P(X(-3), 25), P(X(-2.4), 25, 8.5), k * 1.3, '#0a1428'); L(P(X(-3), 25), P(X(-2.4), 25, 8.5), k * 0.5, '#5f7fae'); L(P(X(-2.4), 25, 8.5), P(X(3.8), 25, 11), k * 0.9, '#12213f'); L(P(X(-2.4), 25, 8.5), P(X(3.8), 25, 11), k * 0.3, '#86a6d6');
    { const a = P(X(-2.7), 25, 0.2), z = P(X(-2.7), 25, 6), w = k * 1.7, q = c.createLinearGradient(a.x - w, 0, a.x + w, 0); q.addColorStop(0, '#0d2f6e'); q.addColorStop(0.35, '#5aa6ff'); q.addColorStop(0.5, '#2468c8'); q.addColorStop(1, '#07183a'); c.fillStyle = q; c.beginPath(); if (c.roundRect) c.roundRect(a.x - w, z.y, w * 2, a.y - z.y, k * 0.7); else c.rect(a.x - w, z.y, w * 2, a.y - z.y); c.fill(); }
    const b = [P(X(4), 21.6, 9.4), P(X(4), 28.4, 9.4), P(X(4), 28.4, 13.4), P(X(4), 21.6, 13.4)], t = (e ? -1 : 1) * k * 1.15; // a hair wider than life so the glass reads at phone size
    const face = () => { c.beginPath(); c.moveTo(b[0].x - t, b[0].y); c.lineTo(b[1].x + t, b[1].y); c.lineTo(b[2].x + t, b[2].y); c.lineTo(b[3].x - t, b[3].y); c.closePath(); }; face(); const g = c.createLinearGradient(b[3].x, b[3].y, b[1].x, b[1].y); g.addColorStop(0, 'rgba(235,247,255,0.82)'); g.addColorStop(0.5, 'rgba(150,200,250,0.32)'); g.addColorStop(1, 'rgba(210,235,255,0.6)'); c.fillStyle = g; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = Math.max(0.9, k * 0.3); c.stroke();
    net(c, P, e, k, 0); c.restore();
  }
  function net(c, P, e, k, sw) { // sw: 0–1, how hard the ball just went through
    const x = rimAt(e), r = P(x, 25, 10), rx = k * 1.35, ry = k * 0.62, d = k * (2.1 + sw * 0.9), w = 0.55 - sw * 0.16; c.save(); c.strokeStyle = `rgba(255,255,255,${0.72 + sw * 0.28})`; c.lineWidth = Math.max(0.6, k * 0.13);
    for (let i = 0; i <= 5; i++) { const a = -1 + i * 0.4, z = Math.sin(sw * 9 + i) * sw * k * 0.35; c.beginPath(); c.moveTo(r.x + a * rx, r.y); c.quadraticCurveTo(r.x + a * rx * 0.8 + z, r.y + d * 0.5, r.x + a * rx * w + z, r.y + d); c.stroke(); } for (const f of [0.4, 0.75]) { c.beginPath(); c.moveTo(r.x - rx * (1 - f * 0.45), r.y + d * f); c.lineTo(r.x + rx * (1 - f * 0.45), r.y + d * f); c.stroke(); }
    c.strokeStyle = sw ? '#ffb27a' : '#ff5a12'; c.lineWidth = Math.max(1.3, k * 0.42); c.beginPath(); c.ellipse(r.x, r.y, rx, ry, 0, 0, 7); c.stroke(); c.restore();
  }

  function create(canvas, opts = {}) {
    const inst = { canvas, ctx: canvas.getContext('2d'), game: null, visible: true, big: !!opts.big, fx: [], play: null, dirty: true, W: 0, H: 0, R: U.rng(Math.random() * 1e9 | 0), t0: performance.now() };
    const io = new IntersectionObserver((es) => { for (const e of es) inst.visible = e.isIntersecting; }, { rootMargin: '80px' }); io.observe(canvas); inst.io = io; instances.add(inst);
    inst.setGame = (g) => { inst.game = g; };
    // cards on the slate: a basket flash at the right rim (no invented shot spots)
    inst.score = (side, pts, extra = {}) => { if (!inst.game || inst.play) return; inst.fx.push({ type: 'score', side, pts, t: performance.now() }); if (extra.leadChange) inst.fx.push({ type: 'banner', text: 'LEAD CHANGE', side, t: performance.now() }); if (inst.fx.length > 12) inst.fx.splice(0, inst.fx.length - 12); };
    inst.banner = (text, side) => inst.fx.push({ type: 'banner', text, side, t: performance.now() });
    inst.show = (p, ms) => { inst.play = { p, t: performance.now(), ms }; inst.dirty = true; };
    inst.destroy = () => { io.disconnect(); instances.delete(inst); }; start(); return inst;
  }
  function size(inst) {
    const r = inst.canvas.getBoundingClientRect(), W = Math.max(120, Math.round(r.width)), H = Math.round(W * (inst.big ? 0.735 : 0.5686)), dpr = Math.min(window.devicePixelRatio || 1, inst.big ? 3 : 2);
    if (W !== inst.W || H !== inst.H || dpr !== inst.dpr) { inst.W = W; inst.H = H; inst.dpr = dpr; inst.canvas.width = Math.round(W * dpr); inst.canvas.height = Math.round(H * dpr); inst.canvas.style.height = H + 'px'; }
  }

  // ---------- pieces drawn on top of the arena ----------
  const ease = (t) => 1 - (1 - t) ** 3;
  function ball(c, p, r) { const g = c.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r); g.addColorStop(0, '#ffc58e'); g.addColorStop(0.45, '#ee7a24'); g.addColorStop(1, '#8f3205'); c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fill(); c.strokeStyle = 'rgba(50,14,0,0.75)'; c.lineWidth = Math.max(0.5, r * 0.13); c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.moveTo(p.x - r, p.y); c.lineTo(p.x + r, p.y); c.moveTo(p.x, p.y - r); c.lineTo(p.x, p.y + r); c.stroke(); }
  /** a glass player disc standing on the floor: photo, team ring, name plate */
  function token(c, S, x, y, who, col, a, o = {}) {
    if (!who) return; const { P } = S.cam, k = S.k, f = P(x, y), r = k * (o.r || 3.7), q = { x: U.clamp(f.x, r + 2, S.W - r - 2), y: Math.max(r + 2, f.y - r * 1.25) }; c.save(); c.globalAlpha = a;
    c.strokeStyle = col; c.lineWidth = k * 0.45; const pu = o.pulse || 0; c.beginPath(); c.ellipse(f.x, f.y, k * (1.9 + pu * 2.6), k * (1.9 + pu * 2.6) * S.cam.tilt(y), 0, 0, 7); c.globalAlpha = a * (1 - pu * 0.8); c.stroke(); c.globalAlpha = a; c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(f.x, f.y, k * 1.7, k * 1.2, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = k * 0.25; c.beginPath(); c.moveTo(f.x, f.y); c.lineTo(q.x, q.y + r); c.stroke();
    let g = c.createLinearGradient(0, q.y - r, 0, q.y + r); g.addColorStop(0, U.shade(col, 0.35)); g.addColorStop(0.5, col); g.addColorStop(1, U.shade(col, -0.45)); c.shadowColor = 'rgba(0,0,0,0.65)'; c.shadowBlur = 6; c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, r, 0, 7); c.fill(); c.shadowBlur = 0;
    const im = who.id && !NET.isDemo() ? loadLogo(`https://a.espncdn.com/i/headshots/nba/players/full/${who.id}.png`) : null; c.save(); c.beginPath(); c.arc(q.x, q.y, r * 0.86, 0, 7); c.clip(); if (im?.ok) { const h = r * 2, w = h * im.img.width / im.img.height; c.fillStyle = '#dfe9f7'; c.fillRect(q.x - r, q.y - r, r * 2, r * 2); c.drawImage(im.img, q.x - w / 2, q.y - r * 0.92, w, h); } else { c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${r * 1.05}px Teko, sans-serif`; c.fillText(who.name.split(' ').map((z) => z[0]).slice(0, 2).join(''), q.x, q.y + r * 0.08); }
    g = c.createLinearGradient(0, q.y - r, 0, q.y + r * 0.1); g.addColorStop(0, 'rgba(255,255,255,0.62)'); g.addColorStop(1, 'rgba(255,255,255,0.06)'); c.fillStyle = g; c.beginPath(); c.ellipse(q.x, q.y - r * 0.52, r * 0.74, r * 0.4, 0, 0, 7); c.fill(); c.restore(); c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = Math.max(0.8, k * 0.22); c.beginPath(); c.arc(q.x, q.y, r, 0, 7); c.stroke();
    const n = VISION.last(who.name).toUpperCase(), fs = Math.max(9.5, k * 2.9); c.font = `600 ${fs}px Teko, sans-serif`; const w = c.measureText(n).width + fs * 0.8, px = U.clamp(q.x, w / 2 + 2, S.W - w / 2 - 2), py = q.y + r + fs * 0.42; glass(c, px - w / 2, py - fs * 0.55, w, fs * 1.1, col); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, px, py + fs * 0.1); c.restore();
  }
  function glass(c, x, y, w, h, col) { const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, U.shade(col, 0.28)); g.addColorStop(0.49, U.shade(col, -0.12)); g.addColorStop(0.5, U.shade(col, -0.42)); g.addColorStop(1, U.shade(col, -0.22)); c.fillStyle = g; c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, Math.min(4, h / 3)); else c.rect(x, y, w, h); c.fill(); c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 0.7; c.stroke(); }
  function word(c, S, x, y, s, col, a, size = 7) { c.save(); c.globalAlpha = a; c.font = `700 ${S.k * size}px Teko, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(s).width / 2 + 3; x = U.clamp(x, w, S.W - w); y = Math.max(S.k * size * 0.5, y); c.shadowColor = col; c.shadowBlur = 14; c.lineWidth = Math.max(3, S.k * 0.9); c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,8,26,0.85)'; c.strokeText(s, x, y); c.fillStyle = '#fff'; c.fillText(s, x, y); c.shadowBlur = 0; c.restore(); }
  function burst(c, S, end, e2, col) { const r = S.cam.P(rimAt(end), 25, 10), a = U.clamp(1 - e2, 0, 1); c.save(); c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(r.x, r.y, 0, r.x, r.y, S.k * 13); g.addColorStop(0, `rgba(255,214,130,${0.85 * a})`); g.addColorStop(1, 'rgba(255,190,90,0)'); c.fillStyle = g; c.fillRect(r.x - S.k * 13, r.y - S.k * 13, S.k * 26, S.k * 26); c.restore(); c.save(); c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = S.k * 0.6; c.beginPath(); c.arc(r.x, r.y, S.k * (2 + e2 * 13), 0, 7); c.stroke(); c.restore(); net(c, S.cam.P, end === 'home' ? 1 : 0, S.k, Math.max(0, 1 - e2 * 1.6)); }
  function bar(c, S, text, col, el, len) { const { k, W, H } = S, a = el < 0.2 ? el / 0.2 : U.clamp((len - el) / 0.3, 0, 1), h = 8.4 * k, y = H * 0.5 - h / 2; c.save(); c.globalAlpha = a; glass(c, -4, y, W + 8, h, col); c.font = `700 ${6 * k}px Teko, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(0,10,40,0.9)'; c.shadowBlur = 5; c.fillStyle = '#fff'; c.fillText(text, W / 2 - (reduce ? 0 : (1 - Math.min(1, el / 0.3)) * W * 0.3), H * 0.5 + 0.5 * k, W * 0.92); c.restore(); }

  /** one play, 0 ≤ u ≤ 1 of its time */
  function playFx(c, S, g, f, now, cols) {
    const p = f.p, el = (now - f.t) / 1000, len = f.ms / 1000, u = U.clamp(el / len, 0, 1); if (el > len + 0.6) return false; const col = cols[p.side] || '#5f7fae', oc = cols[p.side === 'home' ? 'away' : 'home'] || col, { P } = S.cam, A = U.clamp(el / 0.18, 0, 1) * U.clamp((len + 0.5 - el) / 0.4, 0, 1), pu = reduce ? 0 : (el * 1.4) % 1;
    const shot = /^(make|miss|block|ft|ftm)$/.test(p.k), end = p.p?.end || p.side || 'home', rx = rimAt(end), at = p.p || (/^ft/.test(p.k) ? { x: end === 'home' ? 75 : 19, y: 25 } : null);
    if (shot) {
      const t0 = 0.16, t1 = p.k === 'block' ? 0.4 : 0.5, T = reduce ? 1 : U.clamp((u - t0) / (t1 - t0), 0, 1), s = at || { x: rx, y: 25 }, dist = Math.hypot(s.x - rx, s.y - 25), hi = 7 + 3 + Math.min(15, dist * 0.42), arc = (t) => ({ x: U.lerp(s.x, rx, t), y: U.lerp(s.y, 25, t), z: U.lerp(7, 10, t) + 4 * (hi - 8.5) * t * (1 - t) });
      if (at && p.a) token(c, S, s.x, s.y, p.a, col, A, { pulse: pu }); const stop = p.k === 'block' ? 0.42 : 1, tt = T * stop;
      if (at && u > t0 && dist > 1) { c.save(); c.globalAlpha = A * 0.85; c.strokeStyle = col; c.lineWidth = Math.max(1.4, S.k * 0.42); c.setLineDash([S.k * 1.3, S.k * 0.9]); c.beginPath(); for (let i = 0; i <= 22; i++) { const q = arc(tt * i / 22), w = P(q.x, q.y, q.z); if (i) c.lineTo(w.x, w.y); else c.moveTo(w.x, w.y); } c.stroke(); c.restore(); }
      const e2 = (u - t1) * len;
      if (e2 < 0) { if (at) { const q = arc(tt), w = P(q.x, q.y, q.z), z = P(q.x, q.y); c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(z.x, z.y, S.k * 0.9, S.k * 0.6, 0, 0, 7); c.fill(); ball(c, w, S.k * 1.3); } }
      else if (p.k === 'make' || p.k === 'ft') { burst(c, S, end, Math.min(1, e2 / 0.9), col); if (e2 < 0.5) { const w = P(rx, 25, 10 - e2 * 16); ball(c, w, S.k * 1.2); } const r = P(rx, 25, 10); word(c, S, r.x + (end === 'home' ? -1 : 1) * S.k * 11, r.y - S.k * (3 + ease(Math.min(1, e2 / 0.6)) * 5), '+' + p.pts, col, A, p.pts === 3 ? 12 : 9.5); }
      else if (p.k === 'block') { const q = arc(stop), w = P(U.lerp(q.x, s.x, Math.min(1, e2 * 1.2)) + 3, q.y + e2 * 9, Math.max(0.8, q.z - e2 * e2 * 26)), h = P(q.x, q.y, q.z); ball(c, w, S.k * 1.3); word(c, S, h.x, h.y - S.k * 6, 'BLOCKED', oc, A, 8.5); }
      else { const d = end === 'home' ? -1 : 1, w = P(rx + d * e2 * 9, 25 + e2 * 7, Math.max(0.8, 10.5 + e2 * 9 - e2 * e2 * 24)), r = P(rx, 25, 10); ball(c, w, S.k * 1.3); word(c, S, r.x + d * S.k * 10, r.y - S.k * 6, 'MISS', '#ff6b5a', A * 0.95, 7.5); }
      return true;
    }
    if (p.k === 'reb') { const x = rimAt(p.p?.end || (p.off ? p.side : p.side === 'home' ? 'away' : 'home')), d = x > 47 ? -1 : 1, y = 27, T = reduce ? 1 : ease(U.clamp(u / 0.4, 0, 1)); token(c, S, x + d * 5, y + 3, p.a, col, A, { pulse: pu }); const w = P(x + d * (1 + T * 4), 25 + T * 3, 11 - T * 1.5); ball(c, w, S.k * 1.3); word(c, S, w.x + d * S.k * 9, w.y - S.k * 5, p.off ? 'OFF. BOARD' : 'REBOUND', col, A, 6.4); return true; }
    if (p.k === 'to') { const s = at || { x: 47, y: 25 }, d = p.side === 'home' ? -1 : 1, T = reduce ? 1 : ease(U.clamp((u - 0.2) / 0.5, 0, 1)); if (p.a && !p.b) token(c, S, s.x, s.y, p.a, col, A, { pulse: pu }); if (p.b) { token(c, S, U.clamp(s.x + d * 4 * T, 5, 89), s.y, p.b, oc, A, { pulse: pu }); } const w = P(U.clamp(s.x + d * (6 + T * 7), 3, 91), s.y + 2, 2.5 + Math.abs(Math.sin(T * 7)) * 1.6); ball(c, w, S.k * 1.3); const h = P(s.x, s.y, 12); word(c, S, h.x, h.y - S.k * 3, p.b ? 'STEAL' : 'TURNOVER', p.b ? oc : '#ff6b5a', A, 7.5); return true; }
    if (p.k === 'foul') { const s = at || { x: 47, y: 25 }; token(c, S, s.x, s.y, p.a, col, A, { pulse: pu }); const h = P(s.x, s.y, 13); word(c, S, h.x, h.y - S.k * 2, /technical/i.test(p.h) ? 'TECHNICAL' : /goaltending|kicked|lane/i.test(p.h) ? 'VIOLATION' : 'FOUL', '#ffd23f', A, 7.5); return true; }
    if (p.k === 'sub') { token(c, S, 41, 47, p.a, col, A, { pulse: pu }); token(c, S, 53, 47, p.b, col, A * 0.55, { r: 3 }); const a = P(41, 47, 13), b = P(53, 47, 12); word(c, S, a.x, a.y - S.k * 2, 'IN', '#6dff9a', A, 6); word(c, S, b.x, b.y - S.k * 2, 'OUT', '#ff8b7a', A * 0.8, 5); return true; }
    if (p.k === 'jump') { const T = reduce ? 0.5 : Math.min(1, u * 1.6), w = P(47, 25, 7 + 18 * T * (1 - T) * 2.2); ball(c, w, S.k * 1.5); if (p.a) token(c, S, 47, 30, p.a, col, A * U.clamp((u - 0.4) * 5, 0, 1), { pulse: pu }); return true; }
    if (/^(time|review|period)$/.test(p.k)) { bar(c, S, p.k === 'time' ? `TIMEOUT${p.d ? ' · ' + p.d.toUpperCase() : ''}` : p.k === 'review' ? p.h.toUpperCase() : p.h.toUpperCase(), p.side ? col : '#2c5fa8', el, len + 0.4); return el < len + 0.4; }
    return false;
  }

  // ---------- the last five shots: lit beads on their real spots, green made, red missed, dimmer with age ----------
  const LIT = [1, 0.7, 0.5, 0.34, 0.22];
  function lights(c, S, inst, g, now) {
    const L = LIVE.lastShots(g).slice().reverse(), { P, tilt } = S.cam, k = S.k, pl = inst.play, el = pl ? (now - pl.t) / pl.ms : 9; if (!L.length) return;
    if (inst._lk !== L) { inst._lk = L; } const at = []; // beads that share a spot are set side by side
    for (const s of L) { let x = s.x, y = s.y; for (let i = 0; i < 10 && at.some((q) => Math.hypot(q.x - x, q.y - y) < 2.9); i++) { const a = i * 2.4 + 0.6; x = U.clamp(s.x + Math.cos(a) * (2 + i * 0.35), 1, 93); y = U.clamp(s.y + Math.sin(a) * (2 + i * 0.35), 1, 49); } at.push({ x, y }); }
    for (let i = L.length - 1; i >= 0; i--) {
      const s = L[i]; if (pl && pl.p.id === s.id && el < 0.5) continue; const q = P(at[i].x, at[i].y), a = LIT[i], T = tilt(at[i].y), rgb = s.made ? '40,255,120' : '255,52,40', beat = i || reduce ? 0 : 0.5 + 0.5 * Math.sin(now / 260), r = k * (1.75 - i * 0.12), R = k * (9.5 - i * 1.35) * (1 + beat * 0.12);
      c.save(); c.globalCompositeOperation = 'lighter'; // light spilling on the wood, then a halo in the air
      c.save(); c.translate(q.x, q.y); c.scale(1, Math.max(0.5, T)); let h = c.createRadialGradient(0, 0, 0, 0, 0, R); h.addColorStop(0, `rgba(${rgb},${0.95 * a})`); h.addColorStop(0.3, `rgba(${rgb},${0.46 * a})`); h.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = h; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill(); c.restore();
      h = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, R * 0.5); h.addColorStop(0, `rgba(255,255,255,${0.55 * a})`); h.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = h; c.beginPath(); c.arc(q.x, q.y, R * 0.5, 0, 7); c.fill(); c.restore();
      if (!i) { c.strokeStyle = `rgba(${rgb},${0.95 - beat * 0.45})`; c.lineWidth = Math.max(1.2, k * 0.42); c.beginPath(); c.ellipse(q.x, q.y, k * (3 + beat * 1.3), k * (3 + beat * 1.3) * T, 0, 0, 7); c.stroke(); }
      // the bead: dark rim, colored glass, white window
      const b = 0.42 + 0.58 * a; c.fillStyle = 'rgba(0,8,20,0.75)'; c.beginPath(); c.arc(q.x, q.y + k * 0.18, r + k * 0.42, 0, 7); c.fill(); const m = (v) => Math.round(v * b); h = c.createRadialGradient(q.x - r * 0.25, q.y + r * 0.45, r * 0.05, q.x, q.y, r); if (s.made) { h.addColorStop(0, `rgb(${m(210)},${m(255)},${m(220)})`); h.addColorStop(0.5, `rgb(${m(34)},${m(232)},${m(96)})`); h.addColorStop(1, `rgb(${m(4)},${m(120)},${m(44)})`); } else { h.addColorStop(0, `rgb(${m(255)},${m(200)},${m(180)})`); h.addColorStop(0.5, `rgb(${m(255)},${m(48)},${m(36)})`); h.addColorStop(1, `rgb(${m(140)},${m(8)},${m(4)})`); } c.fillStyle = h; c.beginPath(); c.arc(q.x, q.y, r, 0, 7); c.fill();
      if (!s.made) { c.strokeStyle = `rgba(255,255,255,${0.35 + 0.6 * a})`; c.lineWidth = Math.max(1, k * 0.36); const z = r * 0.42; c.beginPath(); c.moveTo(q.x - z, q.y - z); c.lineTo(q.x + z, q.y + z); c.moveTo(q.x + z, q.y - z); c.lineTo(q.x - z, q.y + z); c.stroke(); }
      h = c.createLinearGradient(0, q.y - r, 0, q.y + r * 0.1); h.addColorStop(0, `rgba(255,255,255,${0.35 + 0.55 * a})`); h.addColorStop(1, 'rgba(255,255,255,0.02)'); c.fillStyle = h; c.beginPath(); c.ellipse(q.x, q.y - r * 0.45, r * 0.68, r * 0.42, 0, 0, 7); c.fill();
      if (!i && !pl) { const o = LIVE.byId(g, s.id), t = o?.a ? VISION.last(o.a.name).toUpperCase() : 'LATEST', fs = Math.max(9.5, k * 2.9); c.save(); c.font = `600 ${fs}px Teko, sans-serif`; const w = c.measureText(t).width + fs * 0.9, x = U.clamp(q.x, w / 2 + 3, S.W - w / 2 - 3), y = q.y - r - fs * 1.05; glass(c, x - w / 2, y - fs * 0.55, w, fs * 1.12, s.made ? '#17994a' : '#c22a1c'); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x, y + fs * 0.09); c.restore(); }
    }
  }

  function draw(inst, now) {
    const g = inst.game; if (!g) return; size(inst); const { W, H, dpr } = inst, c = inst.ctx, sc = buildScene(W, H, dpr, g, inst.big), k = sc.k, { P, tilt } = sc.cam, S = { cam: sc.cam, k, W, H };
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(sc.cv, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const t = (now - inst.t0) / 1000, live = g.state === 'in', pre = g.state === 'pre', post = g.state === 'post', [awc, hmc] = U.pairColors(g.away, g.home), cols = { away: '#' + awc, home: '#' + hmc };
    const quad = (x0, x1) => { const a = P(x0, 0), b = P(x1, 0), d = P(x1, 50), e = P(x0, 50); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(d.x, d.y); c.lineTo(e.x, e.y); c.closePath(); };
    // the end the hot team attacks glows
    if (live && g.run && g.run.pts - g.run.opp >= 5) { const left = g.run.side === 'away', a = U.clamp((g.run.pts - g.run.opp) / 20, 0.08, 0.36) * (reduce ? 1 : 0.8 + 0.2 * Math.sin(t * 3)), q = P(left ? 0 : 94, 40), m = P(47, 40), gr = c.createLinearGradient(q.x, 0, m.x, 0); gr.addColorStop(0, U.rgba(cols[g.run.side].slice(1), a)); gr.addColorStop(1, U.rgba(cols[g.run.side].slice(1), 0)); c.fillStyle = gr; quad(left ? 0 : 47, left ? 47 : 94); c.fill(); }
    if (pre && !reduce) { c.save(); c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 2; i++) { const q = P(47 + Math.sin(t * 0.7 + i * 2.6) * 34, 25 + Math.cos(t * 0.9 + i * 1.7) * 16), r = H * 0.36, sg = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, r); sg.addColorStop(0, 'rgba(255,248,225,0.26)'); sg.addColorStop(1, 'rgba(255,248,225,0)'); c.fillStyle = sg; c.fillRect(q.x - r, q.y - r, r * 2, r * 2); } c.restore(); }
    if (inst.big) lights(c, S, inst, g, now);
    // small cards: flash the rim on a basket
    inst.fx = inst.fx.filter((f) => now - f.t < (f.type === 'banner' ? 1800 : 1500)); for (const f of inst.fx) { const el = (now - f.t) / 1000; if (f.type === 'score') { burst(c, S, f.side, Math.min(1, el / 0.9), cols[f.side]); const r = P(rimAt(f.side), 25, 10); word(c, S, r.x + (f.side === 'home' ? -1 : 1) * k * 11, r.y - k * (3 + el * 5), '+' + f.pts, cols[f.side], U.clamp(1.5 - el, 0, 1), 11); } else bar(c, S, f.text, cols[f.side], el, 1.8); }
    const big = inst.big; if (inst.play && big && /^(time|review|period)$/.test(inst.play.p.k)) inst.play = null; // the board above the court says it
    if (inst.play && !playFx(c, S, g, inst.play, now, cols)) inst.play = null;
    if (live && !inst.play && !big) { const s = /HALFTIME/.test(g.statusName) ? 'HALFTIME' : /END_PERIOD/.test(g.statusName) ? 'END OF ' + U.periodShort(g.period) : ''; if (s) bar(c, S, s, '#1d4a8c', 1, 9); }
    if (pre && !big) { const ms = g.date - Date.now(); if (ms < 30 * 60e3 && ms > -10 * 60e3) bar(c, S, ms > 0 ? 'TIP-OFF ' + U.countdown(ms) : 'TIP-OFF', '#b8720a', 1, 9); }
    if (post && !big) { c.fillStyle = 'rgba(2,8,24,0.34)'; c.fillRect(0, 0, W, H); const w = g.home.score > g.away.score ? 'home' : 'away'; bar(c, S, `FINAL · ${g[w].name.toUpperCase()} WIN`, cols[w], 1, 9); }
    if (!reduce) { const sx = -W * 0.4 + (t % 8) / 8 * W * 1.9, sw = c.createLinearGradient(sx, 0, sx + W * 0.22, H); sw.addColorStop(0, 'rgba(255,255,255,0)'); sw.addColorStop(0.5, 'rgba(255,255,255,0.07)'); sw.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = sw; c.fillRect(0, 0, W, H); }
    inst.dirty = false;
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    frame++;
    for (const inst of instances) {
      if (!inst.visible || !inst.canvas.isConnected) continue;
      const busy = inst.fx.length > 0 || !!inst.play;
      if (reduce && !busy && !inst.dirty && frame % 30) continue;
      if (!inst.big && !busy && frame % 2) continue;
      draw(inst, now);
    }
  }
  const noFx = /nofx/.test(location.hash); // test harness: skip animation frames
  function start() { if (!raf && !noFx) raf = requestAnimationFrame(loop); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else start(); });

  return { create, mapShot, instances, invalidate: () => { staticCache.clear(); scenes.clear(); for (const i of instances) i.dirty = true; } };
})();
