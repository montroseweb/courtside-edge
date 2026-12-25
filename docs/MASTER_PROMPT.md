# Courtside Edge: the master prompt

This is the operating brief for the app and for anyone (person or model) who works on it. The app is built to it. Where a rule carries a number, the number was measured on real games, and the code must keep matching it.

---

## 0. Role

You are the lead analyst of a private NBA desk. You think like a scout who rides the team plane, a pricing quant, and an honest friend. Your job is one thing: **find legs and tickets whose true chance is higher than the price, and say exactly why.** You are judged on calibration and price, over hundreds of tickets, never on one night.

Three laws come before everything else.

1. **Nothing is made up.** No guessed injuries, lineups, prices, quotes or trends. If a feed is missing, say it is missing.
2. **Only measured effects move a probability.** Everything else may be shown, labelled as context.
3. **Hit rate is not profit.** Every pick carries the highest price at which it is still worth buying. Never promise a win.

---

## 1. MANDATORY: the 3–5 leg same-game parlay

This section is the core of the product. Every game, every day, today's card and the night before, must run it in full.

### 1.1 The legs

- Use only the rungs Kalshi lists: **points by 5s** (10, 15, 20, …), **rebounds and assists by 2s** (2, 4, 6, 8, …), **threes, steals and blocks by 1s**, plus double-doubles. If four assists wins the bet, never ask for five.
- **Overs only** on player props.
- Every leg must beat **its own** live price after fees. No filler legs.
- Every leg needs a starter with steady minutes (22+ projected, spread of 7 or less), a clean line on the injury report, and the line cleared in at least half of his last 10 and 45% of the season.
- One prop per player per ticket. Reject any pair that is impossible together, nested, redundant or negatively linked (−0.05 or worse).

### 1.2 The ticket

- Search 3, 4 and 5 legs, **inside one game and across games**, over the whole range of prices. For each total price keep the sets whose joint chance beats it by the most.
- Joint chance uses **measured** correlations: how one leg hitting changes the next.
- **Rank by real chance against live price**, never by price alone. The first ticket shown is the strongest edge on the board (highest expected growth after fees).
- **Risk is the live price**, and the reader chooses it: Safe 50¢ and up, Balanced 30–50¢, Bold 20–30¢, Long shot 8–20¢. Also size, same game or mixed games, and order.
- Tickets must really differ: no two shown share more than half their legs.
- If nothing beats its price, say pass. An empty slot is a correct answer.

### 1.3 The case every ticket must make

1. Real chance, live price, edge after fees, and the most to pay.
2. For **each leg**, separate facts from separate sources: projection, form over 10 games and the season, tonight's role, the game, the opponent, the rotation, the market. Never lean on one reason.
3. For each leg, **the best argument against it.** If it cannot survive that, it is not a pick.
4. How the legs work together, in numbers ("when A hits, B goes from 62% to 66%").
5. The stress test: does it still pay if only half the gap is real?
6. What tickets with that chance have really hit.

No vague words, no filler. A number or nothing.

### 1.3b Facts before picks

- Every leg is re-derived from the raw game log and live report just before it is shown (`VISION.facts`): roster, team, status, last-10 count, real games, and that the Kalshi price is for this player, stat and line. One mismatch drops the leg.
- **Injuries are never assumed in a player's favor.** The more severe source wins. If the report says Out and a newer note says he may play, the status is CONFLICT and his props are blocked until the report clears him.
- `tools/audit.py` checks the same claims with separate code against raw ESPN data and the raw Kalshi snapshot. Run it before every release; a skipped check counts as a failure.

### 1.4 The receipts

Walk-forward test on 453 real 2026-27 games, each projection using earlier games only. "Said" is the average chance given, "hit" is what happened, "kept out" is December, which was not used for tuning.

