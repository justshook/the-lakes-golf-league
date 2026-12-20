-- Separate one-time registration from annual dues. Existing orders and receipts stay intact.
set local lock_timeout = '5s';
alter table league_private.dues_products
 drop constraint dues_products_season_key,
 add column kind text not null default 'annual_dues' check (kind in ('annual_dues','registration')),
 add unique(season,kind);
insert into league_private.dues_products(id,name,season,amount_cents,currency,kind)
 values ('lakes-registration-2027','2027 Lakes League registration',2027,2000,'usd','registration');

alter table league_private.stripe_orders
 add column checkout_email text,
 add column registration_type text check(registration_type in ('full-time','substitute')),
 add column seat smallint check(seat between 1 and 48),
 add constraint registration_order check(
   (registration_type is not null) = (product_id is not distinct from 'lakes-registration-2027')
   and (seat is not null) = (registration_type is not distinct from 'full-time')
   and (registration_type is null or (season=2027 and amount_cents=2000)));
drop index league_private.stripe_one_annual_purchase;
create unique index stripe_one_annual_purchase on league_private.stripe_orders(player_id,livemode,season)
 where product_id is not null and registration_type is null and status not in ('failed','expired');
create unique index stripe_one_registration on league_private.stripe_orders(player_id,livemode,season)
 where registration_type is not null and status not in ('failed','expired');
-- The unique seat and range constraint protect the cap even under simultaneous checkouts.
create unique index stripe_one_seat on league_private.stripe_orders(livemode,season,seat)
 where seat is not null and status not in ('failed','expired');

-- Snapshot last season's membership. Never change a player's historical roster type.
create table league_private.returning_players_2027 (
 player_id bigint primary key references public.players(id),
 prior_type text not null check(prior_type in ('full-time','substitute')),
 invited_email text, token uuid unique, expires_at timestamptz
);
alter table league_private.returning_players_2027 enable row level security;
revoke all on league_private.returning_players_2027 from public,anon,authenticated,service_role;
insert into league_private.returning_players_2027(player_id,prior_type)
 select id,type from public.players where type in ('full-time','substitute')
 -- The earlier registration demo added a fictional full-time player to the roster.
 and lower(trim(name)) is distinct from 'registration preview test';

create function league_private.registration_email(player bigint) returns text
language sql stable set search_path='' as $$
 select lower(trim(p.email)) from public.players p where p.id=player
 and lower(trim(p.email)) ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
 and not exists(select 1 from public.players other where other.id<>p.id and lower(trim(other.email))=lower(trim(p.email)));
$$;
revoke all on function league_private.registration_email(bigint) from public,anon,authenticated,service_role;

-- Only the commissioner can generate a mail merge. Repeated exports preserve valid links.
create function public.league_registration_list(p_user uuid,p_live boolean,p_issue boolean) returns jsonb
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
  'ready',league_private.registration_email(p.id) is not null,
  'email',case when p_issue then r.invited_email end,
  'token',case when p_issue and r.invited_email is not null then r.token end) order by p.name)
  from league_private.returning_players_2027 r join public.players p on p.id=r.player_id
  left join league_private.stripe_orders o on o.player_id=p.id and o.livemode=p_live and o.season=2027
    and o.registration_type is not null and o.status not in ('failed','expired'));
end $$;

