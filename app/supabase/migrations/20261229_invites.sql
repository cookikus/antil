begin;
create table public.club_invites (
 slot text primary key check (slot in ('a','b')),
 token_hash text unique not null check (token_hash ~ '^[0-9a-f]{64}$'),
 display_name_ru text not null,
 display_name_uk text not null,
 display_name_en text not null,
 expires_at timestamptz not null,
 consumed_at timestamptz
);
alter table public.club_invites enable row level security;
revoke all on public.club_invites from public, anon, authenticated;
grant select on public.club_invites to service_role;
-- Only admin-created Auth users with server-only app metadata can claim an invitation.
-- Auth account creation, invitation consumption, and member insertion happen in one transaction.
create function public.enroll_antil_member() returns trigger language plpgsql security definer set search_path='' as $$
 declare h text := new.raw_app_meta_data->>'antil_invite_hash'; claimed public.club_invites%rowtype;
 begin
 if h is null then return new; end if;
 update public.club_invites i set consumed_at=now()
 where i.token_hash=h and i.consumed_at is null and i.expires_at>now()
 and not exists(select 1 from public.members m where m.slot=i.slot)
 returning i.* into claimed;
 if not found then raise exception 'Invite invalid or already used'; end if;
 insert into public.members(user_id,slot,display_name_ru,display_name_uk,display_name_en)
 values(new.id,claimed.slot,claimed.display_name_ru,claimed.display_name_uk,claimed.display_name_en);
 return new;
 end;
$$;
revoke all on function public.enroll_antil_member() from public, anon, authenticated;
create trigger antil_enroll_on_auth_user_created after insert on auth.users for each row execute function public.enroll_antil_member();
commit;