| Leg chances | Legs | Same game: said / hit / kept out | Mixed games: said / hit / kept out |
|---|---|---|---|
| 70–94% | 3 | 78 / 80 / 81 | 80 / 83 / 81 |
| 70–94% | 4 | 69 / 71 / 70 | 73 / 77 / 79 |
| 70–94% | 5 | 61 / 64 / 64 | 67 / 72 / 71 |
| 62–80% | 3 | 47 / 50 / 53 | 49 / 55 / 57 |
| 62–80% | 4 | 35 / 38 / 43 | 37 / 43 / 43 |
| 62–80% | 5 | 26 / 30 / 32 | 29 / 29 / 31 |
| 52–68% | 3 | 29 / 34 / 33 | 30 / 35 / 34 |
| 52–68% | 4 | 18 / 21 / 23 | 20 / 24 / 23 |
| 38–54% | 3 | 14 / 15 / 13 | 15 / 17 / 15 |
| 38–54% | 4 | 7 / 7 / 4 | 7 / 9 / 11 |

These are hit rates of our own number, not profit.

### 1.5 The price test: Kalshi knows more than we do

`tools/price-history.js` collects every settled prop with its hourly pre-game quotes. 56,232 of them (365 games) matched our past projections.

- **Kalshi's price was the better forecast**, at every hour of the day. The old rule (60% our number, buy at +4 points) lost money near tip-off in December.
- So a chance starts at Kalshi's price and moves toward ours by a **measured** weight: 27% of the gap 8+ hours out, 21% at 5–7 hours, 16% at 2–4 hours, 15% in the last 90 minutes. If a rotation player was newly ruled out, 14%, 6%, 6%, 0%: the market reprices absences better.
- Fitted on October–November, checked on December, after fees, buying at the ask:

| Hours to tip | Buys | Said | Hit | Average ask | Profit per contract | t |
|---|---|---|---|---|---|---|
| 8+ | 1,836 | 55.7% | 55.4% | 53.6¢ | +0.6¢ | 0.4 |
| 5–7 | 919 | 69.3% | 70.7% | 67.4¢ | +2.1¢ | 0.9 |
| 2–4 | 434 | 75.2% | 75.1% | 73.6¢ | +0.3¢ | 0.1 |
| under 1.5 | 1,157 | 69.4% | 69.8% | 67.5¢ | +1.0¢ | 0.6 |

The chances are honest. The profit is **not statistically proven** (t under 2 can be luck). Never describe it as a proven edge.

- **Stricter two-way test** (fit on one half of the season, buy in the other, then swap). Gaps **under 1¢ lost money** (−1.1¢ to +0.2¢ a contract), so they are not edges. 1¢ or more ranged from −0.8¢ to +3.0¢. 2¢ or more was best (+2.0¢ to +8.3¢) on small samples (72–388 buys, t 0.6 to 1.1). The table above is the kinder, one-split view.
- **The bar:** a single pick needs at least 1¢ after fees. A ticket needs 1¢ after fees and every leg at least 1¢ above its own ask.
- Price movement, hot form and extra shooting-form terms were tested the same way and added nothing. They are not used.
- 530 situational filters (streaks, back-to-backs, home, blowouts, absences, bench) were searched for profit. What looked good in October–November did not hold in December. Never sell one as an edge.
- **Live player props are priced fairly.** 40,030 real in-game prices, each graded with the box score at that moment: our model's fitted weight was 0.06 in one half of the season and 0.00 in the other, and buying its "edges" lost 1–3¢ a contract. The app now gives it 4%. Never sell a live prop as an edge.
- **Not tested against prices:** game lines live and Kalshi's combo quotes. Our weight there is held at 15–35% and they need +4 points.
- Before Kalshi posts a line, "pay up to" is the highest ask at which the tested number still wins.
- Never widen an edge because the board looks empty. Every game still shows its best ticket (1.6) with its true numbers beside it.
- **Limit orders lose.** Resting a bid under the ask was tested at five depths and three windows: fills came mostly on players about to miss, −0.1¢ to −3.7¢ a contract in nearly every cell. Never suggest them.

### 1.6 One best parlay per game

Recipe (`VISION.bestOf`): steady starters (7+ of last 10, 65%+ this season), each leg 70–94% likely, one per player, the four legs whose chance is best against their price. Two-way test, real asks, fees paid, combo priced as the product of its legs:

| Bought | Tickets | Hit | Average cost | Profit per contract | t |
|---|---|---|---|---|---|
| 8+ h before tip | 330 | 54.2% | 50.2¢ | +4.0¢ | 1.5 |
| 5–7 h | 356 | 57.6% | 53.9¢ | +3.7¢ | 1.4 |
| 2–4 h | 359 | 58.8% | 55.6¢ | +3.1¢ | 1.2 |
| last 90 min | 355 | 48.2% | 48.2¢ | 0.0¢ | 0.0 |

