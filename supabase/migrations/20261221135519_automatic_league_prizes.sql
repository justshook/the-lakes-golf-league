-- One authoritative projection from submitted cards. No client-supplied amounts.
begin;
create function league_private.prize_schedule_2027()
returns table(kind text, net integer[],gross integer[],flag integer)
language sql immutable set search_path='' as $$
  -- Whole dollars. Team purses are divided across the finishing members.
  values ('individual',array[80,50,30],array[50,30],15),
         ('pair',array[140,90,50],'{}'::int[],15),
         ('team',array[220,140,60],'{}'::int[],15),
         ('cup',array[1200],'{}'::int[],15),
         ('events','{}'::int[],'{}'::int[],25),
         ('A',array[300,150,75],array[75],15),
         ('B',array[225,125,50],array[50],15),
         ('C',array[125,75,25],array[25],15)
$$;

create function league_private.prize_rounds_2027(at_time timestamptz)
returns table(wid text,w integer,fmt text,kind text,rules jsonb,flags jsonb,closed boolean)
language sql stable set search_path='' as $$
  select r.week_id,(rule_snapshot->>'seasonWeek')::int,game,
    case when game in ('individual','throw-three','player-b','tees','three-club') then 'individual'
         when game in ('pick','2-person','two-ball') then 'pair'
         when game in ('4-person','shamble','two-low','mixed-net','one-two-three') then 'team'
         when game in ('singles','fourball') then 'cup'
         else game end,
    r.rule_snapshot,r.flag_winners,r.status='finalized' or at_time >= (r.date+time '20:00') at time zone 'America/Chicago'
  from public.league_rounds r
  cross join lateral (select r.rule_snapshot->>'format' game) fmt
  where r.date between date '2027-01-01' and date '2027-12-31'
    and r.rule_snapshot->>'seasonWeek' ~ '^([1-9]|1[0-9]|20)$'
    and r.status in ('published','finalized')
$$;

