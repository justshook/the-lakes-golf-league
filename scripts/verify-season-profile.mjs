// Disposable PostgreSQL integration checks; no network, credentials or production schema.
// PGLITE_MODULE=/tmp/lakes-payment-test/node_modules/@electric-sql/pglite/dist/index.js node scripts/verify-season-profile.mjs
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
// Reuse the audited legacy table/role/fixture definitions, not a simplified payment schema.
const original = await fs.readFile(new URL('./verify-auth-migration.mjs', import.meta.url), 'utf8');
const fixture = original.slice(original.indexOf('await db.exec(`') + 15, original.indexOf('`);\nconst legacyBefore'));
await db.exec(fixture);
for (const name of (await fs.readdir(new URL('../supabase/migrations/', import.meta.url))).sort()) {
  await db.exec(await fs.readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8'));
}
const one = '00000000-0000-0000-0000-000000000001';
const two = '00000000-0000-0000-0000-000000000002';
const admin = '00000000-0000-0000-0000-000000000005';
async function denied(fn, pattern = /permission denied/) { await assert.rejects(fn, pattern); }
async function role(name, id='') { await db.exec(`reset role; set role ${name}; select set_config('request.jwt.claim.sub','${id}',false);`); }
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_,i)=>`$${i+1}`).join(',')}) result`,args)).rows[0].result;
for (const id of [one,two]) { await role('authenticated',id); await rpc('claim_league_player',[]); }
const photo = Buffer.from('ffd8ff'+'00'.repeat(300)+'ffd9','hex').toString('base64');
const fields = ['one@example.test','312-555-0162',photo,['4:10 PM'],'0123456',0];
const save = (patch={}) => rpc('save_season_profile', Object.assign([...fields],patch));
const read = async () => (await rpc('claim_league_player',[])).season;
await role('anon');
await denied(()=>save());
await role('authenticated',one);
await denied(()=>save(), /Paid registration required/);
await role('postgres');
await db.exec(`insert into league_private.stripe_orders(player_id,user_id,amount_cents,livemode,account_id,
  balance_fingerprint,product_id,season,registration_type,seat,status)
  values(1,'${one}',2000,true,'acct_mock','fixture','lakes-registration-2027',2027,'full-time',1,'paid'),
        (2,'${two}',2000,true,'acct_mock','fixture','lakes-registration-2027',2027,'substitute',null,'paid');`);
await role('authenticated',one);
assert.equal((await read()).complete,false);
for(const bad of [{0:'wrong@example.test'},{1:'1'},{2:null},{2:'AAAA'},{3:[]},{3:['9:00 AM']},{4:''},{5:null},{5:54.1},{5:1.01}])
  await denied(()=>save(bad), /Check |Confirm |constraint|valid league/);
assert.equal((await db.query('select count(*)::int n from league_player_preferences')).rows[0].n,0);
assert.equal((await save()).complete,true);
assert.equal((await read()).photo,photo);
assert.equal((await read()).handicap,0);
assert.deepEqual((await db.query('select availability from league_player_preferences')).rows[0].availability,['4:10 PM']);
assert.equal((await save({4:'89900',5:-1.2})).handicap,-1.2);
assert.equal((await read()).handicap_id,'89900');
assert.equal((await db.query('select handicap_used from player_scores where player_id=1')).rows[0].handicap_used,4);
await denied(()=>db.query('select * from league_private.profile_reviews_2027'));
await denied(()=>rpc('league_registration_list',[admin,true,false]));
await role('service_role');
await denied(()=>rpc('league_registration_list',[one,true,false]),/Commissioner required/);
const report=await rpc('league_registration_list',[admin,true,false]);
assert.deepEqual(report.filter(r=>r.profile_complete).map(r=>r.name),['Fixture One']);
assert.ok(report.every(row=>!row.photo && !row.email && !row.token && !row.phone));
await role('authenticated',two);
assert.equal((await read()).photo,null);
assert.equal((await save({0:'two@example.test',5:12.3})).complete,true);
await role('anon');
assert.equal((await db.query('select cdga_id from league_public_players where id=1')).rows[0].cdga_id,'');
await role('postgres');
await db.exec("update auth.users set email='updated@example.test' where email='one@example.test'");
await role('authenticated',one);
assert.equal((await read()).complete,false);
assert.equal((await save({0:'updated@example.test'})).email,'updated@example.test');
console.log('Season profile checks passed for full-time and substitute accounts, privacy, validation and atomic saves.');
await db.close();
