begin;
-- Some Auth deployments may create users without executing application-side
-- insert triggers. Explicit, idempotent enrollment is the fallback.
create or replace function public.complete_antil_enrollment(p_user_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare h text; claimed public.club_invites%rowtype;
begin
 if exists(select 1 from public.members m where m.user_id=p_user_id) then return true; end if;
 select u.raw_app_meta_data->>'antil_invite_hash' into h from auth.users u where u.id=p_user_id;
 if h is null then return false; end if;
 update public.club_invites i set consumed_at=now()
 where i.token_hash=h and i.consumed_at is null and i.expires_at>now()
 and not exists(select 1 from public.members m where m.slot=i.slot)
 returning i.* into claimed;
 if not found then return exists(select 1 from public.members m where m.user_id=p_user_id); end if;
 insert into public.members(user_id,slot,display_name_ru,display_name_uk,display_name_en)
 values(p_user_id,claimed.slot,claimed.display_name_ru,claimed.display_name_uk,claimed.display_name_en);
 return true;
end;
$$;
revoke all on function public.complete_antil_enrollment(uuid) from public, anon, authenticated;
grant execute on function public.complete_antil_enrollment(uuid) to service_role;
commit;
