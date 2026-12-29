-- ANTIL: only two explicitly provisioned auth users can access club data.
begin;
create table public.members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 slot text unique not null check (slot in ('a','b')),
 display_name_ru text not null default '',
 display_name_uk text not null default '',
 display_name_en text not null default ''
);
alter table public.members enable row level security;
create function public.is_member() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.members where user_id=(select auth.uid()));
$$;
create function public.my_slot() returns text language sql stable security definer set search_path='' as $$
 select slot from public.members where user_id=(select auth.uid());
$$;
revoke all on function public.is_member(), public.my_slot() from public;
grant execute on function public.is_member(), public.my_slot() to authenticated;
create policy "read club membership" on public.members for select to authenticated using (public.is_member());
create table public.catalog_titles (
 id text primary key check(id ~ '^tmdb:(movie|tv):[0-9]+$'),
 data jsonb not null check(jsonb_typeof(data)='object'),
 updated_at timestamptz not null default now()
);
create table public.entries (
 owner text not null references public.members(slot) on delete cascade,
 title_id text not null references public.catalog_titles(id) on delete cascade,
 data jsonb not null check(jsonb_typeof(data)='object' and data->>'status' in ('planned','watching','watched','paused','dropped')),
 updated_at timestamptz not null default now(),
 primary key(owner,title_id),
 check(not (data ? 'rating') or (jsonb_typeof(data->'rating')='number' and (data->>'rating')::numeric between 1 and 10 and (data->>'rating')::numeric * 10=trunc((data->>'rating')::numeric*10)))
);
create table public.shared_items (
 title_id text primary key references public.catalog_titles(id) on delete cascade
);
create table public.recommendations (
 sender text not null references public.members(slot) on delete cascade,
 recipient text not null references public.members(slot) on delete cascade,
 title_id text not null references public.catalog_titles(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(sender,recipient,title_id), check(sender<>recipient)
);
create table public.tier_lists (
 id text primary key, owner text not null check(owner in ('a','b','shared')),
 data jsonb not null check(jsonb_typeof(data)='object')
);
create table public.collections (
 id text primary key, owner text not null check(owner in ('a','b','shared')),
 data jsonb not null check(jsonb_typeof(data)='object')
);
create table public.activity (
 id bigint generated always as identity primary key,
 owner text not null references public.members(slot) on delete cascade,
 title_id text not null references public.catalog_titles(id) on delete cascade,
 kind text not null check(kind in ('planned','watching','watched','paused','dropped','rating','rewatch')),
 score numeric,
 created_at timestamptz not null default now()
);
create table public.preferences (
 owner text primary key references public.members(slot) on delete cascade,
 data jsonb not null check(jsonb_typeof(data)='object')
);
alter table public.catalog_titles enable row level security;
alter table public.entries enable row level security;
alter table public.shared_items enable row level security;
alter table public.recommendations enable row level security;
alter table public.tier_lists enable row level security;
alter table public.collections enable row level security;
alter table public.activity enable row level security;
alter table public.preferences enable row level security;
revoke all on public.members,public.catalog_titles,public.entries,public.shared_items,public.recommendations,public.tier_lists,public.collections,public.activity,public.preferences from anon,authenticated;
grant select on public.members,public.catalog_titles,public.entries,public.shared_items,public.recommendations,public.tier_lists,public.collections,public.activity,public.preferences to authenticated;
grant insert,update on public.entries,public.recommendations,public.tier_lists,public.collections,public.preferences to authenticated;
grant insert,delete on public.shared_items to authenticated;
grant delete on public.entries,public.tier_lists,public.collections to authenticated;
grant insert on public.activity to authenticated;
grant usage,select on sequence public.activity_id_seq to authenticated;
grant select,insert,update on public.catalog_titles to service_role;
create policy "club reads catalog" on public.catalog_titles for select to authenticated using(public.is_member());
create policy "club reads entries" on public.entries for select to authenticated using(public.is_member());
create policy "owner inserts entry" on public.entries for insert to authenticated with check(owner=public.my_slot());
create policy "owner updates entry" on public.entries for update to authenticated using(owner=public.my_slot()) with check(owner=public.my_slot());
create policy "owner deletes entry" on public.entries for delete to authenticated using(owner=public.my_slot());
create policy "club reads shared" on public.shared_items for select to authenticated using(public.is_member());
create policy "club inserts shared" on public.shared_items for insert to authenticated with check(public.is_member());
create policy "club deletes shared" on public.shared_items for delete to authenticated using(public.is_member());
create policy "club reads recommendations" on public.recommendations for select to authenticated using(public.is_member());
create policy "sender inserts recommendation" on public.recommendations for insert to authenticated with check(sender=public.my_slot());
create policy "sender updates recommendation" on public.recommendations for update to authenticated using(sender=public.my_slot()) with check(sender=public.my_slot());
create policy "club reads tiers" on public.tier_lists for select to authenticated using(public.is_member());
create policy "edit own or shared tiers" on public.tier_lists for all to authenticated using(public.is_member() and owner in (public.my_slot(),'shared')) with check(public.is_member() and owner in (public.my_slot(),'shared'));
create policy "club reads collections" on public.collections for select to authenticated using(public.is_member());
create policy "edit own or shared collections" on public.collections for all to authenticated using(public.is_member() and owner in (public.my_slot(),'shared')) with check(public.is_member() and owner in (public.my_slot(),'shared'));
create policy "club reads activity" on public.activity for select to authenticated using(public.is_member());
create policy "owner inserts activity" on public.activity for insert to authenticated with check(owner=public.my_slot());
create policy "own preferences" on public.preferences for all to authenticated using(owner=public.my_slot()) with check(owner=public.my_slot());
-- Atomic JSON patch on a single title, not a whole-account snapshot. RLS applies.
create function public.patch_entry(p_title_id text,p_patch jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
 declare v_owner text := public.my_slot(); v_new jsonb; v_old jsonb; v_kind text;
 begin
 if v_owner is null or jsonb_typeof(p_patch)<>'object' then raise exception 'Not allowed'; end if;
 -- Serialise updates to that owner's title log.
 perform pg_advisory_xact_lock(hashtextextended(v_owner||':'||p_title_id,0));
 select data into v_old from public.entries where owner=v_owner and title_id=p_title_id;
 insert into public.entries(owner,title_id,data) values(v_owner,p_title_id,'{"status":"planned"}'::jsonb||p_patch)
 on conflict(owner,title_id) do update set data=public.entries.data||p_patch,updated_at=now()
 returning data into v_new;
 if p_patch ? 'rating' and v_old->'rating' is distinct from v_new->'rating' then v_kind:='rating';
 elsif v_old->'status' is distinct from v_new->'status' then v_kind:=v_new->>'status';
 elsif p_patch ? 'rewatches' and v_old->'rewatches' is distinct from v_new->'rewatches' then v_kind:='rewatch';
 end if;
 if v_kind is not null then insert into public.activity(owner,title_id,kind,score) values(v_owner,p_title_id,v_kind,case when v_kind='rating' then (v_new->>'rating')::numeric end); end if;
 return v_new;
 end;
$$;
revoke all on function public.patch_entry(text,jsonb) from public;
grant execute on function public.patch_entry(text,jsonb) to authenticated;
commit;
