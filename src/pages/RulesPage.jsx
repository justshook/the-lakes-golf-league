import PrizeGuide from '../components/PrizeGuide';
import React from 'react';
import { useLeague } from '../LeagueContext';
import { isChampionshipWeek } from '../lib/series';
import { leagueFlights } from '../constants';

export default function RulesPage() {
  const { weeks, formatShortDate } = useLeague();
  const championshipWeeks = weeks.filter(isChampionshipWeek);

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div>
        <h1 className="text-3xl font-display font-black leading-none">
          <span className="text-cream-200">League</span>{' '}
          <span className="text-gold-500">Rules</span>
        </h1>
      </div>

      <nav aria-label="Rules sections" className="flex flex-wrap gap-x-5 text-sm text-cream-200">
        <a className="inline-flex min-h-11 items-center underline" href="#weekly-rules">Weekly play</a>
        <a className="inline-flex min-h-11 items-center underline" href="#course-policies">Course policies</a>
        <a className="inline-flex min-h-11 items-center underline" href="#prizes">Prize schedule</a>
        <a className="inline-flex min-h-11 items-center underline" href="#championship-rules">2027 Championship</a>
      </nav>
      <div className="bg-cream-200 rounded-card shadow-card overflow-hidden">
        <div className="p-5 space-y-5">
          {/* Handicap note */}
          <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
            The maximum handicap has been raised to <span className="font-semibold">13</span>. This gives the most
            league members the opportunity to win a low net game each week.
          </p>

          {/* League-Specific Rules */}
          <div>
            <h2 id="weekly-rules" className="font-display font-bold text-charcoal-950 text-lg mb-3">Weekly play</h2>

            <p className="mb-4 text-sm leading-6">Submit your card by 8 PM Central on Monday. Only submitted cards count at closing. The commissioner can enter late scores. Ties share a place.</p>
            <ol className="space-y-4 list-none">
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-6 h-6 bg-forest-800 text-cream-200 rounded-full flex items-center justify-center text-xs font-bold mt-0.5">1</span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  For every supported scoring format, the maximum gross score on a hole is <span className="font-semibold">4 over par</span>.
                  For example, a 9 on a par 5, an 8 on a par 4, and a 7 on a par 3.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-6 h-6 bg-forest-800 text-cream-200 rounded-full flex items-center justify-center text-xs font-bold mt-0.5">2</span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  There will be no gimmes or putts given this season. All holes must be finished out.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-6 h-6 bg-forest-800 text-cream-200 rounded-full flex items-center justify-center text-xs font-bold mt-0.5">3</span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  A ball hit over the fence and into the army base or onto the road is considered out of bounds.
                  In this situation you can take your ball and place it in the fairway nearest where your ball
                  went out and give yourself <span className="font-semibold">2 club lengths</span> to take a drop
                  plus a <span className="font-semibold">2 stroke penalty</span>. There will be no
                  re-teeing or provisional shots.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-6 h-6 bg-forest-800 text-cream-200 rounded-full flex items-center justify-center text-xs font-bold mt-0.5">4</span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  Out-of-bounds fences are being played as{' '}
                  <span className="font-semibold">temporary immovable obstructions</span> this season.
                  If your ball comes to rest near an OB fence, you are entitled to{' '}
                  <span className="font-semibold">free relief</span> — drop within{' '}
                  <span className="font-semibold">2 club lengths</span> of the nearest point of relief,
                  no closer to the hole. No penalty stroke.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-6 h-6 bg-forest-800 text-cream-200 rounded-full flex items-center justify-center text-xs font-bold mt-0.5">5</span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  All rounds must be completed in <span className="font-semibold">2 hours and 10 minutes</span> or
                  less. If your pace of play is slower than this you will be assigned a tee time after 5pm.
                </p>
              </li>
            </ol>
          </div>

          {/* General Policies & Etiquette */}
          <div id="course-policies">
            <h2 className="font-display font-bold text-charcoal-950 text-lg mb-3">General Policies &amp; Etiquette</h2>

            <ul className="space-y-4 list-none">
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  Don't be the asshole that doesn't repair your ball marks or rake bunkers after your shot. This is our Monday night sanctuary, treat it like one.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  <span className="font-semibold">Fees (2026):</span> 9 holes — $19 resident / $23 non-resident. Cart — $13. Residents of Arlington Heights and Rolling Meadows qualify for resident rate.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  <span className="font-semibold">Carts:</span> Max 2 gas carts per foursome. Single riders pay an extra $12. Keep carts 30' from tee boxes and greens — follow the new exit signs back to cart path.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  No outside alcohol. No personal coolers. Illinois law.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  Weather/cancellations are at the league rep's discretion. Call the golf shop if canceling. Rain checks issued at a prorated rate if play is cut short.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  No play on Memorial Day, Independence Day, or Labor Day — league is not scheduled those days.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed">
                  <span className="font-semibold">Behavior:</span> respect everyone, no foul language, no fighting. Violations can result in loss of privileges.
                </p>
              </li>
            </ul>
          </div>
        </div>
      </div>
      <PrizeGuide open />
      {/* League Championship */}
      <div id="championship-rules" className="bg-cream-200 rounded-card shadow-card overflow-hidden">
        <div className="bg-forest-800 px-5 py-4">
          <h2 className="font-display font-bold text-cream-200 text-lg">2027 League Championship</h2>
          <p className="text-cream-200/80 text-sm mt-0.5">Three weeks. Two nines. Lowest net 18 wins your flight.</p>
        </div>
        <div className="p-5 space-y-5">
          <div>
            <h3 className="font-display font-bold text-charcoal-950 text-base mb-2">How it works</h3>
            <ul className="space-y-2 list-none text-charcoal-800 text-[0.9375rem] leading-relaxed">
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                <p>
                  Weeks 17 and 18 are the two Championship rounds. Week 19 is a makeup.
                  Your first two submitted nines count in schedule order. A third score cannot replace one of them.
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                <p>
                  Submit by 8 PM Central on Monday. Only the commissioner can enter late cards.
                  You need both scores to place. Ties share a place (T1, T1, 3).
                </p>
              </li>
              {championshipWeeks.length > 0 && (
                <li className="flex gap-3">
                  <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                  <p>
                    {championshipWeeks.map((w, i) => (
                      <span key={w.id}>
                        {i > 0 && ', '}
                        <span className="font-semibold">{formatShortDate(w.date)}</span> {w.nineHoles} nine
                      </span>
                    ))}.
                  </p>
                </li>
              )}
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-2 h-2 bg-forest-800 rounded-full mt-2"></span>
                <p>Week 20 is Special Events Night. Each hole has a flag contest. We’ll present Championship and season awards at dinner after play.</p>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display font-bold text-charcoal-950 text-base mb-2">Flights</h3>
            <p className="text-charcoal-800 text-[0.9375rem] leading-relaxed mb-3">
              Only full-time members compete for the Championship. Flights use winnings from Weeks 1–16 of 2027.
              Each flight rewards three net places and one low-gross winner. You can win both net and gross.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {leagueFlights.map(flight => (
                <div key={flight.id} className="bg-cream-300 rounded-card p-3 border border-charcoal-800/10">
                  <div className="font-display font-bold text-charcoal-950">{flight.name}</div>
                  <div className="text-sm text-charcoal-600">{flight.description}</div>
                </div>
              ))}
            </div>
            <p className="text-sm text-charcoal-600 mt-3">
              The first Championship tee sheet locks the flights. Ties on money are broken by weeks played, and players level on
              both stay in the same flight.
            </p>
          </div>
        </div>
      </div>

    </div>
  );
}
