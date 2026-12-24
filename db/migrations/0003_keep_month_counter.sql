create or replace function app.purge_expired() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare removed integer;
begin
  delete from workspace where is_demo and expires_at < now();
  get diagnostics removed = row_count;
  delete from "user" where is_anonymous and created_at < now() - interval '25 hours';
  delete from "session" where expires_at < now();
  delete from "verification" where expires_at < now() - interval '1 day';
  delete from rate_limit where window_start < now() - interval '1 day' and key <> 'liveMonth:all';
  delete from auth_rate_limit where last_request < extract(epoch from now() - interval '1 day') * 1000;
  delete from pairing_code where expires_at < now() - interval '1 day';
  delete from invite where expires_at < now() - interval '30 days';
  return removed;
end $$;