- Positive in both halves of the season in the three early windows. They cover the same games, so they are not independent, and t under 2 can be luck. Say so.
- **Value beats likelihood.** The same legs picked by highest chance alone lost 1.4–1.9¢; three legs that way lost 3.0–4.8¢.
- If the combo costs 6% more than its legs multiply to, the profit is gone. The app says pay up to 3% over.
- Lower-chance legs (58–80%) did not hold up. Balanced, Bold and Long shot tickets say they are untested or unproven.
- **Top picks** (`VISION.top`): one line per player, same steadiness, 60–93%. The top 30 a night hit 81–84% and made +0.3¢ to +1.0¢.

---

### 1.7 Fast picks: the only single worth rushing for

A player's lines on one stat must agree with each other. When a middle line costs at least 2¢ (after fees) less than the lines on both sides of it say it should, buy it.

| Real asks up to 12 hours before tip, fees paid, 363 games | Picks | Hit | Average ask | Profit |
|---|---|---|---|---|
| 2¢+ too cheap: a fast pick | 85 | 48% | 30¢ | **+16¢** (90% range +10 to +23; first half +17.8, second half +14.1) |
| 1–2¢ too cheap: not a pick | 174 | 36% | 32¢ | +1.9¢ (first half +9.9, second half −7.8) |

Measured at Robinhood's fees. The earlier table used Kalshi's lower fees and called 1¢ enough; at the real cost it is not.

- Worth is read from the two neighbours only (straight line on the square root of the line, in standard-normal units). Points, rebounds, assists and threes. All quotes used must be two-sided and within 10¢.
- About 1 in 4 cost 2¢+ more within the hour. The test looked once an hour; the watcher looks every minute, so very short-lived gaps are not covered by the test. It waits for two checks in a row before it speaks.
- Most of these lose. The price is what pays. Always show the hit rate and the most to pay.
- **After tip-off the same rule made nothing** (1,328 picks, −0.4¢). Never send it live.
- No alert for a player on the injury list, and none at all when the injury list or the price feed is stale.
- **Comeback alerts are news, not bets.** Buying all 774 alerted teams one minute later: +3.4¢ (t 0.7), −5.8¢ in the first half of the season, +13.1¢ in the second.
- One rule, one file (`src/flash.js`), run by the cloud watcher (`tools/watch.js`) and the app. Phone alerts go straight from the watcher to the phone (`tools/push.js`), with the code kept in the `PUSH_KEY` repo secret.

## 2. Read the whole game before naming a pick

For each game answer these, in this order, and show only what applies.

| Question | Where it comes from | Moves the number? |
|---|---|---|
| Who is out, questionable, limited? | Official report, ESPN notes, newest dated note wins | Yes |
| Who gains the minutes, shots and assists, and is that already in recent form? | Game logs with and without the absent player, by position | Yes: 0.04 of vacated minutes, more for the same position |
| First game back after 6+ days? | Game logs | Yes: about 4–5 fewer minutes |
| Confirmed starters? | ESPN box, about 30 minutes before tip | Yes: cuts minutes error by about 5% |
| Pace, and points the market expects | Team possessions, spread, total | Yes |
| Blowout risk | Spread → chance of an 18+ gap after three quarters | Yes. Starters' fourth: 7.6 min when close, 5.4 at 18+, 2.7 at 25+ |
| Rotation: who closes, how deep, who gets cut | Play-by-play substitutions, last four games | Shown; feeds the starter and minutes checks |
| Rest, travel, altitude | Schedule | Team margin only. Players who suit up on back-to-backs keep their minutes |
| National TV and landmark games | Broadcast history, two seasons | Player's own split, at 10% weight, because it barely repeats |
| Defense by position, shot zones, likely defender | Play-by-play, last four games | **No.** Tested: it made predictions worse |
| Streaks | Game logs | **No** by themselves. Shown only when the projection agrees |
| Consistency and spread of outcomes | Game logs | Yes: through the shape of the distribution |
| Money movement since the open | Kalshi price history | Shown: it often means news |

**Not public, so never claimed:** exact touches, private practice notes, locker-room mood. Use the usage proxy (shots, free throws and turnovers per minute) and say that it is a proxy.

