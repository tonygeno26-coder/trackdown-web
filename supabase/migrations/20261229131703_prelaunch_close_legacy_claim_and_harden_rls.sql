-- Preserve the legacy records, but retire the unverified self-service claim flow.
-- Keep the RPC signature for existing iOS/web builds; an empty result advances onboarding.
create or replace function public.get_unclaimed_shifts()
returns setof public.shifts
language sql
stable
security invoker
set search_path = ''
as $$
  select s.* from public.shifts as s where false;
$$;

revoke execute on function public.get_unclaimed_shifts() from public, anon, authenticated;
grant execute on function public.get_unclaimed_shifts() to authenticated;

drop policy if exists "Authenticated users can claim unclaimed shifts" on public.shifts;

-- These are internal trigger functions, not public RPCs.
revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
revoke execute on function public.set_user_id_from_auth() from public, anon, authenticated;
revoke execute on function public.set_weekly_rates_user_id() from public, anon, authenticated;
alter function public.handle_new_auth_user() set search_path = '';
alter function public.set_user_id_from_auth() set search_path = '';
alter function public.set_weekly_rates_user_id() set search_path = '';

-- Supabase anonymous-auth users have the authenticated database role and retain
-- the same uid-based access; unauthenticated requests do not need these policies.
alter policy "Users manage own app settings" on public.app_settings
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Users can view own entitlements" on public.entitlements
  to authenticated using ((select auth.uid()) = user_id);
alter policy "Users manage own playing sessions" on public.playing_sessions
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Users manage own profile" on public.profiles
  to authenticated using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
alter policy "Users manage own saved hands" on public.saved_hands
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Users manage own shifts" on public.shifts
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Users manage own weekly rates" on public.weekly_rates
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Fail migration if access is not actually closed.
do $check$
begin
  if has_function_privilege('anon','public.get_unclaimed_shifts()','execute')
     or has_function_privilege('anon','public.handle_new_auth_user()','execute')
     or has_function_privilege('authenticated','public.handle_new_auth_user()','execute') then
    raise exception 'Unsafe client privileged-function grants remain';
  end if;
  if not has_function_privilege('authenticated','public.get_unclaimed_shifts()','execute') then
    raise exception 'Legacy onboarding compatibility RPC is unavailable';
  end if;
  if exists (select 1 from public.get_unclaimed_shifts()) then
    raise exception 'Legacy records remain exposed through compatibility RPC';
  end if;
end
$check$;
