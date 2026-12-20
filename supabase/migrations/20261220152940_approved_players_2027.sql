-- Preserve old application records. Only newly submitted 2027 applications use the deposit.
set local lock_timeout = '5s';
alter table league_private.registrations
  drop constraint registrations_fee_cents_check,
  drop constraint registrations_check,
  add constraint registration_amount check (fee_cents=2000 or
    fee_cents=case when membership_type='full_time' then 18000 else 0 end);

create or replace function league_private.set_availability(p_availability text[]) returns text[]
language plpgsql security definer set search_path='' as $$
declare player bigint := league_private.current_player_id();
begin
  if auth.uid() is null or player is null then raise exception 'Link your league account first.' using errcode='42501'; end if;
  if p_availability is null or cardinality(p_availability) not between 5 and 12
    or cardinality(p_availability)<>(select count(distinct t) from unnest(p_availability) t) or exists (
    select 1 from unnest(p_availability) t where t is null or t not in ('3:30 PM','3:40 PM','3:50 PM','4:00 PM','4:10 PM','4:20 PM','4:30 PM','4:40 PM','4:50 PM','5:00 PM','5:10 PM','5:20 PM')
  ) then raise exception 'Select at least five different league tee times.'; end if;
  insert into public.league_player_preferences(user_id,player_id,availability) values(auth.uid(),player,p_availability)
    on conflict(user_id) do update set availability=excluded.availability,updated_at=clock_timestamp();
  return p_availability;
end $$;

