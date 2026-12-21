# Weekly games for 2027

The 2027 calendar runs on Mondays from April 12 through August 30. It skips May 31 and includes July 5. The course alternates with the calendar, including the skipped Monday. Attendance closes at noon Central on each play date. The schedule is visible under **League → 2027 schedule**.

Weeks 1–16 repeat the saved 2026 games below. In **Commissioner desk**, choose the round, change the game or nine under **Build the tee sheet**, and regenerate and publish the draft. Publishing freezes assignments and playing handicaps. Once anyone opens a card, the database locks the draw and rules.

Players record gross strokes and submit their cards. Both **Results** and **Standings → By week** use the same leaderboard. Live scores update after saves through Supabase Realtime, with a ten-second refresh as backup. The official score rows preserve individual or shared nine-hole totals. The leaderboard derives contest totals from the frozen hole cards.

## 2027 Championship and awards dinner

- Weeks 17 and 18 are August 9 and 16. Week 19 on August 23 makes up a missed nine. The first two submitted nines in schedule order count. A third card cannot replace an earlier one.
- **Standings → Championship** shows results by flight, including shared places, incomplete entries and unused cards. Week 20 on August 30 has nine separate flag contests followed by the awards dinner. The Championship remains available from that week.
- Numbered rounds credit prizes automatically. Record flag winners under **Results**. Do not repeat those awards in Accounting. The public list excludes receipts, descriptions and other ledger activity. Only winnings from Weeks 1–16 of 2027 seed flights. The database checks the first draw against that season’s paid full-time membership and money list. Subsequent draws reuse the same flights. Season winnings continue to accumulate independently.
- The 2026 standings and archived Championship remain separate. The league records winnings only. Cash transfers are separate.

## Prize schedule

At 48 × $160 after both dinners the season has $7,680. Individual weeks pay $80/$50/$30 net and $50/$30 gross, counted separately. Use all nine holes for gross. A golfer can win both. The $1,200 Ryder Cup purse splits once after Singles among distinct winning-side players in complete matches. A draw splits equally between sides. Pairs pay $70/$45/$25 per player and four-player games $55/$35/$15 per player. Threesomes split the full team purse. Pay $15 per Greenie or $25 per event flag.

Each flight awards three net places and a single gross pool equal to third net. A pays $300/$150/$75 and $75 gross, B $225/$125/$50 and $50 gross, C $125/$75/$25 and $25 gross. Use the same first two submitted nines for both categories. Credits appear on Week 19. Ties combine occupied places, then split between tied entries, then between players. Distribute spare pennies deterministically by member IDs.

The full schedule allocates $1,680 individual, $560 pairs, $1,680 four-person, $1,200 Ryder Cup, $810 Greenies, $450 Special Events and $1,300 Championship. Unawarded amounts remain unallocated. Publication checks the budget of published rounds with a Championship reserve. Recheck future weeks if changing the format mix.

## How places work

- A tied first gives both entries T1 and the next entry 3. A tie for third shows everyone tied for third.
- Live stroke play compares net strokes against par for the balls counted on the holes completed. For own-ball teams, each golfer keeps a separate card. The group finishes a hole when every required score for that hole has arrived.
- The last submission finalizes a fully submitted field. Otherwise, at **8 PM America/Chicago on the round date**, only submitted cards count. Nine saved holes without submission do not qualify. A team with three submitted players in a four-person own-ball event can compete as a threesome. Pairs must be complete. A shared scramble requires a single team submission.
- The cutoff is enforced on the server. A round with missing submissions remains open to the commissioner under **Attendance and scores → Late entry**. The board recalculates when a missing card is submitted. Previously submitted cards stay locked.
- On ordinary weeks, par-three Greenies appear separately. On Special Events Night, each of nine contests has its own result. Under **Results → Record flags**, a commissioner records a player or no winner. A flag photo must be interpreted before recording it. A submitted flag result automatically credits the award. Photo import and cash transfers are separate.

## 2026 schedule review

I checked the 20 tee sheets against the saved games, score records, and award categories in the December 20 league backup. The table uses the saved rules where they differed from the original calendar, with the 2027 decisions applied. It includes canceled formats. Weeks 6, 10 and 14 had no saved game override, so the named games come from the original calendar. The 2026 archive is left as recorded.

