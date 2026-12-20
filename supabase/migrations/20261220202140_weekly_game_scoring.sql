-- The game is a property of the frozen round, independent of calendar order.
begin;
alter table public.league_scorecards add column partner_id bigint references public.players(id);

create function league_private.validate_game(rules jsonb) returns void
language plpgsql set search_path='' as $$
declare
  kind text := rules->>'format';
  mode text := rules->>'scoringMode';
  size text := nullif(rules->>'teamType','');
begin
  if kind is null then
    -- Existing front-nine snapshots and older clients.
    if rules->>'nineHoles'='front' and ((mode='individual' and size is null)
        or (mode='scramble' and size in ('2-person','4-person'))) then return; end if;
  elsif rules->>'nineHoles' in ('front','back') then
    if mode='individual' and size is null and kind in
        ('individual','throw-three','player-b','three-club','tees','pick','championship','events','singles') then return; end if;
    if mode='scramble' and size=kind and kind in ('2-person','4-person') then return; end if;
    if mode='team' and ((size='2-person' and kind in ('two-ball','fourball'))
        or (size='4-person' and kind in ('shamble','two-low','one-two-three','mixed-net'))) then return; end if;
  end if;
  raise exception 'Choose a supported game, team size and nine.';
end $$;
revoke all on function league_private.validate_game(jsonb) from public,anon,authenticated;

create or replace function league_private.create_round(p_date date,p_attendance_deadline timestamptz,p_rule_snapshot jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare created public.league_rounds;
begin
  if auth.uid() is null or not league_private.is_admin() then raise exception 'Commissioner access required.' using errcode='42501'; end if;
  if p_date is null or p_date<(now() at time zone 'America/Chicago')::date or p_attendance_deadline is null or p_attendance_deadline<=now() or p_attendance_deadline>((p_date+1)::timestamp at time zone 'America/Chicago') then raise exception 'Choose a future round and attendance cutoff before play.'; end if;
  perform league_private.validate_game(p_rule_snapshot);
  if p_rule_snapshot ? 'seasonWeek' then
    perform pg_advisory_xact_lock(hashtextextended('league-season-2027',0));
    if p_date not between date '2027-01-01' and date '2027-12-31'
      or coalesce(p_rule_snapshot->>'seasonWeek','') !~ '^([1-9]|1[0-9]|20)$'
      or exists (select 1 from public.league_rounds r where r.rule_snapshot ? 'seasonWeek'
        and ((r.rule_snapshot->>'seasonWeek')::int=(p_rule_snapshot->>'seasonWeek')::int
          or ((r.rule_snapshot->>'seasonWeek')::int<(p_rule_snapshot->>'seasonWeek')::int) <> (r.date<p_date)))
    then raise exception 'Choose an available 2027 week in date order.'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('league-date:' || p_date::text,0));
  if exists(select 1 from public.league_rounds where date=p_date) then raise exception 'A round already exists on this date.'; end if;
  insert into public.league_rounds(week_id,date,attendance_deadline,rule_snapshot)
    values(to_char(p_date,'YYYYMMDD'),p_date,p_attendance_deadline,p_rule_snapshot) returning * into created;
  return to_jsonb(created);
end $$;

