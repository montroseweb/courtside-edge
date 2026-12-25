/* ============================================================
   flash.js — fast picks: a line priced out of step with the same
   player's own lines on both sides of it. One rule, shared by the
   cloud watcher (tools/watch.js, checks Kalshi every minute) and
   the app, so an alert and the screen can never disagree.
   ============================================================ */

const FLASH = (() => {
  // 363 real 2026-27 games, Kalshi's own quotes up to 12 hours before tip, fees paid, first look only. One contract each.
  // hit and ask are averages in %, profit in ¢ a contract with its 90% range; gone = share that cost 2¢+ more within the hour
  const RECORD = { games: 363, all: { n: 291, hit: 45, ask: 34, profit: 10, lo: 6, hi: 14 }, hot: { n: 90, hit: 53, ask: 36, profit: 16 }, gone: 25 };
  const MIN = 0.01, HOT = 0.02, HOURS = 12, STATS = { KXNBAPTS: 'pts', KXNBAREB: 'reb', KXNBAAST: 'ast', KXNBA3PT: 'fg3m' };
  /** what the middle line should cost, read from the lines on both sides */
  const between = (a, b, k) => { const x = Math.sqrt, za = U.normInv(a.mid), zb = U.normInv(b.mid); return zb >= za ? null : U.normCdf(za + (zb - za) * (x(k) - x(a.k)) / (x(b.k) - x(a.k))); };
  /** L: one player's lines for one stat, [{id, k, bid, ask, buy}] → the ones that are too cheap. bid and ask are Kalshi's; buy is what Robinhood asks (null = can't be bought there) */
  function ladder(L) {
    const Q = L.filter((q) => q.bid > 0.02 && q.ask < 0.98 && q.ask > q.bid && q.ask - q.bid <= 0.1 + 1e-9).map((q) => ({ ...q, mid: (q.bid + q.ask) / 2 })).sort((a, b) => a.k - b.k), out = [];
    for (let i = 1; i < Q.length - 1; i++) {
      const a = Q[i - 1], q = Q[i], b = Q[i + 1], f = between(a, b, q.k); if (f == null) continue;
      const buy = q.buy === undefined ? q.ask : q.buy; if (buy == null) continue; const v = f - buy - U.fee(buy); if (v <= MIN) continue;
      let max = buy; for (let c = Math.round(buy * 100); c <= 97 && f - c / 100 - U.fee(c / 100) > MIN; c++) max = c / 100;
      out.push({ id: q.id, k: q.k, f, ask: buy, v, max, lo: { k: a.k, p: a.mid }, hi: { k: b.k, p: b.mid }, hot: v > HOT });
    }
    return out;
  }
  /** Kalshi ticker KXNBAREB-26DEC25SASNYK-SASCBRYANT11-2 → {stat, game, who, k} for the four tested stats */
  function parse(ticker) { const p = String(ticker).split('-'), stat = STATS[p[0]], k = +p[3]; return stat && p.length === 4 && k > 0 ? { stat, game: p[1], who: p.slice(0, 3).join('-'), k } : null; }
  return { RECORD, MIN, HOT, HOURS, ladder, parse, between };
})();
