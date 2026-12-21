import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {prizes} from '../src/lib/prizes.js';
import {schedule2027} from '../src/lib/season-2027.js';
import {gameRules,cardHoles} from '../src/lib/game-rules.js';
import {weeklyLeaderboard} from '../src/lib/live-scoring.js';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const migration=async name=>fs.readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');
const source=await fs.readFile(new URL('verify-live-scoring.mjs',import.meta.url),'utf8');
await db.exec(source.split('await db.exec(`')[1].split('`);')[0]);
for(const m of ['20261019015334_player_accounts_attendance_permissions','20261019015737_player_ledger','20261101205048_live_scorecards','20261129183126_enforce_hole_score_cap','20261220202140_weekly_game_scoring']) await db.exec(await migration(m));
const sql=(await migration('20261221135519_automatic_league_prizes')).split('-- Supabase scheduler.')[0];
await db.exec(sql+'commit;');
const rows=async(s,a=[]) => (await db.query(s,a)).rows;
const refresh=()=>db.exec('select league_private.refresh_prizes_2027()');
await refresh();
const rates=await rows('select * from league_private.prize_schedule_2027()');
for(const {kind,net,gross,flag} of rates){
 const size=kind==='pair'?2:kind==='team'?4:1;
 assert.deepEqual(net,kind==='cup'?[prizes.cup]:(prizes[kind]?.net||[]).map(n=>n*size));
 assert.deepEqual(gross,['A','B','C'].includes(kind)?[net[2]]:prizes[kind]?.gross||[]);
 assert.equal(flag,kind==='events'?prizes.event:prizes.greenie);
}
console.log('Schema and empty settlement passed');
const rules=(w)=>schedule2027[w-1].game;
const id=w=>schedule2027[w-1].date.replaceAll('-','');
const round=async(w,game=rules(w),status='published')=>{
 const date=schedule2027[w-1].date;
 await rows('insert into public.league_rounds(week_id,date,attendance_deadline,rule_snapshot,status) values($1,$2,$2::date::timestamptz,$3,$4)',[id(w),date,game,status]);
};
async function card(w,ids,strokes,hcp=0,team=null,partner=null,game=rules(w),submitted=true){
 const data={week_id:id(w),entry_key:'k'+ids[0],team_id:team,member_ids:ids,handicap_used:hcp,holes:cardHoles(game),gross_scores:strokes,partner_id:partner,submitted_at:submitted?'2027-04-01':null};
 await rows('insert into league_scorecards(week_id,entry_key,team_id,member_ids,handicap_used,holes,gross_scores,partner_id,submitted_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',
  [data.week_id,data.entry_key,team,ids,hcp,JSON.stringify(data.holes),strokes,partner,data.submitted_at]);
 return data;
}
const finalize=w=>rows("update league_rounds set status='finalized' where week_id=$1",[id(w)]);
const book=async w=>(await rows('select player_id,category,amount::float8 paid from player_money where week_id=$1 order by 1,2',[id(w)])).map(x=>[x.player_id,x.category.replace('Auto · ',''),x.paid]);
const total=async w=>(await book(w)).reduce((s,row)=>s+row[2],0);
const fill=n=>Array(9).fill(n);
const test=async fn=>{await db.exec('begin');try{await fn()}finally{await db.exec('rollback')}};
await test(async()=>{
 await round(8);
 for(let p=1;p<=4;p++) await card(8,[p],fill(p+2),0,null,null,rules(8),p!==4);
 assert.equal((await rows("select * from league_private.prizes_2027('2027-06-08 00:59:59Z')")).length,0);
 assert.equal((await rows("select * from league_private.prizes_2027('2027-06-08 01:00:00Z')")).length,5);
 await finalize(8);
 assert.deepEqual(await book(8),[[1,'Gross 1',50],[1,'Net 1',80],[2,'Gross 2',30],[2,'Net 2',50],[3,'Net 3',30]]);
 const history=async()=>Number((await rows('select count(*) n from league_private.prize_history_2027'))[0].n);
 await refresh();await refresh();assert.equal(await history(),5);
 await rows("update league_scorecards set gross_scores=$1,submitted_at=now() where entry_key='k4'",[fill(3)]);
 assert.equal(await total(8),240);
 assert.deepEqual(await book(8),[[1,'Gross T1',40],[1,'Net T1',65],[2,'Net 3',30],[4,'Gross T1',40],[4,'Net T1',65]]);
 for(const [winner,amount] of [[1,255],[2,255],[null,240]]){
  await rows('update league_rounds set flag_winners=$1 where week_id=$2',[JSON.stringify({3:winner}),id(8)]);
  assert.equal(await total(8),amount);
 }
 await db.exec("set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true)");
 const record=amountCents=>rows('select public.record_league_ledger_entry($1)',[{id:'paid',idempotencyKey:'paid',type:'payout',reference:'example',currency:'USD',playerId:1,amountCents,occurredAt:'2026-10-01',status:'posted'}]);
 await record(10500);
});
await test(async()=>{
 for(let i=17;i<=19;i++){
  await round(i,{...rules(i),flights:{1:'A',2:'A',3:'A',4:'B',5:'C'}});
  for(let p=1;p<=5;p++)if(!(i===18&&p===2))await card(i,[p],fill(i===19&&p!==2?1:p+1));
  await finalize(i);
 }
 assert.deepEqual(await book(17),[]);
 assert.deepEqual(await book(18),[]);
 assert.deepEqual(await book(19),[[1,'A Flight · Gross 1',75],[1,'A Flight · Net 1',300],[2,'A Flight · Net 2',150],[3,'A Flight · Net 3',75],[4,'B Flight · Gross 1',50],[4,'B Flight · Net 1',225],[5,'C Flight · Gross 1',25],[5,'C Flight · Net 1',125]]);
});
await test(async()=>{
 for(const w of [5,6]){
  await round(w,{...rules(w),matches:w===5?[[[1,2],[3,4]]]:[[[1],[3]],[[2],[4]]]});
  for(let p=1;p<=4;p++)await card(w,[p],fill(p+1),0,w===5?(p<3?'left':'right'):null);
  await finalize(w);
 }
 assert.equal(await total(5),0);assert.deepEqual(await book(6),[[1,'Ryder Cup',600],[2,'Ryder Cup',600]]);
});
await test(async()=>{
 await round(7);await rows('update league_rounds set flag_winners=$1',[JSON.stringify({1:1,2:2,3:1,4:null})]);
 assert.equal(await total(7),75);
});
await test(async()=>{
 await round(13);
 for(const [p,partner] of [[1,2],[2,1],[3,1],[4,1]])await card(13,[p],fill(p+1),0,null,partner);
 await finalize(13);
 assert.equal(await total(13),280);
 assert.equal((await book(13)).filter(x=>x[0]===1).reduce((s,x)=>s+x[2],0),140);
});
for(const fmt of ['one-two-three','two-low','shamble','mixed-net','two-ball','2-person','4-person','throw-three','individual','tees','three-club','player-b']){
 await test(async()=>{
  const w=2,game={...gameRules(fmt,'back'),seasonWeek:w};
  await round(w,game);
  const size=Number(game.teamType?.[0]||1);
  const teams=[],cards=[],participants=[];
  const players=Array.from({length:4*size},(_,i)=>({id:i+1,name:'P'+i}));
  for(let t=0;t<4;t++){
   const ids=players.slice(t*size,(t+1)*size).map(p=>p.id);
   const teamId=game.teamType?'t'+t:null;
   if(teamId)teams.push({teamId,memberIds:ids,status:'complete'});
   for(const p of ids)participants.push({player_id:p,week_id:id(w),team_id:teamId});
   for(const p of ids){
    const strokes=Array.from({length:9},(_,j)=>fmt==='mixed-net'&&j%3===1?4:2+(p*7+j*j+t)%5);
    cards.push(await card(w,game.scoringMode==='scramble'?ids:[p],strokes,(p*3)%13-2,teamId,null,game));
    if(game.scoringMode==='scramble')break;
   }
  }
  await finalize(w);
  const board=weeklyLeaderboard({game,week:{id:id(w),nineHoles:'back',status:'finalized'},cards,teams,participants,players});
  const awarded=await book(w);
  for(const row of board)for(const p of row.playerIds){
   const won=awarded.find(x=>x[0]===Number(p)&&x[1].startsWith('Net'));
   assert.equal(won?.[1]??'',row.place<=3?'Net '+row.rank:'',fmt);
  }
  assert.equal(Math.round(await total(w)*100),({1:240,2:280,4:420})[size]*100,fmt);
 });
}
await test(async()=>{
 for(const item of schedule2027)await round(item.seasonWeek);
 await db.exec('select league_private.check_prize_budget_2027()');
 await assert.rejects(()=>rows("update league_rounds set rule_snapshot=$1 where week_id=$2",[{...gameRules('4-person'),seasonWeek:2},id(2)]),/season budget/);
});
// Simulate an entire season in one database, including signed-off team purses,
// a three-player group, shared awards, two-event flags, and the final flight field.
await test(async()=>{
 for(const {seasonWeek:w,game:base} of schedule2027){
  const game={...base};
  if(w===5)game.matches=[[[1,2],[3,4]]];
  if(w===6)game.matches=[[[1],[3]],[[2],[4]]];
  if(game.format==='championship')game.flights={1:'A',2:'A',3:'A',4:'B',5:'B',6:'B',7:'C',8:'C',9:'C'};
  await round(w,game,'draft');
  await rows("update league_rounds set status='published' where week_id=$1",[id(w)]);
  const n=game.format==='championship'?9:game.format==='2-person'?6:game.teamType==='4-person'?11:4;
  if(game.format!=='events') for(let p=1;p<=n;p++){
   const team=game.teamType?'t'+Math.floor((p-1)/Number(game.teamType[0])):null;
   if(game.format==='2-person' && !(p%2))continue;
   await card(w,game.format==='2-person'?[p,p+1]:[p],fill(2+p%4),0,team,game.format==='pick'?(p===1?2:1):null,game);
  }
  await finalize(w);
  const flags=Object.fromEntries(cardHoles(game).filter(h=>game.format==='events'||h.par===3).map(h=>[h.number,1]));
  await rows('update league_rounds set flag_winners=$1 where week_id=$2',[flags,id(w)]);
  const expected=game.format==='events'?225:w===19?1345:w===17||w===18||w===5?45:w===6?1245:game.teamType==='4-person'?465:game.format==='pick'||game.teamType==='2-person'?325:285;
  assert.equal(Math.round(100*await total(w)),expected*100,'Week '+w);
 }
 await refresh();
 assert.equal((await rows('select sum(amount)::float8 dollars from player_money'))[0].dollars,7680);
 console.log('20-week season passed at exactly $7,680');
});
await test(async()=>{
 await db.exec('set local role authenticated');
 await assert.rejects(()=>refresh(),/permission denied/);
});
await db.close();
console.log('Automatic payouts passed: all formats, schedule cap, ledger, cutoff, independent gross/net, flags, attendance, ties and correction retries.');
