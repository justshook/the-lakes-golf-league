# Weekly games for 2027

In **Commissioner desk → Add round**, select a game and the front or back nine. To change an existing week, choose that round, change the game under **Build the tee sheet**, and regenerate and publish the draft. Publishing freezes assignments and playing handicaps. Once anyone opens a card, the database locks the draw and rules.

Players record gross strokes and submit their cards. Both **Results** and **Standings → By week** use the same leaderboard. Live scores update after saves through Supabase Realtime, with a ten-second refresh as backup. The official score rows preserve individual or shared nine-hole totals. The leaderboard derives contest totals from the frozen hole cards.

## How places work

- A tied first gives both entries T1 and the next entry 3. A tie for third shows everyone tied for third.
- Live stroke play compares net strokes against par for the balls counted on the holes completed. For own-ball teams, each golfer keeps a separate card. The group finishes a hole when every required score for that hole has arrived.
- The last submission finalizes a fully submitted field. Otherwise, at **8 PM America/Chicago on the round date**, only submitted cards count. Nine saved holes without submission do not qualify. A team with three submitted players in a four-person own-ball event can compete as a threesome. Pairs must be complete. A shared scramble requires a single team submission.
- The cutoff is enforced on the server. A round with missing submissions remains open to the commissioner under **Attendance and scores → Late entry**. The board recalculates when a missing card is submitted. Previously submitted cards stay locked.
- On ordinary weeks, par-three Greenies appear separately. On Special Events Night, each of nine contests has its own result. Under **Results → Record flags**, a commissioner records a player or no winner. A flag photo must be interpreted before recording it. No messaging service, photo import, money award, or payment is triggered by the scorecard.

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

Apply `supabase/migrations/20261220191805_weekly_game_scoring.sql` before releasing the matching client. It extends the existing protected scorecard functions, enables scorecard change events when the Realtime publication exists, and leaves historical score and money rows untouched. The player app does not require a scheduled job to close entries.

Run `npm test` and `npm run build`. For the isolated database checks set `PGLITE_MODULE` to the PGlite module and run `node scripts/verify-live-scoring.mjs`. With the demo on port 5192 and `PLAYWRIGHT_MODULE` set, run `node scripts/check-game-scoring.cjs` and `node scripts/check-live-scoring.cjs`. Run `node scripts/check-live-scoring-network.cjs` for the mock transport checks. These checks use fictional golfers and local services.