-- Reproduce the hole handicap order in summarizeCard, including plus handicaps.
create function league_private.prizes_2027(at_time timestamptz)
returns table(week_id integer,player_id integer,category text,cents bigint)
language sql stable set search_path='' as $$
with rounds as materialized (select * from league_private.prize_rounds_2027(at_time)),
rates as materialized (select * from league_private.prize_schedule_2027()),
cards as materialized (
 select r.wid,r.w,r.fmt,r.kind,c.entry_key,c.team_id,c.member_ids,c.partner_id,
 c.handicap_used hcp,c.gross_scores,c.holes
 from rounds r join public.league_scorecards c on c.week_id=r.wid
 where r.closed and c.submitted_at is not null and r.kind<>'events'
), holes as (
 select c.*,i,c.gross_scores[i] raw,
 row_number() over(partition by wid,entry_key order by (holes->(i-1)->>'handicapIndex')::int * sign(hcp),i) stroke_order
 from cards c cross join generate_series(1,9) i
), strokes as materialized (
 select wid,w,fmt,kind,entry_key,team_id,member_ids,partner_id,i,raw,
 raw-case when fmt='mixed-net' and i%3=2 then 0 else sign(hcp)::int *
   (abs(hcp)/9 + (stroke_order<=abs(hcp)%9)::int) end as net
 from holes
), totals as materialized (
 select wid,w,fmt,kind,entry_key,member_ids,partner_id,sum(raw)::int gross,
 case when fmt='throw-three' then (select sum(x)::int from unnest((array_agg(net order by net))[1:6]) x)
 else sum(net)::int end score
 from strokes group by wid,w,fmt,kind,entry_key,member_ids,partner_id
), own_team as (
 select wid,team_id,kind,i,array_agg(member_ids[1] order by member_ids[1]) ids,
 case when fmt='one-two-three' then min(net)
       + case when i%3<>1 then (array_agg(net order by net))[2] else 0 end
       + case when i%3=0 then (array_agg(net order by net))[3] else 0 end
      when fmt='two-low' then min(net)+(array_agg(net order by net))[2]
      when fmt='mixed-net' and i%3=0 then max(net)
      else min(net) end score
 from strokes where fmt in ('two-ball','shamble','one-two-three','two-low','mixed-net')
 group by wid,team_id,kind,fmt,i
 having count(*)>=case when kind='pair' then 2 else 3 end
), champ as (
 select finale.wid,finale.rules->'flights'->>(t.member_ids[1]::text) as flight,t.member_ids,
 sum(t.score)::int score,sum(t.gross)::int gross
 from (select *,row_number() over(partition by member_ids[1] order by w) nine
       from totals where kind='championship' and w between 17 and 19) t
 join rounds finale on finale.w=19 and finale.kind='championship' and finale.closed
 where t.nine<=2 group by 1,2,3 having count(*)=2
), entries(wid,kind,ids,score,gross) as (
 select wid,kind,member_ids,score,case when kind='individual' then gross end
 from totals where kind='individual' or fmt in ('2-person','4-person')
 union all
 select wid,kind,ids,sum(score)::int,null from own_team group by wid,kind,team_id,ids having count(*)=9
 union all
 select distinct a.wid,'pair',array[least(a.member_ids[1],b.member_ids[1]),greatest(a.member_ids[1],b.member_ids[1])],
   a.score+b.score,null::int from totals a join totals b on a.wid=b.wid and a.partner_id=b.member_ids[1] where a.fmt='pick'
 union all
 select wid,flight,member_ids,score,gross from champ where flight in ('A','B','C')
), standings as (
 select e.wid,e.kind,e.ids,k.title,k.value,k.purse,
 rank() over(partition by e.wid,e.kind,k.title order by k.value) place,
 count(*) over(partition by e.wid,e.kind,k.title,k.value) tied,
 row_number() over(partition by e.wid,e.kind,k.title,k.value order by e.ids) seq
 from entries e join rates r using(kind)
 cross join lateral (values ('Net',e.score,r.net),('Gross',e.gross,r.gross)) k(title,value,purse)
 where k.value is not null and cardinality(k.purse)>0
), podium as (
 select wid,ids,case when kind in ('A','B','C') then kind||' Flight · ' else '' end
 ||title||' '||case when tied>1 then 'T' else '' end||place as label,
 pool/tied+(seq<=pool%tied)::int amount
 from standings cross join lateral (
  select sum(x)*100 pool from unnest(purse[place::int:(place+tied-1)::int]) x
 ) p where place<=cardinality(purse)
), cup_players as (
 select r.wid,m.match_no,side.num,person.id::bigint pid
 from rounds r cross join lateral jsonb_array_elements(r.rules->'matches') with ordinality m(pairing,match_no)
 cross join lateral jsonb_array_elements(m.pairing) with ordinality side(players,num)
 cross join lateral jsonb_array_elements_text(side.players) person(id)
 where r.closed and r.kind='cup'
), balls as (
 select p.wid,p.match_no,p.num,s.i,min(s.net) ball
 from cup_players p left join strokes s on p.wid=s.wid and p.pid=s.member_ids[1]
 group by p.wid,p.match_no,p.num,s.i
 having count(s.net)=(select count(*) from cup_players x where (x.wid,x.match_no,x.num)=(p.wid,p.match_no,p.num))
), matches as (
 select x.wid,x.match_no,sign(sum(sign(y.ball-x.ball))) outcome
 from balls x join balls y using(wid,match_no,i)
 where x.num=1 and y.num=2 group by 1,2 having count(*)=9
), sides as (
 select p.num,array_agg(distinct p.pid order by p.pid) ids
 from cup_players p join matches m using(wid,match_no) group by p.num
), cup as (
 select r.wid,s.ids,'Ryder Cup' label,(pr.net[1]*100 / case when lead=0 then 2 else 1 end)::bigint amount
 from sides s cross join (select sum(outcome) lead from matches) total
 cross join (select wid from rounds where kind='cup' order by w desc limit 1) finale
 join rounds r on r.wid=finale.wid join rates pr on pr.kind=r.kind
 where r.closed and (lead=0 or s.num=1 and lead>0 or s.num=2 and lead<0)
   and exists(select 1 from rounds where fmt='singles' and closed)
), pools as (
 select * from podium union all select * from cup
 union all
 select r.wid,array[f.id::bigint],case when r.kind='events' then 'Hole ' else 'Greenie ' end||f.hole,
  (case when r.kind='events' then 25 else 15 end *100)::bigint
 from rounds r cross join lateral jsonb_each_text(r.flags) f(hole,id) where f.id is not null
), shares as (
 select wid::integer wk,pid::integer person,'Auto · '||label prize,
 amount/cardinality(ids)+(pos<=amount%cardinality(ids))::int paid
 from pools cross join lateral unnest(ids) with ordinality parts(pid,pos)
)
select wk,person,prize,sum(paid)::bigint from shares where paid>0 group by 1,2,3
$$;

