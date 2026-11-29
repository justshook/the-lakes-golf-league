-- Apply to new edits and submissions. Previously submitted cards remain readable.
create function league_private.enforce_hole_score_cap()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  hole_index integer;
  maximum integer;
begin
  for hole_index in 1..9 loop
    if new.gross_scores[hole_index] is not null
      and (new.gross_scores[hole_index] is distinct from old.gross_scores[hole_index]
        or (new.submitted_at is not null and old.submitted_at is null)) then
      maximum := (new.holes -> (hole_index - 1) ->> 'par')::integer + 4;
      if new.gross_scores[hole_index] > maximum then
        raise exception 'Hole % has a maximum gross score of % (par plus four).', hole_index, maximum;
      end if;
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function league_private.enforce_hole_score_cap() from public, anon, authenticated;
create trigger enforce_hole_score_cap before update of gross_scores, submitted_at
  on public.league_scorecards for each row execute function league_private.enforce_hole_score_cap();

-- The old aggregate endpoint has no hole scores to validate.
create or replace function public.submit_league_score(
  p_week_id text,
  p_gross_score integer,
  p_birdie_holes integer[] default '{}',
  p_eagle_holes integer[] default '{}'
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'Use the live scorecard to record each hole before submitting.' using errcode = '42501';
end;
$$;

revoke execute on function league_private.submit_score(text, integer, integer[], integer[])
  from public, anon, authenticated;