-- A personal link is only a prefill hint. Never exchange it for an Auth session.
create function public.league_registration_hint(p_token uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('email',r.invited_email,'player_id',r.player_id)
 from league_private.returning_players_2027 r where r.token=p_token and r.expires_at>now()
 and r.invited_email=league_private.registration_email(r.player_id);
$$;

create function public.league_registration_status(p_user uuid,p_live boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare player bigint:=league_private.payment_actor(p_user); prior text; saved league_private.stripe_orders;
begin
 select prior_type into prior from league_private.returning_players_2027 where player_id=player;
 if prior is null then return jsonb_build_object('eligible',false); end if;
 select * into saved from league_private.stripe_orders where player_id=player and livemode=p_live
  and registration_type is not null and season=2027 order by created_at desc limit 1;
 return jsonb_build_object('eligible',true,'prior_type',prior,'membership',saved.registration_type,
  'status',coalesce(saved.status,'unpaid'),'expires_at',saved.expires_at,'receipt',saved.receipt_url,
  -- Server-only lookup for the verified player's registration receipt.
  '_receipt_order',case when saved.status='paid' then saved.id end,
  'available',48-(select count(*) from league_private.stripe_orders where livemode=p_live
   and season=2027 and seat is not null and status not in ('failed','expired')));
end $$;

create function public.league_prepare_registration(p_user uuid,p_account text,p_live boolean,p_membership text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare player bigint:=league_private.payment_actor(p_user); product league_private.dues_products;
 saved league_private.stripe_orders; slot smallint;
begin
 if p_membership is null or p_membership not in ('full-time','substitute') then raise exception 'Invalid membership.'; end if;
 if not exists(select 1 from league_private.returning_players_2027 where player_id=player)
 then raise exception 'Returning player required.' using errcode='42501'; end if;
 select * into strict product from league_private.dues_products where id='lakes-registration-2027' and active;
 perform pg_advisory_xact_lock(hashtextextended('league-ledger:'||player::text,0));
 select * into saved from league_private.stripe_orders where player_id=player and livemode=p_live
  and season=product.season and registration_type is not null and status not in ('failed','expired') for update;
 if saved.id is not null then
  if saved.account_id<>p_account or saved.user_id<>p_user or
     (saved.status='creating' and saved.expires_at<now()+interval '31 minutes')
    then raise exception 'Checkout requires reconciliation.'; end if;
  if saved.registration_type<>p_membership then raise exception 'Membership already selected.'; end if;
  return to_jsonb(saved)||jsonb_build_object('product_name',product.name);
 end if;
 if (select count(*) from league_private.stripe_orders where player_id=player and created_at>now()-interval '1 hour')>=10
  then raise exception 'Checkout rate limit reached.'; end if;
 if p_membership='full-time' then
  perform pg_advisory_xact_lock(hashtextextended('lakes:2027:seats:'||p_live::text,0));
  select i into slot from generate_series(1,48) i where not exists(
    select 1 from league_private.stripe_orders where seat=i and season=2027 and livemode=p_live
      and status not in ('failed','expired')) order by i limit 1;
  if slot is null then raise exception 'Full-time spots unavailable.'; end if;
 end if;
 insert into league_private.stripe_orders(player_id,user_id,amount_cents,currency,livemode,account_id,
  balance_fingerprint,last_checkout_at,product_id,season,registration_type,seat,checkout_email)
 values(player,p_user,product.amount_cents,product.currency,p_live,p_account,product.id,now(),
  product.id,product.season,p_membership,slot,(select email from auth.users where id=p_user)) returning * into saved;
 return to_jsonb(saved)||jsonb_build_object('product_name',product.name);
end $$;

revoke all on function public.league_registration_list(uuid,boolean,boolean),public.league_registration_hint(uuid),
 public.league_registration_status(uuid,boolean),public.league_prepare_registration(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.league_registration_list(uuid,boolean,boolean),public.league_registration_hint(uuid),
 public.league_registration_status(uuid,boolean),public.league_prepare_registration(uuid,text,boolean,text) to service_role;

-- Use the paid registration for this season and mode, never last year's roster type.
create function league_private.paid_membership(p_player bigint,p_live boolean,p_season integer)
returns text language sql stable set search_path='' as $$
 select registration_type from league_private.stripe_orders
 where player_id=p_player and livemode=p_live and season=p_season
  and registration_type is not null and status='paid';
$$;
revoke all on function league_private.paid_membership(bigint,boolean,integer) from public,anon,authenticated,service_role;

-- Scope the existing annual functions to dues and keep ledger identities separate.
create or replace function public.league_prepare_annual_checkout(p_user uuid,p_account text,p_live boolean,p_product text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare player bigint; product league_private.dues_products; saved league_private.stripe_orders;
begin
 player:=league_private.payment_actor(p_user);
 select * into product from league_private.dues_products where id=p_product and active and kind='annual_dues';
 if product.id is null then raise exception 'Annual dues product is unavailable.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('league-ledger:'||player::text,0));
 if league_private.paid_membership(player,p_live,product.season) is distinct from 'full-time' then
  raise exception 'Confirmed full-time membership required.' using errcode='42501';
 end if;
 select * into saved from league_private.stripe_orders where player_id=player and livemode=p_live and product_id=product.id and season=product.season and status not in ('failed','expired') for update;
 if saved.id is not null then
  if saved.account_id<>p_account then raise exception 'Payment account changed; reconcile annual purchase.'; end if;
  if saved.status='creating' and saved.created_at<now()-interval '23 hours' then raise exception 'Checkout requires reconciliation.'; end if;
  if saved.status in ('creating','open') then
   if saved.last_checkout_at>now()-interval '3 seconds' then raise exception 'Please wait before retrying.'; end if;
   update league_private.stripe_orders set last_checkout_at=now() where id=saved.id;
  end if;
  return to_jsonb(saved)||jsonb_build_object('product_name',product.name);
 end if;
 if exists(select 1 from public.league_ledger_entries where player_id=player and provenance='manual_external' and product_id is null and type in ('charge','payment','refund') and status='posted') then raise exception 'Manual dues records require season reconciliation.'; end if;
 if (select count(*) from league_private.stripe_orders where player_id=player and created_at>now()-interval '1 hour')>=10 then raise exception 'Checkout rate limit reached.'; end if;
 insert into league_private.stripe_orders(player_id,user_id,amount_cents,currency,livemode,account_id,balance_fingerprint,last_checkout_at,product_id,season)
 values(player,p_user,product.amount_cents,product.currency,p_live,p_account,product.id,now(),product.id,product.season) returning * into saved;
 return to_jsonb(saved)||jsonb_build_object('product_name',product.name);
end $$;

create or replace function public.league_annual_payment_history(p_user uuid,p_live boolean,p_player bigint default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare player bigint; history jsonb; state text; product league_private.dues_products;
begin
 player:=league_private.payment_actor(p_user,p_player);
 select * into strict product from league_private.dues_products where id='lakes-dues-2027';
 history:=public.league_payment_history(p_user,p_player);
 select coalesce(jsonb_agg(item||jsonb_build_object('product_id',o.product_id,'season',o.season,'product_name',d.name) order by o.created_at desc),'[]'::jsonb)
 into history from jsonb_array_elements(history->'orders') item join league_private.stripe_orders o on o.id=(item->>'id')::uuid
 left join league_private.dues_products d on d.id=o.product_id;
 select status into state from league_private.stripe_orders where player_id=player and livemode=p_live and product_id=product.id and season=product.season order by created_at desc limit 1;
 if (state is null or state in ('failed','expired')) and exists(select 1 from public.league_ledger_entries where player_id=player and provenance='manual_external' and product_id is null and type in ('charge','payment','refund') and status='posted') then state:='review_required'; end if;
 return jsonb_build_object('membership',league_private.paid_membership(player,p_live,product.season),
 'orders',history,'due_cents',league_private.payment_due(player),'dues_status',coalesce(state,'unpaid'),
 'product',jsonb_build_object('id',product.id,'name',product.name,'season',product.season,'amount_cents',product.amount_cents,'currency',product.currency));
end $$;

-- Annotate only trusted provider inserts. On live settlement, atomically post the
-- season's charge AND its payment. Test checkout and abandoned sessions add no dues.
create or replace function league_private.annotate_annual_payment() returns trigger language plpgsql security definer set search_path='' as $$
declare o league_private.stripe_orders; payment_id text; charge_id text;
begin
 perform pg_advisory_xact_lock(hashtextextended('league-ledger:'||new.player_id::text,0));
 if new.provenance<>'stripe_verified' then
  if new.type in ('charge','payment','refund') and exists(select 1 from league_private.stripe_orders where player_id=new.player_id and livemode and product_id is not null and status in ('creating','open','pending')) then raise exception 'Reconcile the active annual Checkout before recording manual dues.'; end if;
  if new.product_id is not null or new.season is not null then raise exception 'Annual purchase fields are server controlled.'; end if;
  return new;
 end if;
 payment_id:=case when new.type='payment' then new.id when new.type='refund' then new.related_entry_id else null end;
 if payment_id is null or payment_id not like 'stripe:payment:%' then return new; end if;
 select * into o from league_private.stripe_orders where id=substring(payment_id from 16)::uuid;
 if o.product_id is null then return new; end if;
 if not o.livemode or o.player_id<>new.player_id then raise exception 'Annual purchase context mismatch.'; end if;
 if o.registration_type is not null then new.description:=o.season::text||' registration · '||o.registration_type||' '||new.type; end if;
 new.product_id:=o.product_id; new.season:=o.season;
 if new.type='payment' then
  if new.amount_cents<>o.amount_cents then raise exception 'Annual amount mismatch.'; end if;
  charge_id:=case when o.registration_type is null then 'stripe:dues:' else 'stripe:registration:' end||o.player_id::text||':'||o.season::text;
  insert into public.league_ledger_entries(id,idempotency_key,player_id,type,status,amount_cents,currency,description,occurred_at,recorded_by,provenance,product_id,season)
  values(charge_id,charge_id,o.player_id,'charge','posted',o.amount_cents,'USD',o.season::text||case when o.registration_type is null then ' annual league dues' else ' registration · '||o.registration_type end,new.occurred_at,o.user_id,'stripe_verified',o.product_id,o.season)
  on conflict(id) do nothing;
  if not exists(select 1 from public.league_ledger_entries where id=charge_id and provenance='stripe_verified' and player_id=o.player_id and type='charge' and status='posted' and amount_cents=o.amount_cents and product_id=o.product_id and season=o.season) then raise exception 'Annual ledger identity conflict.'; end if;
 end if;
 return new;
end $$;