-- Keep corrections auditable without mutating the immutable payment ledger.
create table league_private.prize_history_2027 (
  id bigint generated always as identity primary key, changed_at timestamptz not null default clock_timestamp(),
  week_id int not null, player_id int not null, category text not null, before_cents bigint, after_cents bigint
);
alter table league_private.prize_history_2027 enable row level security;
revoke all on league_private.prize_history_2027 from public,anon,authenticated;

create function league_private.refresh_prizes_2027()
returns void language plpgsql set search_path='' as $$
declare change record;
begin
  perform pg_advisory_xact_lock(hashtextextended('league-season-2027',0));
  for change in
    with due as materialized (select * from league_private.prizes_2027(clock_timestamp())),
    current_prizes as (
      select week_id,player_id,category,(amount*100)::bigint cents from public.player_money
      where week_id between 20270101 and 20271231 and category like 'Auto · %'
    )
    select week_id,player_id,category,o.cents previous,d.cents desired
    from current_prizes o full join due d using(week_id,player_id,category)
    where o.cents is distinct from d.cents order by player_id,week_id,category
  loop
    perform pg_advisory_xact_lock(hashtextextended('league-ledger:'||change.player_id::text,0));
    insert into league_private.prize_history_2027(week_id,player_id,category,before_cents,after_cents)
      values(change.week_id,change.player_id,change.category,change.previous,change.desired);
    if change.desired is null then
      delete from public.player_money where week_id=change.week_id and player_id=change.player_id and category=change.category;
    else
      insert into public.player_money(week_id,player_id,category,amount)
        values(change.week_id,change.player_id,change.category,change.desired::numeric/100)
        on conflict(week_id,player_id,category) do update set amount=excluded.amount;
    end if;
  end loop;
  if (select sum(amount) from public.player_money where week_id between 20270101 and 20271231 and category like 'Auto · %')>7680
    then raise exception 'Prizes exceed the 2027 season budget.'; end if;
end $$;

-- Reserve the full cost of each published game, including all flag holes.
-- Unpublished games can be exchanged in either order.
create function league_private.check_prize_budget_2027()
returns void language plpgsql set search_path='' as $$
declare reserved integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('league-season-2027',0));
  with scheduled as (select * from league_private.prize_rounds_2027(clock_timestamp())),
  purses as (
    select kind,(select coalesce(sum(v),0) from unnest(net||gross) v) purse,flag from league_private.prize_schedule_2027()
  )
  select coalesce(sum(case when s.kind='events' then 9*p.flag
              when s.kind in ('championship','cup') then 45 else 3*p.flag+p.purse end),0)
         +case when count(*) filter(where s.kind='cup')>0 then (select purse from purses where kind='cup') else 0 end
         +(select sum(purse) from purses where kind in ('A','B','C')) into reserved
    from scheduled s left join purses p using(kind);
  if reserved>7680 then raise exception 'This draw exceeds the $7,680 season budget. Select a lower-cost game.'; end if;
