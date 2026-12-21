// Dollar rates for the published 2027 schedule. Database parity is tested in verify-prizes.mjs.
export const prizes = {
  individual: { net:[80,50,30], gross:[50,30] },
  pair: { net:[70,45,25] }, team: { net:[55,35,15] },
  A: { net:[300,150,75] }, B: { net:[225,125,50] }, C: { net:[125,75,25] },
  cup:1200, greenie:15, event:25,
};
export const isIndividualPrize = game => ['individual','throw-three','player-b','tees','three-club'].includes(game?.format);
export const priceList = amounts => amounts.map(n => '$'+n).join(' / ');

export function roundPrizes(game) {
  if (!game?.seasonWeek) return '';
  if (game.format==='events') return 'Nine hole prizes · $25 each';
  if (game.format==='championship') return 'Each flight pays three net places and one low gross after Week 19. You can win both.';
  if (['fourball','singles'].includes(game.format)) return 'Ryder Cup · $1,200 split after Singles · $15 per Greenie';
  if (isIndividualPrize(game)) return 'Net '+priceList(prizes.individual.net)+' · Gross '+priceList(prizes.individual.gross)+' · $15 per Greenie. You can win both net and gross.';
  return priceList(game.teamType==='4-person'?prizes.team.net:prizes.pair.net)+' per player on a full team · $15 per Greenie';
}

export function withWinnings(players, awards) {
  return players.map(player => {
    const weeklyMoney={};
    let cents=0;
    for(const a of awards){
      if(String(a.player_id)!==String(player.id)) continue;
      weeklyMoney[a.week_id] ||= {};
      weeklyMoney[a.week_id][a.category]=Number(a.amount);
      cents+=Math.round(Number(a.amount)*100);
    }
    return {...player,weeklyMoney,totalMoney:cents/100};
  });
}

// Project calculated winnings once into the account view. No cash transaction or
// editable copy of the posted award is created in the payments ledger.
export function prizeEntries(players, weeks, session) {
  if (!session.user) return [];
  return players.filter(p=>session.isAdmin || String(p.id)===String(session.playerId)).flatMap(p=>
    weeks.filter(w=>w.seasonWeek).flatMap(w=>Object.entries(p.weeklyMoney?.[w.id]||{}).flatMap(([key,amount])=>{
      if(!key.startsWith('Auto · ')) return [];
      const id='prize:'+w.id+':'+p.id+':'+key;
      return [{ id,idempotencyKey:id, playerId:String(p.id), type:'award', status:'posted', currency:'USD',
        amountCents:Math.round(amount*100), occurredAt:w.date+'T18:00:00Z',description:'Week '+w.seasonWeek+' · '+key.slice(7),provenance:'calculated' }];
    }))
  );
}