create or replace function league_private.submit_registration(p_user uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare email_address text; linked bigint; matches integer; matched bigint; saved league_private.registrations;
 first_text text:=btrim(p_data->>'first_name'); last_text text:=btrim(p_data->>'last_name');
 phone_text text:=btrim(p_data->>'phone'); id_text text:=btrim(p_data->>'handicap_id');
 index_number numeric; member text:=p_data->>'membership_type'; times jsonb:=p_data->'availability';
begin
 email_address:=league_private.registration_actor(p_user);
 perform pg_advisory_xact_lock(hashtextextended('league-account:'||p_user::text,0));
 perform pg_advisory_xact_lock(hashtextextended('league-registration-email:'||email_address,0));
 select player_id into linked from league_private.player_accounts where user_id=p_user;
 if linked is null then
  select count(*),min(id) into matches,matched from public.players where lower(btrim(email))=email_address;
  if matches>1 then raise exception 'Roster email requires commissioner review.' using errcode='22023'; end if;
  if matches=1 then
   insert into league_private.player_accounts(user_id,player_id) values(p_user,matched) on conflict do nothing;
   select player_id into linked from league_private.player_accounts where user_id=p_user;
   if linked is null then raise exception 'Player link requires commissioner review.' using errcode='42501'; end if;
  end if;
 end if;
 if linked is not null then return jsonb_build_object('existing_player',true,'player_id',linked); end if;
 select * into saved from league_private.registrations where user_id=p_user;
 if saved.id is not null then
  if saved.email<>email_address then raise exception 'Application email requires commissioner review.' using errcode='22023'; end if;
  return jsonb_build_object('application',to_jsonb(saved)-'user_id'-'decided_by');
 end if;
 if jsonb_typeof(p_data)<>'object' or exists(select 1 from jsonb_object_keys(p_data) k where k not in
 ('first_name','last_name','phone','handicap_id','handicap_index','availability','membership_type')) then raise exception 'Invalid registration fields.' using errcode='22023'; end if;
 if first_text is null or length(first_text) not between 1 and 80 or last_text is null or length(last_text) not between 1 and 80
 or phone_text is null or phone_text !~ '^\+?[0-9 ().-]+$' or length(phone_text)>40 or length(regexp_replace(phone_text,'[^0-9]','','g')) not between 7 and 15
 or id_text is null or length(id_text) not between 1 and 40 or id_text !~ '[0-9]' or id_text ~ '[[:cntrl:]]'
 or (first_text||last_text||phone_text) ~ '[[:cntrl:]]' then raise exception 'Check your name, phone and handicap ID.' using errcode='22023'; end if;
 if jsonb_typeof(p_data->'handicap_index')<>'number' then raise exception 'Enter a valid handicap index.' using errcode='22023'; end if;
 index_number:=(p_data->>'handicap_index')::numeric;
 if index_number is null or round(index_number,1)<>index_number or index_number not between -10 and 54 or member is null or member not in ('full_time','substitute') then raise exception 'Check handicap and membership.' using errcode='22023'; end if;
 if times is null or jsonb_typeof(times)<>'array' then raise exception 'Choose available tee times.' using errcode='22023'; end if;
 if jsonb_array_length(times) not between 5 and 12 or exists(select 1 from jsonb_array_elements_text(times) t where t is null or t not in
 ('3:30 PM','3:40 PM','3:50 PM','4:00 PM','4:10 PM','4:20 PM','4:30 PM','4:40 PM','4:50 PM','5:00 PM','5:10 PM','5:20 PM'))
 or (select count(distinct t) from jsonb_array_elements_text(times)t)<>jsonb_array_length(times) then raise exception 'Choose valid tee times.' using errcode='22023'; end if;
 insert into league_private.registrations(user_id,email,first_name,last_name,phone,handicap_id,handicap_index,availability,membership_type,fee_cents)
 values(p_user,email_address,first_text,last_text,phone_text,id_text,index_number,times,member,2000)
 returning * into saved;
 insert into league_private.registration_notifications(application_id,kind,recipient_user_id)
 select saved.id,'new_application',id from auth.users where email_confirmed_at is not null and raw_app_meta_data->>'league_role'='admin'
 on conflict do nothing;
 return jsonb_build_object('application',to_jsonb(saved)-'user_id'-'decided_by');
end $$;

create or replace function league_private.decide_registration(p_user uuid,p_application uuid,p_decision text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare saved league_private.registrations; applicant_email text; linked bigint; matches integer; new_player integer;
begin
 perform league_private.registration_actor(p_user);
 if not league_private.registration_admin(p_user) then raise exception 'Commissioner access required.' using errcode='42501'; end if;
 if p_decision is null or p_decision not in ('approved','rejected') then raise exception 'Invalid decision.' using errcode='22023'; end if;
 select * into saved from league_private.registrations where id=p_application for update;
 if saved.id is null then raise exception 'Application not found.' using errcode='22023'; end if;
 if saved.status=p_decision then return jsonb_build_object('application',to_jsonb(saved)-'user_id'-'decided_by'); end if;
 if saved.status<>'pending' then raise exception 'This application already has a decision.' using errcode='22023'; end if;
 applicant_email:=league_private.registration_actor(saved.user_id);
 if applicant_email<>saved.email then raise exception 'Application email changed; commissioner review required.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('league-account:'||saved.user_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('league-registration-email:'||saved.email,0));
 if p_decision='approved' then
  if exists(select 1 from league_private.player_accounts where user_id=saved.user_id) or exists(select 1 from public.players where lower(btrim(email))=saved.email) then
   raise exception 'A roster record now exists; reconcile this application before approval.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('league-registration-player-id',0));
  loop
   new_player:=nextval('league_private.registration_player_ids');
   exit when not exists(select 1 from public.players where id=new_player);
  end loop;
  insert into public.players(id,name,email,phone,cdga_id,handicap,availability,type)
  values(new_player,saved.first_name||' '||saved.last_name,saved.email,saved.phone,saved.handicap_id,saved.handicap_index,saved.availability,
   case when saved.membership_type='full_time' then 'full-time' else 'substitute' end);
  insert into league_private.player_accounts(user_id,player_id) values(saved.user_id,new_player);
  -- This private table is the checkout allowlist. Approval never holds a seat or marks an order paid.
  insert into league_private.returning_players_2027(player_id,prior_type)
    values(new_player,case when saved.membership_type='full_time' then 'full-time' else 'substitute' end);
 end if;
 update league_private.registrations set status=p_decision,player_id=new_player,decided_at=now(),decided_by=p_user where id=saved.id returning * into saved;
 insert into league_private.registration_notifications(application_id,kind,recipient_user_id)
 values(saved.id,'application_'||p_decision,saved.user_id) on conflict do nothing;
 return jsonb_build_object('application',to_jsonb(saved)-'user_id'-'decided_by');
end $$;

create or replace function league_private.registration_state(p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare own league_private.registrations; linked bigint; member text; admin boolean;
begin
 perform league_private.registration_actor(p_user);
 admin:=league_private.registration_admin(p_user);
 select * into own from league_private.registrations where user_id=p_user;
 select a.player_id,p.type into linked,member from league_private.player_accounts a join public.players p on p.id=a.player_id where a.user_id=p_user;
 return jsonb_build_object('application',case when own.id is null then null else (to_jsonb(own)-'user_id'-'decided_by')||jsonb_build_object('notification_status',league_private.registration_delivery(own.id)) end,
 'registration_paid',exists(select 1 from league_private.stripe_orders o where o.player_id=own.player_id and o.livemode and o.season=2027 and o.product_id='lakes-registration-2027' and o.status='paid' and o.refunded_cents=0),'is_admin',admin,'player_id',linked,'membership_type',case when member='full-time' then 'full_time' else member end,
 'applications',case when admin then coalesce((select jsonb_agg((to_jsonb(r)-'user_id'-'decided_by')||jsonb_build_object('notification_status',league_private.registration_delivery(r.id)) order by created_at) from league_private.registrations r),'[]'::jsonb) else '[]'::jsonb end,
 'notifications',(select jsonb_build_object('queued',count(*)filter(where n.status in ('queued','sending')),
 'failed',count(*)filter(where n.status='failed'),'unknown',count(*)filter(where n.status='unknown'),
 'sent',count(*)filter(where n.status='sent')) from league_private.registration_notifications n
 join league_private.registrations r on r.id=n.application_id where admin or r.user_id=p_user));
end $$;


-- Commissioners need current membership for scheduling, independent of historic roster type.
create function league_private.schedule_members_2027() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not league_private.is_admin() then
    raise exception 'Commissioner required.' using errcode='42501';
  end if;
  return (select coalesce(jsonb_object_agg(o.player_id,o.registration_type),'{}'::jsonb)
    from league_private.stripe_orders o
    where o.season=2027 and o.livemode and o.status='paid' and o.registration_type is not null
      and o.product_id='lakes-registration-2027');
end $$;
revoke all on function league_private.schedule_members_2027() from public,anon,authenticated;
grant execute on function league_private.schedule_members_2027() to authenticated;
create function public.schedule_members_2027() returns jsonb
language sql stable security invoker set search_path='' as $$ select league_private.schedule_members_2027(); $$;
revoke all on function public.schedule_members_2027() from public,anon;
grant execute on function public.schedule_members_2027() to authenticated;