end $$;

create function league_private.update_prizes_2027() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.week_id !~ '^2027[0-9]{4}$' then return new; end if;
  if tg_table_name='league_rounds' then
    if not (new.rule_snapshot ? 'seasonWeek') then return new; end if;
    if new.status='published' and (new.rule_snapshot is distinct from old.rule_snapshot or new.status<>old.status)
      then perform league_private.check_prize_budget_2027(); end if;
    if new.status is not distinct from old.status and new.flag_winners is not distinct from old.flag_winners then return new; end if;
  elsif not exists(select 1 from league_private.prize_rounds_2027(clock_timestamp()) where wid=new.week_id and closed) then
    return new;
  end if;
  perform league_private.refresh_prizes_2027();
  return new;
end $$;

create trigger settle_round_prizes after update of status,rule_snapshot,flag_winners on public.league_rounds
  for each row execute function league_private.update_prizes_2027();
create trigger settle_late_prizes after update of submitted_at on public.league_scorecards
  for each row when (new.submitted_at is not null and old.submitted_at is null)
  execute function league_private.update_prizes_2027();

revoke all on function league_private.prize_schedule_2027(),league_private.prize_rounds_2027(timestamptz),
 league_private.prizes_2027(timestamptz),league_private.refresh_prizes_2027(),league_private.check_prize_budget_2027(),
 league_private.update_prizes_2027() from public,anon,authenticated;

