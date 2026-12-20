# Lakes League 2027 registration review

Checked December 20, 2026. Production is limited to commissioner checkout. The signed-out homepage and [/join](https://www.lakesleague.com/join) both returned HTTP 200 in mobile Chrome. The production build [on Vercel](https://vercel.com/justin-shooks-projects/the-lakes-golf-league/DvAquwWHnPvXfcvEc6UKP1gW49f7) passed its live deposit preflight and reported commissioner access and annual dues closed. The source includes work missing from [GitHub main](https://github.com/justshook/the-lakes-golf-league/tree/7fc6976973023c49983a3dc217be6126f2f0fcf7). A deployment straight from that commit would lose the registration and receipt changes.

## Before sending invitations

1. Reconcile the local branch `review/season-signup` with main before deploying. Its first commit restores the differing production files verified against Vercel file hashes. Its second restores the two missing registration migrations. Both are already applied on the live database. Do not replay them.
2. Verify the hosted migration history and back up the database. The only expected new migration is `20261220151627_season_profile_review.sql`. Test the upgrade first with a staging database and synthetic paid-order fixtures. Verify the new profile flow with a non-admin account, including a real email change and return to the app. The local demo simulates payment, uses sample accounts and does not send email.
3. Check the roster email for the excluded returning substitute. Of 52 returning players, one full-time player has paid the $20 deposit, 50 other players have usable email addresses and one needs a correction. Four have no phone and seven have no handicap ID. The separate preview test player is excluded from registration. Review its remaining visibility on the historical roster before deleting or modifying records.
4. Decide whether brand-new golfers may apply. The current checkout accepts only the returning roster. The local review preserves that rule. If opening to new golfers, add a commissioner approval path that makes them eligible for the current deposit without overwriting historical players. The older draft PR uses a different fee model.
5. After approving the release, apply the verified new migration before deploying the app. Keep checkout restricted during validation. Confirm the live administrator sees the existing payment and can complete the profile without paying again. Check that an unpaid member cannot save a paid review. Confirm existing-password, password setup and Google sign-in paths.
6. To launch to the returning roster, set the production registration audience to `LEAGUE_REGISTRATION_AUDIENCE=roster` and deploy the reviewed source. Keep annual dues closed. Verify the commissioner report shows live and open with 47 of 48 full-time places remaining, adjusted for later payments. Check ordinary player access before sending links.
7. From the dashboard, review invitations and export the private CSV for the unpaid players. Export does not send mail. Send each player only their own link. The link can reveal the roster email for 30 days and still requires sign-in. Do not share the CSV. Monitor paid players whose profiles remain incomplete.

## Before the first tee sheet

There are no 2027 rounds in the league rounds table. The current scheduler reads historical player types and the new membership selection lives on paid orders. Use the current paid roster and 2027 membership choices for scheduling, exclude the preview account and preserve past results. Create rounds, games and attendance deadlines, then verify full-time and substitute assignments. The separate $180 full-time dues flow is closed and the current production preflight enforces that during registration. Plan its later release before the April 1 due date.

## Local verification

The three-step profile review is a local change. Paid members confirm their verified email and phone, add a private photo, select at least one tee time, and explicitly confirm or edit their GHIN/CDGA ID and 18-hole index. The save is atomic. An incomplete player is directed back to setup on the next signed-in visit. Account recovery, privacy, receipts and commissioner access remain available. Handicaps are self-reported. An external handicap provider is not queried.

- The 89 unit tests and the Vite build passed. The production-only environment preflight runs on Vercel. Local builds still show a bundle-size warning.
- Disposable PostgreSQL passed auth, scoring, object privilege, payment and profile review checks, including rejection and rollback cases. Run the scripts matching `scripts/verify-*.mjs` with `PGLITE_MODULE` pointing to the installed PGlite module.
- The local Chrome demo passed the registration and edit flow at 320, 390 and 1280 pixels. Run `npm run dev:demo -- --host 127.0.0.1 --port 5197` and `node scripts/check-season-profile.cjs` with Playwright available. Use the sample Google button to preview a fictional registration.
- No new live payment, email, invitation export, deployment, production database write, GitHub push, merge or closure was performed.

## Pull requests

Each open PR produced conflicts in a local merge simulation with main on December 20.

| PR | Recommendation |
| --- | --- |
| [94 · League signup and approval](https://github.com/justshook/the-lakes-golf-league/pull/94) | Hold for the new-player decision. It routes full-time applicants to $180 dues and exempts substitutes. Current registration takes a $20 deposit from both. Preserve the approval workflow separately if needed. |
| [84 · Weekly tee signup lock](https://github.com/justshook/the-lakes-golf-league/pull/84) | Close. It changes retired screens. The current attendance deadline and published tee-sheet workflow cover routine cutoffs. Request a separate commissioner override if needed. |
| [81 · Individual team type](https://github.com/justshook/the-lakes-golf-league/pull/81) | Close. The current weekly game mapping already preserves a saved null team type. |
| [71 · Substitutes and Week 6](https://github.com/justshook/the-lakes-golf-league/pull/71) | Close. It hardcodes prior-season players and an old tee sheet. |
| [16 · Game description size](https://github.com/justshook/the-lakes-golf-league/pull/16) | Close. The targeted HomePage was removed. |