create or replace function league_private.publish_round(p_week_id text,p_tee_sheet jsonb,p_participants jsonb,p_rule_snapshot jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  expected_flights jsonb;
  pairing jsonb;
  unit jsonb;
  matched bigint[] := '{}';
  short_team boolean := coalesce(p_rule_snapshot->>'format' in ('two-low','one-two-three','shamble','mixed-net','4-person'), false);
  round public.league_rounds; entry jsonb; slot jsonb; pid bigint; member jsonb; roster_count integer; participant_count integer; expected_size integer; seen bigint[] := array[]::bigint[]; team jsonb; displayed_members bigint[]; scored_members bigint[]; seen_teams text[] := array[]::text[];
begin
  if auth.uid() is null or not league_private.is_admin() then raise exception 'Commissioner access required.' using errcode='42501'; end if;
  select * into round from public.league_rounds where week_id=p_week_id for update;
  if round.week_id is null then raise exception 'Configure this round and attendance cutoff before publishing.'; end if;
  if round.status in ('finalized','cancelled') then raise exception 'This round cannot be published.'; end if;
  if exists(select 1 from public.player_scores where week_id::text=p_week_id) then raise exception 'Scores already exist. Correct this round through a reviewed admin change.'; end if;
  if jsonb_typeof(p_tee_sheet) is distinct from 'array' or jsonb_typeof(p_participants) is distinct from 'array' or jsonb_typeof(p_rule_snapshot) is distinct from 'object' then raise exception 'Invalid round snapshot.'; end if;
  if round.rule_snapshot ? 'seasonWeek' then
    if p_rule_snapshot->'seasonWeek' is distinct from round.rule_snapshot->'seasonWeek'
      or p_rule_snapshot->>'format' is null
      or (case (round.rule_snapshot->>'seasonWeek')::int
        when 20 then p_rule_snapshot->>'format' <> 'events'
        when 19 then p_rule_snapshot->>'format' <> 'championship'
        when 18 then p_rule_snapshot->>'format' <> 'championship'
        when 17 then p_rule_snapshot->>'format' <> 'championship'
        else p_rule_snapshot->>'format' = 'championship' end)
    then raise exception 'Keep the scheduled season week and Championship dates.'; end if;
    if p_rule_snapshot->>'format' = 'championship' then
      perform pg_advisory_xact_lock(hashtextextended('league-season-2027',0));
      select r.rule_snapshot->'flights' into expected_flights from public.league_rounds r
        where r.date between date '2027-01-01' and date '2027-12-31'
          and r.rule_snapshot->>'seasonWeek' in ('17','18','19') and r.rule_snapshot ? 'flights'
        order by r.date limit 1;
      if expected_flights is null then
        with regular as (
          select r.week_id::int as id from public.league_rounds r
          where r.date between date '2027-01-01' and date '2027-12-31' and r.date < round.date
            and r.status in ('published','finalized') and (r.rule_snapshot->>'seasonWeek')::int between 1 and 16
            and r.rule_snapshot->>'format' <> 'championship'
        ), eligible as (
          select m.key as id,
            coalesce((select sum(a.amount) from public.player_money a join regular w on w.id=a.week_id where a.player_id=m.key::bigint),0) as winnings,
            (select count(*) from public.player_scores s join regular w on w.id=s.week_id where s.player_id=m.key::bigint) as played
          from jsonb_each_text(league_private.schedule_members_2027()) m where m.value='full-time'
        ), seeds as (
          select id,winnings,rank() over(order by winnings desc,played desc) as pos from eligible
        )
        select jsonb_object_agg(id,case when pos<=12 then 'A' when pos<=28 then 'B' else 'C' end)
          into expected_flights from seeds having max(winnings)>0;
      end if;
      if expected_flights is null or expected_flights is distinct from p_rule_snapshot->'flights'
        then raise exception 'Check the 2027 money list and refresh the Championship draw.'; end if;
    end if;
  end if;
  perform league_private.validate_game(p_rule_snapshot);
  if jsonb_array_length(p_participants)=0 then raise exception 'Cannot publish an empty field.'; end if;
  if exists (select 1 from jsonb_array_elements(p_participants) p group by p->>'player_id' having count(*)>1) then raise exception 'A player is assigned more than once.'; end if;
  if exists (select 1 from jsonb_array_elements(p_tee_sheet) s group by s->>'time' having count(*)>1) then raise exception 'A tee time is duplicated.'; end if;
  expected_size:=case p_rule_snapshot->>'teamType' when '2-person' then 2 when '4-person' then 4 else null end;
  roster_count:=0;
  for slot in select * from jsonb_array_elements(p_tee_sheet) loop
    if jsonb_typeof(slot->'players') is distinct from 'array' or jsonb_array_length(slot->'players')>4 then raise exception 'A foursome must contain at most four players.'; end if;
    if expected_size is not null then
      if jsonb_typeof(slot->'teams') is distinct from 'array' then raise exception 'Published team groups require explicit teams.'; end if;
      if (select coalesce(sum(jsonb_array_length(t->'memberIds')),0) from jsonb_array_elements(slot->'teams') t) <> jsonb_array_length(slot->'players') then raise exception 'Displayed teams do not cover this foursome.'; end if;
      for team in select * from jsonb_array_elements(slot->'teams') loop
        if jsonb_array_length(team->'memberIds')=0 then raise exception 'Empty scoring team.'; end if;
        if nullif(team->>'teamId','') is null or (team->>'teamId')=any(seen_teams) then raise exception 'Every displayed team requires a unique team ID.'; end if;
        seen_teams:=array_append(seen_teams,team->>'teamId');
        if team->>'teamType' is distinct from p_rule_snapshot->>'teamType' or jsonb_typeof(team->'memberIds') is distinct from 'array' then raise exception 'Displayed team format does not match the round.'; end if;
        select array_agg((m#>>'{}')::bigint order by (m#>>'{}')::bigint) into displayed_members from jsonb_array_elements(team->'memberIds') m;
        select array_agg((p->>'player_id')::bigint order by (p->>'player_id')::bigint) into scored_members from jsonb_array_elements(p_participants) p where p->>'team_id'=team->>'teamId' and p->>'tee_time'=slot->>'time';
        if (cardinality(displayed_members) is distinct from expected_size and not (short_team and cardinality(displayed_members)=3)) or displayed_members is distinct from scored_members then raise exception 'Displayed team members do not match the frozen scoring team.'; end if;
      end loop;
    elsif coalesce(jsonb_array_length(slot->'teams'),0)>0 then
      raise exception 'Individual groups cannot include displayed scoring teams.';
    end if;
    for member in select * from jsonb_array_elements(slot->'players') loop
      pid := case when jsonb_typeof(member)='object' then (member->>'id')::bigint else (member#>>'{}')::bigint end;
      if pid is null or not exists(select 1 from jsonb_array_elements(p_participants) p where (p->>'player_id')::bigint=pid and p->>'tee_time'=slot->>'time') then raise exception 'Tee sheet and participant snapshot do not match.'; end if;
      if pid=any(seen) then raise exception 'A player appears more than once on the tee sheet.'; end if;
      seen:=array_append(seen,pid);
      roster_count:=roster_count+1;
    end loop;
  end loop;
  participant_count:=jsonb_array_length(p_participants);
  if roster_count<>participant_count then raise exception 'Every participant must have one tee time.'; end if;
  if p_rule_snapshot->>'format' in ('fourball','singles') then
    if jsonb_typeof(p_rule_snapshot->'matches') is distinct from 'array' then raise exception 'Set up Ryder Cup matches.'; end if;
    for pairing in select * from jsonb_array_elements(p_rule_snapshot->'matches') loop
      if jsonb_array_length(pairing)<>2 then raise exception 'Each match needs two sides.'; end if;
      for unit in select * from jsonb_array_elements(pairing) loop
        if jsonb_array_length(unit)<>coalesce(expected_size,1) then raise exception 'Check Ryder Cup match sizes.'; end if;
        select array_agg(id::bigint order by id::bigint) into displayed_members from jsonb_array_elements_text(unit) id;
        if matched && displayed_members or not displayed_members <@ seen then raise exception 'Each scheduled player needs exactly one match.'; end if;
        if expected_size=2 and not exists(
          select 1 from jsonb_array_elements(p_participants) p group by p->>'team_id'
          having array_agg((p->>'player_id')::bigint order by (p->>'player_id')::bigint)=displayed_members
        ) then raise exception 'Fourball pairs must match the tee sheet.'; end if;
        matched:=matched || displayed_members;
      end loop;
    end loop;
    if not seen <@ matched then raise exception 'Each scheduled player needs exactly one match.'; end if;
  elsif p_rule_snapshot->>'format'='championship' then
    if jsonb_typeof(p_rule_snapshot->'flights') is distinct from 'object' or p_rule_snapshot->'flights'='{}'::jsonb
      or exists(select 1 from jsonb_each_text(p_rule_snapshot->'flights') f where coalesce(f.value,'') not in ('A','B','C'))
      then raise exception 'Seed Championship flights from recorded winnings.'; end if;
  end if;
  for entry in select * from jsonb_array_elements(p_participants) loop
    pid:=(entry->>'player_id')::bigint;
    if not exists(select 1 from public.players where id=pid) then raise exception 'Unknown player in schedule.'; end if;
    if exists(select 1 from public.league_attendance where week_id=p_week_id and player_id=pid and status='out') then raise exception 'An unavailable player is scheduled.'; end if;
    if not exists(select 1 from league_private.public_roster() p where p.id=pid and p.availability ? (entry->>'tee_time')) then raise exception 'A tee time falls outside player availability.'; end if;
    if entry->>'handicap_used' is null then raise exception 'Freeze the handicap for every participant.'; end if;
    if (entry->>'handicap_used')::numeric<>trunc((entry->>'handicap_used')::numeric) then raise exception 'Frozen playing handicaps must be whole numbers.'; end if;
    if expected_size is null and nullif(entry->>'team_id','') is not null then raise exception 'Individual players cannot belong to a scoring team.'; end if;
    if expected_size is not null and not coalesce((entry->>'team_id')=any(seen_teams),false) then raise exception 'Team size does not match this game.'; end if;
    if nullif(entry->>'team_id','') is not null and exists(select 1 from jsonb_array_elements(p_participants) p where p->>'team_id'=entry->>'team_id' and (p->>'tee_time'<>entry->>'tee_time' or (p_rule_snapshot->>'scoringMode'='scramble' and (p->>'handicap_used')::numeric<>(entry->>'handicap_used')::numeric))) then raise exception 'Team members must share a tee time and team handicap.'; end if;
  end loop;
  delete from public.league_round_participants where week_id=p_week_id;
  insert into public.league_round_participants(week_id,player_id,team_id,handicap_used,tee_time)
    select p_week_id,(p->>'player_id')::bigint,nullif(p->>'team_id',''),(p->>'handicap_used')::numeric,p->>'tee_time' from jsonb_array_elements(p_participants) p;
  update public.league_rounds set tee_sheet=p_tee_sheet,rule_snapshot=p_rule_snapshot,status='published',published_at=clock_timestamp() where week_id=p_week_id returning * into round;
  return to_jsonb(round);
end $$;

create or replace function league_private.scorecard_action(p_week_id text,p_action text,p_hole integer,p_gross integer,p_revision integer,p_partner bigint,p_as_player bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  player bigint:=coalesce(p_as_player,league_private.current_player_id());
  round public.league_rounds;
  participant public.league_round_participants;
  card public.league_scorecards;
  card_key text;
  members bigint[];
  total integer;
  applied integer;
  birdies integer[]:='{}';
  eagles integer[]:='{}';
  shared boolean;
  mixed boolean;
  initial_scores integer[]:=array_fill(null::integer,array[9]);
  course jsonb:='[{"number":1,"par":4,"handicapIndex":7,"yards":325},{"number":2,"par":5,"handicapIndex":1,"yards":480},{"number":3,"par":3,"handicapIndex":17,"yards":140},{"number":4,"par":4,"handicapIndex":5,"yards":389},{"number":5,"par":3,"handicapIndex":13,"yards":172},{"number":6,"par":4,"handicapIndex":3,"yards":393},{"number":7,"par":4,"handicapIndex":9,"yards":314},{"number":8,"par":3,"handicapIndex":15,"yards":122},{"number":9,"par":4,"handicapIndex":11,"yards":320}]';
begin
  if auth.uid() is null or player is null then raise exception 'Link your league account first.' using errcode='42501'; end if;
  if p_as_player is not null and not league_private.is_admin() then raise exception 'Commissioner required.' using errcode='42501'; end if;
  if p_action is null or p_action not in ('start','save','submit') then raise exception 'Unknown scorecard action.'; end if;
  select * into round from public.league_rounds where week_id=p_week_id for update;
  select * into participant from public.league_round_participants where week_id=p_week_id and player_id=player;
  if participant.player_id is null then raise exception 'You are not assigned to this round.' using errcode='42501'; end if;
  shared:=round.rule_snapshot->>'scoringMode'='scramble';
  mixed:=round.rule_snapshot->>'format' = 'mixed-net';
  card_key:=case when not shared then 'player:'||player::text else 'team:'||participant.team_id end;
  select * into card from public.league_scorecards where week_id=p_week_id and entry_key=card_key;
  -- Retrying a start or an acknowledged submission is idempotent.
  if p_action='start' and card.entry_key is not null then return to_jsonb(card); end if;
  if card.submitted_at is not null then
    if p_action='submit' then return to_jsonb(card); end if;
    raise exception 'This scorecard has been submitted and is locked.' using errcode='42501';
  end if;
  if round.status is distinct from 'published' or not round.score_submission_enabled or round.date>(now() at time zone 'America/Chicago')::date then raise exception 'Score entry is closed for this round.' using errcode='42501'; end if;
  if (round.rule_snapshot ? 'format' or round.date>=date '2027-01-01')
     and clock_timestamp() at time zone 'America/Chicago' >= round.date + time '20:00'
     and not league_private.is_admin() then
    raise exception 'Scoring closed at 8 PM Central. Only a commissioner can enter late scores.' using errcode='42501';
  end if;
  if round.rule_snapshot->>'scoringMode' is null or round.rule_snapshot->>'scoringMode' not in ('individual','scramble','team') or coalesce(round.rule_snapshot->>'nineHoles','') not in ('front','back') then raise exception 'This round requires verified course and scoring rules.'; end if;
  if (round.rule_snapshot->>'scoringMode' in ('scramble','team')) <> (participant.team_id is not null) then raise exception 'Team assignment does not match the frozen rules.'; end if;
  select array_agg(player_id order by player_id) into members from public.league_round_participants
    where week_id=p_week_id and (player_id=player or (shared and team_id=participant.team_id));
  if exists(select 1 from public.league_attendance where week_id=p_week_id and player_id=any(members) and status='out') then raise exception 'A team member withdrew. Ask the commissioner to review the round.'; end if;
  if exists(select 1 from public.player_scores where week_id::text=p_week_id and player_id=any(members)) then raise exception 'A score already exists. This round is locked.'; end if;
  if p_action='start' then
    if round.rule_snapshot->>'format'='pick' then
      if p_partner is null or p_partner=player or not exists(
        select 1 from public.league_round_participants p where p.week_id=p_week_id and p.player_id=p_partner
      ) or exists(select 1 from public.league_attendance where week_id=p_week_id and player_id=p_partner and status='out')
      then raise exception 'Choose a different scheduled player before starting.'; end if;
    elsif p_partner is not null then raise exception 'This round does not accept partner picks.';
    end if;
    if round.rule_snapshot->>'nineHoles'='back' then course:='[{"number":10,"par":4,"yards":374,"handicapIndex":4},{"number":11,"par":3,"yards":187,"handicapIndex":14},{"number":12,"par":4,"yards":371,"handicapIndex":6},{"number":13,"par":4,"yards":264,"handicapIndex":10},{"number":14,"par":3,"yards":143,"handicapIndex":18},{"number":15,"par":4,"yards":270,"handicapIndex":12},{"number":16,"par":4,"yards":333,"handicapIndex":8},{"number":17,"par":3,"yards":180,"handicapIndex":16},{"number":18,"par":5,"yards":475,"handicapIndex":2}]'; end if;
    if mixed then
      select jsonb_agg(case when i in (2,5,8) then hole || '{"sharedGross":true}'::jsonb else hole end order by i)
        into course from jsonb_array_elements(course) with ordinality h(hole,i);
      -- Shared holes saved before this member starts are carried onto their card.
      select array_agg(case when i in (2,5,8) then c.gross_scores[i] end order by i)
        into initial_scores from (select gross_scores from public.league_scorecards
          where week_id=p_week_id and team_id=participant.team_id limit 1) c
        cross join generate_series(1,9) i;
    end if;
    insert into public.league_scorecards(week_id,entry_key,team_id,member_ids,handicap_used,holes,partner_id,gross_scores)
      values(p_week_id,card_key,participant.team_id,members,participant.handicap_used,course,p_partner,coalesce(initial_scores,array_fill(null::integer,array[9]))) returning * into card;
    return to_jsonb(card);
  end if;
  if card.entry_key is null then raise exception 'Start your round first.'; end if;
  if p_revision is distinct from card.revision then raise exception 'This card changed on another device. Reload the card and review before trying again.' using errcode='40001'; end if;
  if p_action='save' then
    if p_hole is null or p_hole<1 or p_hole>9 or (p_gross is not null and (p_gross<1 or p_gross>20)) then raise exception 'Enter a whole-number score from 1 to 20 for a valid hole.'; end if;
    if mixed and p_hole in (2,5,8) and p_gross is distinct from card.gross_scores[p_hole] then
      if exists(select 1 from public.league_scorecards where week_id=p_week_id and team_id=participant.team_id and submitted_at is not null)
        then raise exception 'A teammate has submitted. This scramble score is locked.'; end if;
      update public.league_scorecards set gross_scores[p_hole]=p_gross, revision=revision+1, updated_at=clock_timestamp()
        where week_id=p_week_id and team_id=participant.team_id and entry_key<>card_key;
    end if;
    card.gross_scores[p_hole]:=p_gross;
    update public.league_scorecards set gross_scores=card.gross_scores,revision=revision+1,updated_at=clock_timestamp()
      where week_id=p_week_id and entry_key=card_key returning * into card;
  else
    if array_position(card.gross_scores,null) is not null then raise exception 'Complete all nine holes before submitting.'; end if;
    select sum(s)::integer into total from unnest(card.gross_scores) s;
    if card.team_id is null then
      select coalesce(array_agg((card.holes->(i-1)->>'number')::integer order by i) filter(where card.gross_scores[i]=(card.holes->(i-1)->>'par')::integer-1),'{}'),
        coalesce(array_agg((card.holes->(i-1)->>'number')::integer order by i) filter(where card.gross_scores[i]=(card.holes->(i-1)->>'par')::integer-2),'{}')
        into birdies,eagles from generate_series(1,9) i;
    end if;
    applied:=card.handicap_used;
    if mixed then
      -- Allocate over all nine as usual, then ignore strokes on scramble holes.
      select sum(sign(card.handicap_used) * (abs(card.handicap_used)/9 +
        case when rank <= abs(card.handicap_used)%9 then 1 else 0 end))::int into applied
        from (select i, row_number() over(order by
          (hole->>'handicapIndex')::int * sign(card.handicap_used)) as rank
          from jsonb_array_elements(card.holes) with ordinality h(hole,i)) ranks
        where i not in (2,5,8);
    end if;
    insert into public.player_scores(player_id,week_id,gross_score,net_score,handicap_used,birdie_holes,eagle_holes,is_team_score)
      select m,p_week_id::integer,total,total-applied,applied,to_jsonb(birdies),to_jsonb(eagles),card.team_id is not null from unnest(card.member_ids) m;
    update public.league_scorecards set submitted_at=clock_timestamp(),updated_at=clock_timestamp(),revision=revision+1
      where week_id=p_week_id and entry_key=card_key returning * into card;
    if round.rule_snapshot ? 'format' and not exists (
      select 1 from public.league_round_participants p where p.week_id=p_week_id and not exists (
        select 1 from public.league_scorecards c where c.week_id=p_week_id and p.player_id=any(c.member_ids) and c.submitted_at is not null
      )
    ) then
      update public.league_rounds set status='finalized',score_submission_enabled=false where week_id=p_week_id;
    end if;
  end if;
  return to_jsonb(card);
end $$;

revoke all on function league_private.scorecard_action(text,text,integer,integer,integer,bigint,bigint) from public,anon,authenticated;

create or replace function league_private.manage_scorecard(p_week_id text,p_action text,p_hole integer,p_gross integer,p_revision integer)
returns jsonb language sql security definer set search_path='' as $$
  select league_private.scorecard_action(p_week_id,p_action,p_hole,p_gross,p_revision,null,null);
$$;

create function league_private.start_partner_card(p_week_id text,p_partner bigint)
returns jsonb language sql security definer set search_path='' as $$
  select league_private.scorecard_action(p_week_id,'start',null,null,null,p_partner,null);
$$;
create function public.start_league_partner_card(p_week_id text,p_partner bigint)
returns jsonb language sql security invoker set search_path='' as $$
  select league_private.start_partner_card(p_week_id,p_partner);
$$;
revoke all on function league_private.start_partner_card(text,bigint), public.start_league_partner_card(text,bigint) from public,anon,authenticated;
grant execute on function league_private.start_partner_card(text,bigint), public.start_league_partner_card(text,bigint) to authenticated;
-- Late entry uses the same ownership, revision, hole limits and finalization
-- logic as regular cards. The only substitution is the scheduled player ID.
create function league_private.late_card(p_week_id text,p_player bigint,p_action text,p_hole integer,p_gross integer,p_revision integer,p_partner bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare play_date date;
begin
  if auth.uid() is null or not league_private.is_admin() or p_player is null then raise exception 'Commissioner required.' using errcode='42501'; end if;
  select date into play_date from public.league_rounds where week_id=p_week_id for update;
  if play_date is null or clock_timestamp() at time zone 'America/Chicago' < play_date + time '20:00'
    then raise exception 'Late entry opens at 8 PM Central.'; end if;
  return league_private.scorecard_action(p_week_id,p_action,p_hole,p_gross,p_revision,p_partner,p_player);
end $$;
create function public.manage_late_card(p_week_id text,p_player bigint,p_action text,p_hole integer,p_gross integer,p_revision integer,p_partner bigint)
returns jsonb language sql security invoker set search_path='' as $$
  select league_private.late_card(p_week_id,p_player,p_action,p_hole,p_gross,p_revision,p_partner);
$$;
revoke all on function league_private.late_card(text,bigint,text,integer,integer,integer,bigint),public.manage_late_card(text,bigint,text,integer,integer,integer,bigint) from public,anon,authenticated;
grant execute on function league_private.late_card(text,bigint,text,integer,integer,integer,bigint),public.manage_late_card(text,bigint,text,integer,integer,integer,bigint) to authenticated;

-- Only the names/IDs of confirmed flag winners are recorded. No money writes.
alter table public.league_rounds add column flag_winners jsonb not null default '{}';
create function league_private.set_flag(p_week_id text,p_hole integer,p_player bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.league_rounds; offset_hole integer;
begin
  if auth.uid() is null or not league_private.is_admin() then raise exception 'Commissioner required.' using errcode='42501'; end if;
  select * into r from public.league_rounds where week_id=p_week_id for update;
  if r.week_id is null or r.status not in ('published','finalized') or not (r.rule_snapshot ? 'format')
    or r.date>(clock_timestamp() at time zone 'America/Chicago')::date then raise exception 'Choose a played round.'; end if;
  offset_hole:=p_hole-case when r.rule_snapshot->>'nineHoles'='back' then 9 else 0 end;
  if p_hole is null or offset_hole not between 1 and 9 or (r.rule_snapshot->>'format'<>'events'
    and not (case when r.rule_snapshot->>'nineHoles'='back' then offset_hole in (2,5,8) else offset_hole in (3,5,8) end))
    then raise exception 'Choose a contest hole.'; end if;
  if p_player is not null and not exists(select 1 from public.league_round_participants where week_id=p_week_id and player_id=p_player)
    then raise exception 'Choose a scheduled player.'; end if;
  update public.league_rounds set flag_winners=flag_winners || jsonb_build_object(p_hole::text,p_player)
    where week_id=p_week_id returning * into r;
  return r.flag_winners;
end $$;
create function public.set_league_flag(p_week_id text,p_hole integer,p_player bigint)
returns jsonb language sql security invoker set search_path='' as $$ select league_private.set_flag(p_week_id,p_hole,p_player); $$;
revoke all on function league_private.set_flag(text,integer,bigint),public.set_league_flag(text,integer,bigint) from public,anon,authenticated;
grant execute on function league_private.set_flag(text,integer,bigint),public.set_league_flag(text,integer,bigint) to authenticated;

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='league_scorecards')
  then alter publication supabase_realtime add table public.league_scorecards; end if;
end $$;
-- The immutable ledger handles retries. Only a posted prize explicitly linked to
-- a played round contributes to standings. Never copy private descriptions or receipts.
create function league_private.book_round_prize() returns trigger
language plpgsql set search_path='' as $$
declare round_id text := split_part(new.reference,':',2);
begin
  if new.reference !~ '^league-round:2027[0-9]{4}$' or not exists (
    select 1 from public.league_rounds r where r.week_id=round_id and r.date between date '2027-01-01' and date '2027-12-31'
      and r.status in ('published','finalized')
  ) then raise exception 'Choose a published 2027 round.'; end if;
  insert into public.player_money(player_id,week_id,category,amount)
    values(new.player_id,round_id::integer,'Round prizes',new.amount_cents::numeric / 100)
    on conflict(player_id,week_id,category) do update set amount=public.player_money.amount+excluded.amount;
  return new;
end $$;
revoke all on function league_private.book_round_prize() from public,anon,authenticated;
create trigger league_round_prize after insert on public.league_ledger_entries
  for each row when (new.type='award' and new.status='posted' and new.reference like 'league-round:%')
  execute function league_private.book_round_prize();
commit;