-- Same commissioner RPC, with the current automatic award balance included in
-- the existing ceiling for recording completed payouts. No payments initiated.
create or replace function league_private.record_ledger_entry(p_entry jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_id text; v_key text; v_player bigint; v_type text; v_amount bigint;
  v_reference text; v_related text; v_description text; v_occurred timestamptz;
  existing public.league_ledger_entries; original public.league_ledger_entries;
  saved public.league_ledger_entries; total numeric;
begin
  if auth.uid() is null or not league_private.is_admin() then
    raise exception 'Commissioner access required.' using errcode='42501';
  end if;
  if jsonb_typeof(p_entry) is distinct from 'object' then raise exception 'Invalid ledger entry.'; end if;
  if p_entry->>'status' is distinct from 'posted' then raise exception 'Only confirmed entries can be recorded.'; end if;
  if p_entry->>'currency' is distinct from 'USD' then raise exception 'Only USD entries are supported.'; end if;
  if jsonb_typeof(p_entry->'amountCents') is distinct from 'number' or (p_entry->>'amountCents') !~ '^[0-9]+$' then
    raise exception 'Use positive integer cents.';
  end if;
  v_id:=trim(p_entry->>'id'); v_key:=trim(p_entry->>'idempotencyKey');
  v_player:=(p_entry->>'playerId')::bigint; v_type:=p_entry->>'type';
  v_amount:=(p_entry->>'amountCents')::bigint;
  v_reference:=nullif(trim(p_entry->>'reference'),''); v_related:=nullif(trim(p_entry->>'relatedEntryId'),'');
  v_description:=coalesce(p_entry->>'description',''); v_occurred:=(p_entry->>'occurredAt')::timestamptz;
  if v_id is null or v_key is null or length(v_id) not between 1 and 200 or length(v_key) not between 1 and 200 then
    raise exception 'Stable entry and idempotency identifiers are required.';
  end if;
  if v_player is null or not exists(select 1 from public.players where id=v_player) then raise exception 'Unknown player.'; end if;
  if v_type is null or v_type not in ('charge','payment','award','payout','refund') then raise exception 'Unsupported ledger entry.'; end if;
  if v_amount is null or v_amount not between 1 and 9007199254740991 then raise exception 'Invalid amount.'; end if;
  if v_occurred is null or not isfinite(v_occurred) then raise exception 'A valid entry date is required.'; end if;
  if v_occurred>clock_timestamp()+interval '5 minutes' then raise exception 'Confirmed entries cannot be dated in the future.'; end if;
  if length(v_description)>500 then raise exception 'Description is too long.'; end if;
  if v_type in ('payment','payout','refund') and v_reference is null then raise exception 'A receipt or payment reference is required.'; end if;
  if v_reference is not null and length(v_reference)>200 then raise exception 'Reference is too long.'; end if;
  if (v_type='refund')<>(v_related is not null) then raise exception 'Only refunds must reference an original payment.'; end if;

  -- One financial change per player at a time: protects refund and payout totals
  -- from concurrent requests passing a balance check before either inserts.
  perform pg_advisory_xact_lock(hashtextextended('league-ledger:'||v_player::text,0));
  select * into existing from public.league_ledger_entries where id=v_id or idempotency_key=v_key limit 1;
  if existing.id is not null then
    if existing.id<>v_id or existing.idempotency_key<>v_key or existing.player_id<>v_player or
       existing.type<>v_type or existing.amount_cents<>v_amount or existing.status<>'posted' or
       existing.reference is distinct from v_reference or existing.related_entry_id is distinct from v_related or
       existing.description<>v_description or existing.occurred_at<>v_occurred then
      raise exception 'This request identifier was already used for a different entry.';
    end if;
    return to_jsonb(existing);
  end if;
  if v_type in ('payment','payout','refund') and exists (
    select 1 from public.league_ledger_entries where type=v_type and reference=v_reference and status='posted'
  ) then raise exception 'This money movement has already been recorded.'; end if;
  if v_type='refund' then
    select * into original from public.league_ledger_entries where id=v_related;
    if original.id is null or original.type<>'payment' or original.status<>'posted' or original.player_id<>v_player then
      raise exception 'Refund must reference this player''s confirmed payment.';
    end if;
    select coalesce(sum(amount_cents),0) into total from public.league_ledger_entries
      where related_entry_id=v_related and type='refund' and status in ('posted','pending');
    if total+v_amount>original.amount_cents then raise exception 'Refund exceeds the original payment.'; end if;
  end if;
  if v_type='award' and v_reference like 'league-round:2027%' and exists(
    select 1 from public.league_rounds where week_id=split_part(v_reference,':',2) and rule_snapshot ? 'seasonWeek'
  ) then raise exception 'Prizes for numbered weeks post automatically.'; end if;
  if v_type='payout' then
    select coalesce(sum(case when type='award' and status='posted' then amount_cents
      when type='payout' and status in ('posted','pending') then -amount_cents else 0 end),0)
      into total from public.league_ledger_entries where player_id=v_player;
    total:=total+coalesce((select sum(amount*100) from public.player_money
      where player_id=v_player and week_id between 20270101 and 20271231 and category like 'Auto · %'),0);
    if v_amount>total then raise exception 'Payout exceeds recorded prize awards. Reconcile historical awards first.'; end if;
  end if;
  select coalesce(sum(amount_cents),0) into total from public.league_ledger_entries where player_id=v_player and type=v_type and status='posted';
  if total+v_amount>9007199254740991 then raise exception 'Total exceeds supported precision.'; end if;

  insert into public.league_ledger_entries(id,idempotency_key,player_id,type,status,amount_cents,currency,reference,related_entry_id,description,occurred_at,recorded_by)
    values(v_id,v_key,v_player,v_type,'posted',v_amount,'USD',v_reference,v_related,v_description,v_occurred,auth.uid()) returning * into saved;
  return to_jsonb(saved);
end $$;

-- Supabase scheduler. 01:00 UTC Tuesday is Monday 8 PM CDT. The second
-- hour covers standard time. Repeat once for transient failures.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('lakes-prizes-2027','0,5 1,2 * * 2',
  $job$select league_private.refresh_prizes_2027() where current_date between date '2027-01-01' and date '2028-01-01'$job$);
commit;
