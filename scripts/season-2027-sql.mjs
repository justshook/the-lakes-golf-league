// Print a single insert for a new season. This script has no database connection.
// Existing dates or season numbers abort the whole statement.
import { schedule2027 } from '../src/lib/season-2027.js';
console.log(`do $season$
declare item record;
begin
  perform pg_advisory_xact_lock(hashtextextended('league-season-2027',0));
  for item in select * from jsonb_to_recordset($rounds$${JSON.stringify(schedule2027)}$rounds$::jsonb) as planned(date date,game jsonb) loop
    perform pg_advisory_xact_lock(hashtextextended('league-date:' || item.date::text,0));
    if exists (select from public.league_rounds r where r.date=item.date or
      (r.date between date '2027-01-01' and date '2027-12-31' and r.rule_snapshot->'seasonWeek'=item.game->'seasonWeek'))
    then raise exception 'This round is already scheduled.'; end if;
    perform league_private.validate_game(item.game);
    insert into public.league_rounds(week_id,date,attendance_deadline,rule_snapshot)
      values(to_char(item.date,'YYYYMMDD'),item.date,(item.date + time '12:00') at time zone 'America/Chicago',item.game);
  end loop;
end $season$;`);
