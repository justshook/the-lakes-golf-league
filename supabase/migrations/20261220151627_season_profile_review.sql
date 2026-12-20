-- Only current, verified, paid members may review their own record.
create table league_private.profile_reviews_2027 (
  player_id bigint primary key references public.players(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  verified_email text not null,
  photo bytea not null check (octet_length(photo) between 256 and 131072
    and substring(photo from 1 for 3) = decode('ffd8ff','hex')
    and substring(photo from octet_length(photo)-1) = decode('ffd9','hex')),
  reviewed_at timestamptz not null default now()
);
alter table league_private.profile_reviews_2027 enable row level security;
revoke all on league_private.profile_reviews_2027 from public, anon, authenticated, service_role;

create function league_private.season_profile() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'phone',p.phone,'email',p.email,'handicap_id',p.cdga_id,'handicap',p.handicap,
    'photo',replace(encode(r.photo,'base64'),E'\n',''),
    'complete',coalesce(r.verified_email=lower(trim(u.email)) and lower(trim(p.email))=r.verified_email,false)
  )
  from public.players p join auth.users u on u.id=auth.uid() and u.email_confirmed_at is not null
  left join league_private.profile_reviews_2027 r on r.player_id=p.id and r.user_id=u.id
  where auth.uid() is not null and p.id=league_private.current_player_id()
    and exists (select 1 from league_private.stripe_orders o where o.player_id=p.id and o.user_id=u.id
      and o.livemode and o.season=2027 and o.product_id='lakes-registration-2027' and o.status='paid');
$$;
revoke all on function league_private.season_profile() from public,anon,authenticated;
grant execute on function league_private.season_profile() to authenticated;

-- Run the existing identity claim first, including on a player's first sign-in.
create or replace function public.claim_league_player() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare account jsonb:=league_private.claim_player();
begin
  return account || jsonb_build_object('season',league_private.season_profile());
end $$;

create function league_private.review_profile(p_email text,p_phone text,p_photo text,
  p_availability text[],p_handicap_id text,p_handicap numeric) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  player bigint:=league_private.current_player_id();
  verified text;
begin
  if auth.uid() is null or player is null or league_private.season_profile() is null then
    raise exception 'Paid registration required.' using errcode='42501';
  end if;
  select lower(trim(email)) into verified from auth.users where id=auth.uid() and email_confirmed_at is not null;
  if verified is null or verified is distinct from lower(trim(p_email)) then
    raise exception 'Confirm your account email first.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('league-registration-email:'||verified,0));
  if exists(select 1 from public.players where id<>player and lower(trim(email))=verified) then
    raise exception 'Contact the commissioner about your roster email.' using errcode='22023';
  end if;
  if p_phone is null or length(p_phone)>40 or p_phone !~ '^\+?[0-9 ().-]+$'
     or length(regexp_replace(p_phone,'[^0-9]','','g')) not between 7 and 15
     or p_photo is null or length(p_photo)>174764
     or p_handicap_id is null or length(trim(p_handicap_id)) not between 1 and 40
     or p_handicap_id ~ '[[:cntrl:]]' or p_handicap_id !~ '[0-9]'
     or p_handicap is null or p_handicap not between -10 and 54 or round(p_handicap,1)<>p_handicap
     or coalesce(cardinality(p_availability),0)<5
     or cardinality(p_availability)<>(select count(distinct t) from unnest(p_availability) t) then
    raise exception 'Check your contact information, photo, tee times and handicap.' using errcode='22023';
  end if;
  -- Use the scheduler's existing validation. All changes commit together or roll back.
  perform league_private.set_availability(p_availability);
  update public.players set email=verified,phone=trim(p_phone),cdga_id=trim(p_handicap_id),handicap=p_handicap
    where id=player;
  insert into league_private.profile_reviews_2027(player_id,user_id,verified_email,photo)
    values(player,auth.uid(),verified,decode(p_photo,'base64'))
    on conflict(player_id) do update set user_id=excluded.user_id,verified_email=excluded.verified_email,
      photo=excluded.photo,reviewed_at=now();
  return league_private.season_profile();
end $$;
revoke all on function league_private.review_profile(text,text,text,text[],text,numeric) from public,anon,authenticated;
grant execute on function league_private.review_profile(text,text,text,text[],text,numeric) to authenticated;
create function public.save_season_profile(p_email text,p_phone text,p_photo text,
  p_availability text[],p_handicap_id text,p_handicap numeric) returns jsonb
language sql security invoker set search_path='' as $$
  select league_private.review_profile(p_email,p_phone,p_photo,p_availability,p_handicap_id,p_handicap);
$$;
revoke all on function public.save_season_profile(text,text,text,text[],text,numeric) from public,anon,authenticated;
grant execute on function public.save_season_profile(text,text,text,text[],text,numeric) to authenticated;

-- Preserve the existing service-only commissioner report and return a completion flag only.
create or replace function public.league_registration_list(p_user uuid,p_live boolean,p_issue boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null
  and raw_app_meta_data->>'league_role'='admin') then raise exception 'Commissioner required.' using errcode='42501'; end if;
 if p_issue then
  update league_private.returning_players_2027 r set invited_email=league_private.registration_email(r.player_id),
   token=gen_random_uuid(),expires_at=now()+interval '30 days'
   where token is null or expires_at<=now() or invited_email is distinct from league_private.registration_email(r.player_id);
 end if;
 return (select jsonb_agg(jsonb_build_object('name',p.name,'prior_type',r.prior_type,
  'status',coalesce(o.status,'unpaid'),'registration_type',o.registration_type,
  'profile_complete',coalesce(p_live and o.status='paid' and exists(
    select 1 from league_private.profile_reviews_2027 v join auth.users u on u.id=v.user_id
    where v.player_id=p.id and v.user_id=o.user_id and v.verified_email=lower(trim(u.email))
      and v.verified_email=lower(trim(p.email)) and u.email_confirmed_at is not null),false),
  'ready',league_private.registration_email(p.id) is not null,
  'email',case when p_issue then r.invited_email end,
  'token',case when p_issue and r.invited_email is not null then r.token end) order by p.name)
  from league_private.returning_players_2027 r join public.players p on p.id=r.player_id
  left join league_private.stripe_orders o on o.player_id=p.id and o.livemode=p_live and o.season=2027
    and o.registration_type is not null and o.status not in ('failed','expired'));
end $$;
