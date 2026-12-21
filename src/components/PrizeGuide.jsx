import React from 'react';
import { prizes, priceList } from '../lib/prizes';

export default function PrizeGuide({ open=false }) {
  const rows=[
    ['Individual',prizes.individual.net,prizes.individual.gross],
    ['Pairs',prizes.pair.net],['Teams of four',prizes.team.net],
    ...['A','B','C'].map(id=>[id+' Flight', prizes[id].net,[prizes[id].net[2]]]),
  ];
  return <details open={open || undefined} className="rounded-2xl border bg-white px-4 text-forest-950" id="prizes">
    <summary className="cursor-pointer py-4 font-semibold">2027 prize schedule · $7,680</summary>
    <div className="space-y-3 pb-5 text-sm leading-6">
      <p>Individual games pay three net places and two gross places. You can win both. Gross uses all nine holes, including on Throw Out 3 Worst Holes.</p>
      <table className="w-full text-left text-xs tabular-nums sm:text-sm">
        <thead><tr><th scope="col">Game</th><th scope="col">Net</th><th scope="col">Gross</th></tr></thead>
        <tbody>{rows.map(([name,net,gross])=><tr key={name} className="border-t"><th scope="row" className="py-2 pr-2">{name}</th><td className="pr-2">{priceList(net)}</td><td>{gross?priceList(gross):'—'}</td></tr>)}</tbody>
      </table>
      <p>Prizes appear in finishing order. Team rates are per player on a full team. A qualifying threesome splits the full team purse. Tied players share the prizes for the places they occupy.</p>
      <p>Each Championship flight pays one low-gross prize equal to third net. Both titles use the same first two posted nines. A player can win both.</p>
      <p>The Ryder Cup pays $1,200 after Singles. Each player who completed a match on the winning side earns one share. A draw splits the pot evenly between sides.</p>
      <p>Greenies pay $15 each. Special Events pays $25 per hole, with no additional Greenies. Unclaimed prizes return to the reserve.</p>
      <p className="text-xs leading-5 text-charcoal-600">Winnings post automatically when all cards are submitted or at 8 PM Central. Flag prizes post when the winner is recorded. Late commissioner entries recalculate the standings and prizes.</p>
      <a className="inline-block font-semibold underline" href="/2027-prizes.pdf">Download the weekly prize schedule (PDF)</a>
    </div>
  </details>;
}
