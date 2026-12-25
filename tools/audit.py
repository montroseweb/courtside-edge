"""Independent fact check. Re-derives every claim behind the legs on the board from raw ESPN logs and the raw Kalshi
snapshot, sharing no code with the app.
usage: python3 audit.py legs.json snapshot.json    legs: [{id,n,team,ev,st,k,h,sh,sn,tk,ask}]"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

legs, snap = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
WEB, SITE = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba', 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'


def get(u):
    for _ in range(3):
        r = subprocess.run(['curl', '-s', '--compressed', '-m', '20', u], capture_output=True)
        try:
            return json.loads(r.stdout)
        except ValueError:
            pass
    return None


IX = {'pts': 'points', 'reb': 'totalRebounds', 'ast': 'assists', 'stl': 'steals', 'blk': 'blocks', 'fg3m': 'threePointFieldGoalsMade-threePointFieldGoalsAttempted'}


def games(pid):
    j = get(f'{WEB}/athletes/{pid}/gamelog') or {}
    names, ev, out = j.get('names', []), j.get('events', {}), {}
    for st in j.get('seasonTypes', []):
        if 'preseason' in st.get('displayName', '').lower():
            continue
        for c in st.get('categories', []):
            for e in c.get('events', []):
                s, m = e.get('stats', []), ev.get(e.get('eventId'), {})
                if len(s) != len(names):
                    continue
                r = dict(zip(names, s))
                try:
                    if float(r.get('minutes', 0) or 0) <= 0:
                        continue
                except ValueError:
                    continue
                out[e['eventId']] = (m.get('gameDate', ''), r)
    return [r for _, r in sorted(out.values(), key=lambda x: x[0], reverse=True)]


def val(r, st):
    if st == 'dd':
        return sum(float(r[IX[x]]) >= 10 for x in ('pts', 'reb', 'ast', 'stl', 'blk'))
    return float(r[IX[st]].split('-')[0])


pids, evs = {x['id'] for x in legs}, {x['ev'] for x in legs}
with ThreadPoolExecutor(8) as ex:
    LOG = dict(zip(pids, ex.map(games, pids)))
    SUM = dict(zip(evs, ex.map(lambda e: get(f'{SITE}/summary?event={e}') or {}, evs)))
    teams = {x['team'] for x in legs}
    ROS = dict(zip(teams, ex.map(lambda t: {a['id'] for a in (get(f'{SITE}/teams/{t}/roster') or {}).get('athletes', [])}, teams)))
INJ = {}
for s in SUM.values():
    for t in s.get('injuries', []):
        for i in t.get('injuries', []):
            INJ[i.get('athlete', {}).get('id')] = i.get('status', '')
ASK = {}


def walk(o):
    if isinstance(o, dict):
        if 'ticker' in o:
            for k in ('yes_ask_dollars', 'yes_ask'):
                if o.get(k) is not None:
                    v = float(o[k]); ASK[o['ticker']] = v if k.endswith('dollars') else v / 100; break
        for v in o.values():
            walk(v)
    elif isinstance(o, list):
        # snapshot rows: [ticker, name, x, strike type, bid, ask, last, ...]
        if len(o) > 5 and isinstance(o[0], str) and o[0].startswith('KX') and isinstance(o[5], (int, float)):
            ASK[o[0]] = o[5]
            return
        for v in o:
            walk(v)


walk(snap)
bad = []
n = {'last 10': 0, 'season': 0, 'roster': 0, 'injury': 0, 'price': 0}
for x in legs:
    who = f"{x['n']} {x['k']}+ {x['st']}"
    G = LOG[x['id']]
    if len(G) >= 10:
        n['last 10'] += 1; h = sum(val(r, x['st']) >= x['k'] for r in G[:10])
        if h != x['h']: bad.append(f"{who}: last 10 app {x['h']} raw {h}")
    n['season'] += 1; h = sum(val(r, x['st']) >= x['k'] for r in G)
    if (h, len(G)) != (x['sh'], x['sn']): bad.append(f"{who}: season app {x['sh']}/{x['sn']} raw {h}/{len(G)}")
    n['roster'] += 1
    if x['id'] not in ROS[x['team']]: bad.append(f'{who}: not on that team in the raw roster')
    n['injury'] += 1
    if INJ.get(x['id'], '').lower() in ('out', 'doubtful'): bad.append(f"{who}: listed {INJ[x['id']]}")
    if x.get('ask') is not None and x['tk'] in ASK:
        n['price'] += 1
        if abs(ASK[x['tk']] - x['ask']) > 0.0051: bad.append(f"{who}: ask app {x['ask']} raw {ASK[x['tk']]}")
print(len(legs), 'legs,', len(pids), 'players; checks run', n)
print('MISMATCHES', len(bad)); print('\n'.join(bad[:40]))
priced = sum(x.get('ask') is not None for x in legs)
if priced and n['price'] < priced * 0.9:
    print(f"PRICE CHECK INCOMPLETE: {n['price']} of {priced}"); sys.exit(2)
sys.exit(1 if bad else 0)