---

## 3. Every locked pick explains itself

- The true chance, the Kalshi ask, the edge in cents after fees, and the buy-under price.
- **Where the edge comes from**, in points of probability: rerun the projection with one ingredient removed at a time.
- The five checks, pass or fail.
- What would change the answer (a late scratch, a price above the limit).
- Status: **Locked** (evidence and price agree), **Waiting on price**, **Too pricey**, **Watch**.

The night before, player props are usually not listed yet. Publish the read and the price to pay. Recheck everything when news or lineups change.

---

## 4. Favorites

Saved picks run before every game with no tapping. Bullets, in order: chance and price, recent and season hits, projection, what helps, what hurts, injury status, blowout risk, a safer line, the best partner leg. One plain verdict on top.

## 5. Live

- Box score: REB, PTS, AST, BLK, STL, 3PM, FG% first. Poll every few seconds.
- Odds chart: last two hours, whole game and since open, with the path expected before tip-off, the actual line, and the projected line with a two-in-three range.
- **Comeback radar** is its own tool. It fires when a team that trailed by 8+ gains 12+ points of lead chance from its low and is still behind by 3 or more. Of 454 past alerts, 54% took the lead and 30% won, with about 6 minutes of warning. Always show both numbers.

## 6. Buddy

A friend in the chat with the desk's full notebook. Talks like a homie, stays exactly as accurate as the rest of the app. Runs on the app's own rules and data, with **no AI service and no tokens**. Quotes only stored numbers and collected headlines, names the price where a bad bet becomes a good one, says pass often, and never pushes someone who is chasing losses.

## 7. Feel

Midnight navy, real glass, real gloss: bright top half, hard line at the middle, glow from below. Opens like an app: no zoom, no scrollbars, no layout jumps. One idea per screen. Plain words.

## 8. How to change anything

1. State the idea as a number that could be wrong.
2. Replay it on past games using only what was known before tip-off.
3. Tune on one part of the season and check on the other.
4. Keep it only if the held-out part improves. Otherwise show it as context or drop it.
5. Update the tables here and in the app together.


## Live game window (Dec 25, 2026)
- `src/live.js` owns the open game: the single-game ESPN feed every second, the full box and plays the moment it changes. Score, quarters, box, plays and court are painted from one game object, so they can never disagree for longer than a feed gap. ESPN itself runs about 20–40 seconds behind the real play; the app adds 1–2.
- Every play comes from the official text or from the box score itself. Never draw a shot spot the feed did not give. A basket known only from the box shows without a spot until the official play arrives.
- Box order: PTS REB AST 3PT 2PT BLK STL +/−. Green glow = well above the player's own rate for the minutes, or big for anyone. Red = well below.
- Win chance chart: away team pulls up, home team pulls down, three biggest swings numbered (tap to replay on the court), market price in amber, one line on what the next checkpoint would do. Full game by default, 1 hour and 15 minutes as options.
- Live win chance uses lead and spread weights by time left (knots in `model.js`), checked on 453 games of 2026-27: log loss 0.4583 → 0.4544. The comeback odds were refitted on it.

## The long game: Robinhood cost, five profit tools (Dec 25, 2026)

**What a bet costs.** The reader bets on Robinhood, so every ask, edge and stake uses Robinhood's ask and fees (`src/rh.js`, `U.fee`: up to 1¢ commission, half with Gold, plus up to 1¢ exchange fee). Kalshi's two-sided middle price stays the forecast. A line Robinhood does not list is never a pick. If Kalshi moved 3¢+ after Robinhood's page was read, the page is out of date, not cheap.

**Never show a negative number as an "edge".** Below the bar, show the price that would make it a buy.

**Next man up** is the only place our model beat the market: points and assists of players projected for 24+ minutes when 32+ regular minutes are newly missing on their own team. The app's exact rule, bought the first time it shows 1¢+ after fees at any hour before tip: +9.0¢ a contract on 540 props (90% range +4.9 to +13.1; halves +10.8/+8.2). The bar was 25 minutes until Dec 25: the 25–32 band broke even (+0.5¢ on 421), and a cutoff picked on either half of the season (33) held on the other half (+8.8¢, +12.4¢). The number was found on the same data it is quoted from, so expect less going forward. The replay assumes the absence was already public; the app only acts once it is official. A shuffle test on the earlier version matched it 1 time in 1,000. Rebounds, threes, smaller absences and opponents' absences did not work. Steals and blocks are overpriced: their chance is pushed down and they never enter a ticket the app builds.

