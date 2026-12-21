import test from 'node:test';
import assert from 'node:assert/strict';
import { prizeEntries,withWinnings,prizes,isIndividualPrize,roundPrizes } from '../src/lib/prizes.js';
import { seasonMoney,championshipBoards } from '../src/lib/series.js';
import { reconcileLedger } from '../src/lib/ledger.js';
import { schedule2027 } from '../src/lib/season-2027.js';

test('every individual date pays exactly two gross places with independent net awards',()=>{
  assert.deepEqual(schedule2027.filter(w=>isIndividualPrize(w.game)).map(w=>w.seasonWeek),[2,8,9,10,12,15,16]);
  for(const {game} of schedule2027) if(isIndividualPrize(game)) {
    assert.match(roundPrizes(game),/Net \$80 \/ \$50 \/ \$30 · Gross \$50 \/ \$30/);
  }
  assert.equal(prizes.cup,1200);
});
test('one gross and one net win add once each in weekly, member and commissioner views',()=>{
  const week={id:'20270614',date:'2027-06-14',seasonWeek:9};
  const award=(player_id,category,amount)=>({week_id:week.id,player_id,category,amount});
  const players=withWinnings([{id:1,name:'One'},{id:2,name:'Two'}],[
    award(1,'Auto · Net 1',80),award(1,'Auto · Gross 1',50),award(2,'Auto · Gross 2',30),
    {...award(1,'1st',60),week_id:2},
  ]);
  assert.equal(seasonMoney(players,[week],'2027')[0].totalMoney,130);
  const credits=prizeEntries(players,[week],{user:{},playerId:1});
  assert.equal(credits.length,2);
  assert.equal(reconcileLedger(credits,{playerId:'1'}).earnedCents,13000);
  assert.equal(prizeEntries(players,[week],{user:{},isAdmin:true}).length,3);
  assert.deepEqual(prizeEntries(players,[week],{}),[]);
});
test('flight winner can win gross with the same two nines, third score ignored',()=>{
  const previous=[17,18,19].map((seasonWeek,i)=>({
    week:{date:'2027-08-01',seasonWeek},
    scores:[{player_id:1,net_score:31,gross_score:34},{player_id:2,net_score:32,gross_score:i===2?19:36}],
  }));
  const [a]=championshipBoards({1:'A',2:'A'},[{id:1,name:'One'},{id:2,name:'Two'}],previous);
  assert.deepEqual(a.lowGross.map(p=>[p.key,p.gross]),[['1',68]]);
  assert.equal(a.entries[0].key,'1');
});
