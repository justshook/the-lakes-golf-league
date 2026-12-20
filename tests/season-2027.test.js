import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule2027, seasonGame } from '../src/lib/season-2027.js';
import { championshipBoards, seasonMoney, seedFlights } from '../src/lib/series.js';
import { formats } from '../src/lib/game-rules.js';

const weeks = Array.from({length:20},(_,i) => ({
  seasonWeek:i+1, date:'2027-08-' + String(i+1).padStart(2,'0'), id:20270801+i, status:'finalized',
}));
const field = Array.from({length:32},(_,i) => ({
  id:i+1, type:i===31 ? 'substitute' : 'full-time', name:'Member '+(i+1),
  weeklyMoney:{[weeks[15].id]:{prize:32-i}, 1:{old:i*100}, [weeks[16].id]:{prize:i*200}},
}));
const history = [{id:1,date:'2026-08-01',status:'finalized'},...weeks];

test('regular games remain interchangeable and the last four weeks retain their formats',()=>{
  for (const n of [1,12,16]) for (const {format} of formats.filter(f => f.format!=='championship')) {
    const game = seasonGame(n,format,'back');
    assert.equal(game.seasonWeek,n);
    assert.equal(game.format,format);
    assert.equal(game.nineHoles,'back');
  }
  assert.throws(()=>seasonGame(16,'championship','front'));
  assert.equal(seasonGame(1,null,'front').format,undefined);
  assert.deepEqual([17,18,19,20].map(n=>seasonGame(n,'individual','back').format),['championship','championship','championship','events']);
  assert.match(seasonGame(19).gameName,/makeup/);
  assert.match(seasonGame(20).gameName,/Awards Dinner/);
});

test('money lists separate years, and flight seeds include only 2027 weeks 1–16',()=>{
  assert.equal(seasonMoney(field,history,'2026')[0].totalMoney,3100);
  assert.equal(seasonMoney(field,history,'2027')[0].totalMoney,6201);
  assert.equal(seasonMoney(field,history.slice(0,1),'2027')[0].totalMoney,0);
  const assigned = seedFlights(weeks[18],[],history,field,[]);
  assert.equal(assigned[12],'A');
  assert.equal(assigned[13],'B');
  assert.equal(assigned[28],'B');
  assert.equal(assigned[29],'C');
  assert.equal(assigned[32],undefined);
  assert.deepEqual(seedFlights(weeks[18],[],history.filter(w=>w.seasonWeek!==16),field,[]),{});
  const frozen = [{...seasonGame(17),weekId:weeks[16].id,flights:assigned}];
  for (const week of weeks.slice(16,19)) assert.deepEqual(seedFlights(week,frozen,history,[],[]),assigned);
});

test('shared flight titles, skipped nine, incomplete entries, ignored third score and excluded dinner',()=>{
  const previous = [[35,36,37,39],[34,null,34],[25,33],[10,10,10,10]].map((values,i)=>({
    week:weeks[i+16],scores:values.map((net_score,j)=>({player_id:j+1,net_score})),
  }));
  const [a,b] = championshipBoards({1:'A',2:'A',3:'A',4:'B',5:'B'},field,previous.reverse());
  assert.deepEqual(a.entries.map(p=>p.rank),['T1','T1','3']);
  assert.deepEqual(a.entries[0].rounds,[35,34]);
  assert.deepEqual(a.entries[1].posted,[{label:'W17',net:36},{label:'W19',net:33}]);
  assert.deepEqual(b.entries.map(p=>p.place),[null,null]);
});

test('2027 calendar follows Mondays, skips Memorial Day, keeps July 5 and includes recorded game changes',()=>{
  assert.deepEqual(schedule2027.slice(-4).map(w=>w.date),['2027-08-09','2027-08-16','2027-08-23','2027-08-30']);
  assert.equal(schedule2027[0].date,'2027-04-12');
  assert.equal(schedule2027[7].date,'2027-06-07');
  assert.equal(schedule2027[11].date,'2027-07-05');
  assert.equal(schedule2027[7].game.format,'individual');
  assert.equal(schedule2027[15].game.format,'three-club');
  assert.equal(schedule2027.every((w,i)=>new Date(w.date).getUTCDay()===1 && w.game.seasonWeek===i+1),true);
});
