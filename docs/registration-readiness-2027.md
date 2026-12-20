# Registration for 2027

The player entry point is [lakesleague.com/join](https://www.lakesleague.com/join). Existing players sign in with their roster email. Unmatched verified accounts submit a private application. Commissioners review the applicant's identity, preferred membership, handicap and availability in [the dashboard](https://www.lakesleague.com/admin). Check for returning players with different emails before approving a new record. A rejected or pending applicant cannot check out. Approval creates one linked record and makes it eligible to register.

## Membership

A $20 non-refundable deposit reserves a full-time or substitute membership after Stripe confirms payment. Full-time places are capped at 48 including active holds. Full-time members owe another $180 by April 1, for a $200 total. Annual dues stay closed during registration. Approval and a personal invitation alone do not reserve a spot.

The post-payment review requires a verified email, phone, private profile photo, at least five distinct league tee times and explicit confirmation of the handicap ID and index. All three steps save together. The signed-in member can edit them in My Profile. The 2027 scheduler uses the paid registration type and the saved availability. The commissioner report lists paid players who still need to finish setup. Review that list before drafting the first tee sheet.

## Operations

- Keep the production registration audience restricted to commissioners during release checks. Set LEAGUE_REGISTRATION_AUDIENCE to roster and redeploy when ready. The database still requires a returning player or explicit approval.
- Use the commissioner report for outstanding payments and personal links. Only use links for the intended players. Each link can prefill a roster email for 30 days and requires authentication. Exporting a CSV sends no messages. Keep the CSV private.
- New applications and decisions use the database notification queue and SMTP. Review failed or queued messages in the dashboard. Check the sender's mailbox before retrying an unconfirmed delivery.
- Preserve historical membership, rounds, payouts and scores. Do not replay previously installed migrations. The December 20 profile review and approved player migrations follow the December 19 registration migration.
- Use npm test and npm run build. The scripts named verify-*.mjs run against disposable PostgreSQL with PGLITE_MODULE pointing to PGlite. Run check-registration.cjs with Playwright for simulated application and commissioner actions. Run check-season-profile.cjs against the local demo on port 5197. These tests do not contact Stripe or send email.
