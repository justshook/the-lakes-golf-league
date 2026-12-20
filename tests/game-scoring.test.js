import test from 'node:test';
import assert from 'node:assert/strict';
import { formats, cardHoles, gameRules, freezeParticipants } from '../src/lib/game-rules.js';
import { weeklyLeaderboard, pastCutoff, scoreEntryStatus } from '../src/lib/live-scoring.js';
import { roundComplete } from '../src/lib/game-scoring.js';
import { cupDraw, cupResults, championshipBoards, seedFlights, earlierRounds } from '../src/lib/series.js';
import { attachTeams } from '../src/lib/teams.js';
import { generateWeekSchedule } from '../src/lib/scheduler.js';

function fixture(format, size = 4, nine = 'front') {
  const game = gameRules(format, nine);
  const players = Array.from({length:size}, (_,i) => ({id:i+1, name:'Player '+(i+1), handicap:8+2*i, availability:['4:00 PM','4:10 PM'], type:'full-time'}));
  const id = '20270510';
  const teeSheet = attachTeams({weekId:id,game,teeSheet:[{time:'4:00 PM',players:players.map(p=>p.id)}]});
  const week = {id, date:'2027-05-10', gameFormat:format, status:'published', isScoringSupported:true, teeSheet, nineHoles:nine};
  const participants = freezeParticipants({weekId:id,teeSheet,game,players});
  const holes = cardHoles(game);
  const units = game.scoringMode === 'scramble' ? teeSheet[0].teams.map(t => t.memberIds) : players.map(p => [p.id]);
  const cards = units.map((ids,i) => ({week_id:id, member_ids:ids, holes, handicap_used:0, entry_key:String(i),
    gross_scores:holes.map(h => h.sharedGross ? h.par : h.par+i), submitted_at:'2027-05-10'}));
  return {week, game, participants, players, cards, closed:false};
}
for (const {format} of formats) test(format + ' runs on either nine independent of week number', () => {
  for (const nine of ['front','back']) {
    const data = fixture(format,4,nine);
    if (format === 'pick') data.cards.forEach((c,i)=>c.partner_id = (i^1)+1);
    const rows = weeklyLeaderboard(data);
    if (format === 'events') { assert.equal(rows.length,0); continue; }
    assert.equal(rows[0].rank,'1');
    assert.ok(rows.every(r => r.finished && r.thru === 9 && Number.isFinite(r.total)));
    assert.equal(rows[0].details[0].number, nine === 'back' ? 10 : 1);
    const other = structuredClone(data);
    other.week.id = '20270712';
    for (const row of [...other.cards,...other.participants]) row.week_id = other.week.id;
    assert.deepEqual(weeklyLeaderboard(other).map(r => r.total), rows.map(r => r.total));
  }
});
test('net tie skips second, incomplete and unsubmitted cards cannot place at the cutoff', () => {
  const data = fixture('individual');
  data.cards[1].handicap_used = 9;
  data.cards[3].submitted_at = null;
  data.cards[3].gross_scores = [1,...Array(8).fill(null)];
  assert.equal(roundComplete(data.participants,data.cards),false);
  assert.equal(weeklyLeaderboard(data)[0].playerId,'4');
  const result = weeklyLeaderboard({...data,closed:true});
  assert.deepEqual(result.map(r=>r.rank),['T1','T1','3','—']);
  assert.equal(result[3].status,'Did not finish');
});
test('gross totals cannot substitute for six lowest net holes', () => {
  const data=fixture('throw-three');
  data.cards[0].gross_scores = [4,8,3,7,3,5,6,4,7];
  data.cards[0].handicap_used = 1;
  data.cards[1].gross_scores = [3,3,3,3,3,null,null,null,null];
  data.cards[1].submitted_at = null;
  const rows=weeklyLeaderboard(data);
  assert.equal(rows.find(r=>r.playerId==='1').total,25);
  assert.equal(rows.find(r=>r.playerId==='2').rank,'—');
});
test('own-ball formats count the correct number of balls and wait for all cards on the same hole',()=>{
  for (const [format, expected] of [['two-low',9],['one-two-three',12],['shamble',0]]) {
    const data=fixture(format);
    let [row]=weeklyLeaderboard(data);
    assert.equal(row.toPar,expected);
    data.cards[3].gross_scores[2]=null;
    data.cards[3].submitted_at=null;
    [row]=weeklyLeaderboard(data);
    assert.equal(row.thru,8);
    assert.equal(row.finished,false);
    assert.equal(row.details[2].score,null);
  }
});
test('mixed round counts best net, one unadjusted scramble, then worst net',()=>{
  const data=fixture('mixed-net',3);
  data.cards.forEach(c => c.handicap_used=9);
  const [row]=weeklyLeaderboard(data);
  assert.deepEqual(row.details.map(h=>h.score),[3,5,4,3,3,5,3,3,5]);
  assert.equal(row.total,34);
  data.cards[2].gross_scores[1]=4;
  assert.equal(weeklyLeaderboard(data)[0].thru,8);
});
test('pick locks to another card, permits shared choices and collapses only mutual pairs',()=>{
  const data=fixture('pick');
  [2,1,2,2].forEach((id,i)=>data.cards[i].partner_id=id);
  assert.deepEqual(weeklyLeaderboard(data).map(r=>r.total),[77,95,104]);
});
test('pair and scramble handicaps freeze differently and threesomes are scheduled',()=>{
  const own = fixture('two-ball',2);
  assert.notEqual(own.participants[0].handicap_used,own.participants[1].handicap_used);
  const shared = fixture('2-person',2);
  assert.equal(shared.participants[0].handicap_used,shared.participants[1].handicap_used);
  assert.equal(weeklyLeaderboard(shared)[0].groupCards.length,1);
  assert.equal(fixture('two-ball',3).week.teeSheet[0].teams[1].status,'incomplete');
  const {players,game}=fixture('one-two-three',6);
  const draft=generateWeekSchedule({weekId:50,game,players,teeTimes:players[0].availability});
  assert.deepEqual(draft.teams.map(t=>t.memberIds.length),[3,3]);
});
test('cup scores one per match and preserves sides across fourball and singles',()=>{
  const first=fixture('fourball');
  const matches=cupDraw(first.game,first.week.teeSheet,[]);
  assert.deepEqual(cupResults(matches,weeklyLeaderboard(first)).points,[1,0]);
  const second=fixture('singles');
  const draw=cupDraw(second.game,second.week.teeSheet,[{game:{matches}}]);
  assert.deepEqual(draw.map(m=>m[0][0]).sort(),matches[0][0].sort());
  second.cards.forEach(c => c.gross_scores=c.holes.map(h=>h.par));
  assert.deepEqual(cupResults(draw,weeklyLeaderboard(second)).points,[1,1]);
  second.cards[0].submitted_at=null;
  assert.deepEqual(cupResults(draw,weeklyLeaderboard(second)).points,[.5,.5]);
});
test('first two posted championship rounds, including a makeup, rank separately by flight',()=>{
  const data=fixture('championship');
  const prior=[{scores:[{player_id:1,net_score:38},{player_id:2,net_score:37}]},{scores:[{player_id:1,net_score:35}]}];
  const [a,b]=championshipBoards({1:'A',2:'A',3:'B'},data.players,prior,weeklyLeaderboard(data));
  assert.deepEqual(a.entries.map(e=>e.total),[73,80]);
  assert.equal(b.entries[0].rank,'—');
  assert.equal(a.entries.length,2);
  const weeks=[{id:1,date:'2026-05-01',status:'finalized'},{id:2,date:'2027-04-05',status:'finalized'}];
  data.players[0].weeklyMoney={'1':{'1st':50}};
  assert.deepEqual(seedFlights(data.week,[],weeks,data.players,[]),{});
  data.players[0].weeklyMoney['2']={'1st':20};
  data.players[3].type='substitute';
  assert.deepEqual(seedFlights(data.week,[],weeks,data.players,[]),{1:'A',2:'A',3:'A'});
  assert.equal(earlierRounds(data.week,[],weeks,()=>true).length,1);
});
test('cutoff includes 8 pm, Chicago summer and winter time, even on a subsequent day',()=>{
  const {week}=fixture('individual');
  assert.equal(pastCutoff(week,new Date('2027-05-11T00:59:59Z')),false);
  assert.equal(scoreEntryStatus(week,{now:new Date('2027-05-11T01:00:00Z')}),'closed');
  assert.equal(pastCutoff(week,new Date('2027-05-11T14:00:00Z')),true);
  week.date='2027-01-11';
  assert.equal(pastCutoff(week,new Date('2027-01-12T01:59:59Z')),false);
  assert.equal(pastCutoff(week,new Date('2027-01-12T02:00:00Z')),true);
});
test('after cutoff, three submitted teammates can count but a single partner cannot',()=>{
  const data=fixture('one-two-three');
  data.cards[0].submitted_at=null;
  const [three]=weeklyLeaderboard({...data,closed:true});
  assert.equal(three.finished,true);
  assert.deepEqual(three.playerIds,['2','3','4']);
  data.cards[1].submitted_at=null;
  assert.equal(weeklyLeaderboard({...data,closed:true})[0].rank,'—');
  const pair=fixture('two-ball',2);
  pair.cards[1].submitted_at=null;
  assert.equal(weeklyLeaderboard({...pair,closed:true})[0].rank,'—');
});
test('commissioner may swap matches without duplicating golfers or switching returning sides',async()=>{
  const {swapCupUnits,validateCupDraw}=await import('../src/lib/series.js');
  const {game,week}=fixture('singles');
  const matches=cupDraw(game,week.teeSheet,[]);
  const prior=[{game:{matches}}];
  game.matches=swapCupUnits(matches,1,3);
  assert.deepEqual(validateCupDraw(game,week.teeSheet,prior),game.matches);
  game.matches=swapCupUnits(matches,0,1);
  assert.throws(()=>validateCupDraw(game,week.teeSheet,prior),/same Ryder Cup side/);
  game.matches=[matches[0],matches[0]];
  assert.throws(()=>validateCupDraw(game,week.teeSheet,prior),/exactly one match/);
});
test('singles may be scheduled before fourball without switching sides',async()=>{
  const {alignCupPairs}=await import('../src/lib/series.js');
  const {createTeam}=await import('../src/lib/teams.js');
  const {game,week}=fixture('fourball');
  const prior=[{game:{matches:[[['1'],['2']],[['3'],['4']]]}}];
  const sheet=alignCupPairs(week.teeSheet,prior,()=>true,memberIds=>createTeam({weekId:week.id,game,memberIds}));
  const [pair]=cupDraw(game,sheet,prior);
  assert.deepEqual(pair.map(ids=>ids.sort()),[['1','3'],['2','4']]);
});
