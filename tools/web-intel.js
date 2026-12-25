// Collects NBA headlines from around the web (Google News, Reddit, CBS, Yahoo, NBC, RotoWire, ESPN …) plus ESPN's
// league injury feed. Headline, outlet, link and time only — articles stay on their own sites. Used by the app's Buddy
// chat and the Visionary page; no AI service involved.
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; courtside-edge-feed/1.0)', accept: 'application/rss+xml, application/xml, application/json, text/xml, */*' };
const NAMES = { ATL: 'Atlanta Hawks', BOS: 'Boston Celtics', BKN: 'Brooklyn Nets', CHA: 'Charlotte Hornets', CHI: 'Chicago Bulls', CLE: 'Cleveland Cavaliers', DAL: 'Dallas Mavericks', DEN: 'Denver Nuggets', DET: 'Detroit Pistons', GSW: 'Golden State Warriors', HOU: 'Houston Rockets', IND: 'Indiana Pacers', LAC: 'LA Clippers', LAL: 'Los Angeles Lakers', MEM: 'Memphis Grizzlies', MIA: 'Miami Heat', MIL: 'Milwaukee Bucks', MIN: 'Minnesota Timberwolves', NOP: 'New Orleans Pelicans', NYK: 'New York Knicks', OKC: 'Oklahoma City Thunder', ORL: 'Orlando Magic', PHI: 'Philadelphia 76ers', PHX: 'Phoenix Suns', POR: 'Portland Trail Blazers', SAC: 'Sacramento Kings', SAS: 'San Antonio Spurs', TOR: 'Toronto Raptors', UTA: 'Utah Jazz', WAS: 'Washington Wizards' };
const dec = (s) => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? dec(m[1]) : ''; };
async function text(url) {
  const c = new AbortController(), to = setTimeout(() => c.abort(), 12000);
  try { const r = await fetch(url, { headers: UA, signal: c.signal }); return r.ok ? await r.text() : ''; } catch (e) { return ''; } finally { clearTimeout(to); }
}
function parseRss(xml, src) {
  const out = [];
  for (const b of xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || []) {
    let t = tag(b, 'title'); const s = tag(b, 'source') || src, link = tag(b, 'link') || (b.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || '';
    const at = Date.parse(tag(b, 'pubDate') || tag(b, 'updated') || tag(b, 'published') || tag(b, 'dc:date')) || 0;
    if (s && t.endsWith(' - ' + s)) t = t.slice(0, -(s.length + 3));
    if (t.length > 12 && /^https?:\/\//.test(link)) out.push({ t: t.slice(0, 220), s: s.slice(0, 40), u: dec(link).slice(0, 600), at });
  }
  return out;
}
async function collect(teams) {
  const g = (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:2d')}&hl=en-US&gl=US&ceid=US:en`;
  const feeds = [['Google News', g('NBA injury report')], ['Google News', g('NBA starting lineups tonight')], ['Google News', g('NBA player props')],
    ['r/nba', 'https://www.reddit.com/r/nba/hot/.rss?limit=50'], ['r/sportsbook', 'https://www.reddit.com/r/sportsbook/search.rss?q=NBA&sort=new&restrict_sr=1'],
    ['CBS Sports', 'https://www.cbssports.com/rss/headlines/nba/'], ['Yahoo Sports', 'https://sports.yahoo.com/nba/rss/'], ['RotoWire', 'https://www.rotowire.com/rss/news.php?sport=NBA'],
    ['HoopsHype', 'https://hoopshype.com/feed/'], ['RealGM', 'https://basketball.realgm.com/rss/wiretap/0/0.xml'], ['Hoops Rumors', 'https://www.hoopsrumors.com/feed'],
    ...teams.filter((t) => NAMES[t]).slice(0, 30).map((t) => ['Google News', g(`"${NAMES[t]}"`)])];
  const seen = new Set(), items = [], src = {};
  for (let i = 0; i < feeds.length; i += 6) {
    const res = await Promise.all(feeds.slice(i, i + 6).map(async ([s, u]) => parseRss(await text(u), s)));
    res.forEach((L, k) => { const name = feeds[i + k][0]; src[name] = (src[name] || 0) + L.length; for (const x of L) { const key = x.t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').slice(0, 80); if (!seen.has(key)) { seen.add(key); items.push(x); } } });
  }
  try { // ESPN league news + injuries (JSON)
    const n = JSON.parse(await text('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=50') || '{}');
    for (const a of n.articles || []) items.push({ t: String(a.headline || '').slice(0, 220), d: String(a.description || '').slice(0, 260), s: 'ESPN', u: a.links?.web?.href || '', at: Date.parse(a.published) || 0 });
    src.ESPN = (n.articles || []).length;
  } catch (e) { src.ESPN = 0; }
  let inj = [];
  try {
    const j = JSON.parse(await text('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries') || '{}');
    inj = (j.injuries || []).flatMap((t) => (t.injuries || []).map((x) => ({ n: x.athlete?.displayName || '', tm: t.displayName || '', st: x.status || '', c: String(x.shortComment || '').slice(0, 260), at: Date.parse(x.date) || 0 })));
  } catch (e) { /* keep headlines only */ }
  const cut = Date.now() - 60 * 3600e3;
  return { v: 1, at: Date.now(), src, inj, items: items.filter((x) => !x.at || x.at > cut).sort((a, b) => b.at - a.at).slice(0, 700) };
}
module.exports = { collect, parseRss };
if (require.main === module) collect(process.argv.slice(2)).then((r) => { console.log(r.items.length, r.inj.length, r.src, r.items.slice(0, 4), r.inj.slice(0, 2)); });