| 2026 week | Game | 2027 calculation |
| --- | --- | --- |
| 1 | 2-person scramble | One shared card with the scramble allowance. Rank net and show low gross. The existing four-person scramble is also available. |
| 2 | Throw Out 3 Worst Holes | Add the six smallest net hole scores, independent of par. Ranking starts at six holes. All nine are required. |
| 3 | Best Ball Shamble, canceled | Best drive, then own balls. Count one lowest net each hole. |
| 4 | Low Net Team Tournament, canceled | Count two lowest nets on all nine, using full individual handicaps. |
| 5–6 | Ryder Cup Fourball and Singles | Play net matches. Fourball uses each pair’s lower net. Compare holes won over the nine. Award one point per match or half to each side. Add Red and Blue points across dates. |
| 7 | Special Events Night | Record the flag winner on each hole. No overall places. |
| 8–9 | Low Net, week 8 canceled | Lowest net wins. Show low gross separately. |
| 10 | Player B Special | Two mulligans. Rank the resulting net scores. |
| 11 | 1-2-3 Best Ball | Add the lowest one, two, then three nets. Repeat from the first hole of the selected nine. |
| 12 | Black, White & Green | Play the tee rotation, rank net and show the lowest green-tee net total separately. |
| 13 | Pick a Player | Lock another scheduled golfer when starting. Add both net cards. Reciprocal picks form one entry. Others may choose the same partner. |
| 14 | Best Ball / Scramble / Worst Ball | Lowest net, one shared gross, highest net. Repeat three times. A shared hole propagates across cards, including late starts. No strokes apply to it. Show the lowest worst-ball total separately. |
| 15–16 | 3 Club Challenge, week 15 canceled | Three clubs plus putter. Rank net and show low gross. |
| 17 | Two Ball Low Net | Count the lower net of two players each hole. |
| 18–20 | Championship | Rank the first two submitted nines in date order within A, B and C. The third week makes up a missed round. One round alone cannot win. |

Players observe the on-course restrictions, including club choice, tee selection, mulligans and drives used. Their cards determine the competition score. A hole remains capped at par plus four. All own-ball games use the full nine-hole playing handicap, capped at 13, including the tee rotation. The league’s black-tee settings use the [CDGA Arlington Lakes ratings](https://www.cdga.org/clubs.asp?cid=571&cmd=&show=off) of 33.1/123 front and 32.9/121 back. Plus handicaps give strokes back on the easiest holes first.

## Before multiweek games

- Publish the Ryder Cup draw in playing order. The commissioner can swap entries before publication. Returning players stay on their side. Fourball needs complete opposing pairs, Singles needs opposing players. If sides are uneven, resolve attendance before publishing. Incomplete matches earn no points.
- Publish the first Championship round after the current season’s pre-Championship winnings have been recorded. The money list seeds eligible full-time members into A (1–12), B (13–28), and C (29 onward), preserving the existing weeks-played tiebreak and shared seeds. The first draw locks the flights. No money list means no Championship publication. The old season and substitutes are excluded.

## Release and verification

Apply `supabase/migrations/20261220202140_weekly_game_scoring.sql` before releasing the matching client. It extends the existing protected scorecard functions, enables scorecard change events when the Realtime publication exists, and leaves historical score and money rows untouched. The score entry cutoff is independent of the prize job. Apply the automatic league prizes migration next. Finalization, flag saves and late submissions update the money list in the same transaction. The private cron job handles missing submissions at 8 PM Central and retries five minutes later. The private prize history records changed amounts. The accounting view reads automatic awards once and does not generate cash transactions. Run `node scripts/verify-prizes.mjs` with the same PGlite setting for the full season simulation.

The live season was initialized once using the SQL printed by `node scripts/season-2027-sql.mjs`. It refuses to replace existing dates or week numbers.

Run `npm test` and `npm run build`. For the isolated database checks set `PGLITE_MODULE` to the PGlite module and run `node scripts/verify-live-scoring.mjs`. With the demo on port 5192 and `PLAYWRIGHT_MODULE` set, run `node scripts/check-game-scoring.cjs` and `node scripts/check-live-scoring.cjs`. Run `node scripts/check-live-scoring-network.cjs` for the mock transport checks and `node scripts/check-championship.cjs` for public standings. These checks use fictional golfers and local services.