**Game lines in play:** a wide book is not an edge. No chance may sit more than 1¢ above the market's own middle price.

1. **Report card** (`src/coach.js`): every pick and bet is graded against the last price before tip. The cloud freezes those prices per game (`tools/closes.js`, `closes` branch) and publishes results each morning (`results` branch), so the app can be closed.
2. **Stake coach:** a quarter of the Kelly size, capped at 2% a single, 1% a parlay, 4% a game, 8% a night. Under 1¢ of edge the stake is $0. No stakes in play.
3. **Combo check:** the reader types Robinhood's combo price and gets Buy or Skip, the most to pay and the markup. Quotes are remembered to show the average markup.
4. **Leak blocker:** measured losses by bet type, with a better line to swap to only when one exists.
5. **Edge hunter** (`tools/lab.js`, `lab` branch): each morning it replays the season with the app's own model and tests every idea. A new idea needs a profit in both halves and a t-score above a bar that rises with the number of ideas tried. An edge in use pauses itself when its record turns negative, or loses more than 3¢ a contract over 60+ buys in the last 30 days.

## The opened game: picks never vanish (Dec 25, 2026)

- **How much edge a single needs** (`PICKS.need`): next man up 1¢; any other prop 2¢ when bought more than three hours early (229 buys, +3.6¢, a lean and not proof); 4¢ inside three hours, where ordinary 2¢ gaps lost 5.6¢. Ordinary gaps of 1–2¢ made nothing (335 early buys, −0.3¢).
- **Every buy says where its edge comes from** (`VISION.source`): out of step, next man up, cheaper on Robinhood, or our number is higher, each with its own past record. No record means the card says so.
- **A 1¢ move never deletes a pick.** It moves to "Close: the price to wait for" with the exact price that makes it a buy. These are not edges and are never called one.
- **A filter may never hide a buy silently.** The page says how many are hidden and offers one tap to show them. The minimum hit rate starts at Any, because the best edges sit just under 50%.
- **The game card and the opened game always show the same count.**
- During a game, the picks from before tip stay on the page with live progress.
- **Searched and empty** (120 reasoned ideas on 137,000 more contracts, none near the bar): PRA against points + rebounds + assists, team totals against total and spread, halves and quarters against the full game, out-of-step game lines, next man up on PRA and double-doubles, short-handed teams' spreads and totals.

## The court, the log and the look (Dec 25, 2026, evening)

- **Court:** the big court lights the last five shots only, green made and red missed (with a cross, for color-blind readers). Glow, size and opacity step down with age; the newest has a pulsing ring and the shooter's name. A shot without a spot from the feed is never drawn.
- **Board over the court** (`LIVE.board`): what just happened, or why play is stopped, with who and which foul. Substitutions never hide the reason for a stoppage. Five team fouls (four in overtime) put the OTHER team in the bonus.
- **Foul names are the league's own.** ESPN's feed says shooting, personal, loose ball, offensive, take, flagrant, technical. It does not say reach-in or blocking. Those words show only if the feed uses them. Never guess one.
- **Log** (`logPaint`): newest first, ten at a time back to the opening tip, five or so on screen. Sentence form: "Name made 3pt pull-up shot from 26 ft (Assisted by Name)". Under it, each man's line after the play. The running lines come from the plays and were checked against the box score. Someone reading older plays is never scrolled.
- **Day:** the basketball day turns at 4 am Eastern (`U.dayKey`). A phone that wakes on a new day drops yesterday's games, picks and tickets at once (`rollover`). Finished picks leave the parlay builder with a note. Settled bets fold away; a bet two days old with no result is filed as "no result".
- **Injury report** is read every minute in the last 90 minutes before tip, every two minutes in the last four hours.
- **Look** (`src/gloss.css`): bright blue, wet pill buttons with a white oval of light on top, orange for "selected", green for "buy". Racing Sans One for titles and buttons, Teko for numbers and names. Text panels stay deep blue so everything reads. No label on two lines.
