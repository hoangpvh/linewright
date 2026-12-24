-- Tenancy, immutability and change notification. These are guarantees of the database, so they are written
-- as SQL and not generated from the TypeScript schema.

create schema if not exists app;
--> statement-breakpoint
create function app.workspace_id() returns uuid
language sql stable parallel safe
return nullif(current_setting('app.workspace_id', true), '')::uuid;
--> statement-breakpoint
create function app.user_id() returns text
language sql stable parallel safe
return nullif(current_setting('app.user_id', true), '');
--> statement-breakpoint

-- Every table that has a workspace_id is visible only inside that workspace.
do $$
declare t text;
begin
  for t in
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'workspace_id'
  loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy tenant on %I using (workspace_id = app.workspace_id()) with check (workspace_id = app.workspace_id())', t);
  end loop;
end $$;
--> statement-breakpoint
alter table workspace enable row level security;
--> statement-breakpoint
create policy tenant on workspace using (id = app.workspace_id()) with check (id = app.workspace_id());
--> statement-breakpoint
-- A signed-in person can list the workshops they belong to before entering one.
create policy own_membership on member for select using (user_id = app.user_id());
--> statement-breakpoint
create policy own_workspaces on workspace for select using (
  exists (select 1 from member m where m.workspace_id = workspace.id and m.user_id = app.user_id() and m.active)
);
--> statement-breakpoint

grant usage on schema public, app to linewright_app;
--> statement-breakpoint
grant select, insert, update, delete on all tables in schema public to linewright_app;
--> statement-breakpoint
-- History is append-only for the application.
revoke update, delete on audit_log, unit_event, unit_material from linewright_app;
--> statement-breakpoint
revoke delete on scan_event, unit, defect from linewright_app;
--> statement-breakpoint
alter default privileges in schema public grant select, insert, update, delete on tables to linewright_app;
--> statement-breakpoint

-- A released order is frozen: its number of units, materials and route cannot change afterwards.
create function app.guard_order() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' and exists (select 1 from workspace w where w.id = old.workspace_id) then
      raise exception 'order % is released and cannot be deleted', old.code using errcode = 'LW001';
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (new.code, new.item_id, new.line_id, new.qty, new.bom_version, new.routing_version, new.rework_limit)
      is distinct from (old.code, old.item_id, old.line_id, old.qty, old.bom_version, old.routing_version, old.rework_limit) then
    raise exception 'order % is released and cannot be edited', old.code using errcode = 'LW001';
  end if;
  if new.status <> old.status and (old.status, new.status) not in (
      ('draft', 'released'), ('released', 'completed'), ('released', 'closed'), ('completed', 'released')) then
    raise exception 'order % cannot go from % to %', old.code, old.status, new.status using errcode = 'LW001';
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger guard_order before update or delete on work_order for each row execute function app.guard_order();
--> statement-breakpoint
create function app.guard_order_copy() returns trigger
language plpgsql as $$
declare
  o_id uuid := case when tg_op = 'DELETE' then old.work_order_id else new.work_order_id end;
  o_status text;
begin
  select status into o_status from work_order where id = o_id;
  if o_status is not null and o_status <> 'draft'
      and exists (select 1 from workspace w where w.id = (case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end)) then
    raise exception 'the materials and route of a released order are frozen' using errcode = 'LW001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
--> statement-breakpoint
create trigger guard_copy before insert or update or delete on work_order_material for each row execute function app.guard_order_copy();
--> statement-breakpoint
create trigger guard_copy before insert or update or delete on work_order_step for each row execute function app.guard_order_copy();
--> statement-breakpoint
create trigger guard_copy before insert or update or delete on work_order_step_station for each row execute function app.guard_order_copy();
--> statement-breakpoint

-- Delivered only when the transaction commits, and once per line and transaction.
create function app.notify_line() returns trigger
language plpgsql as $$
begin
  perform pg_notify('line_changed', new.workspace_id || '/' || new.line_id);
  return null;
end $$;
--> statement-breakpoint
create trigger notify_line after insert on unit_event for each row execute function app.notify_line();
--> statement-breakpoint
create trigger notify_line after insert or update of outcome, handled_at on scan_event for each row execute function app.notify_line();
--> statement-breakpoint
create trigger notify_line after insert or update of status on work_order for each row execute function app.notify_line();
--> statement-breakpoint
create trigger notify_line after insert or update of current_order_id, name, code, archived_at on station for each row execute function app.notify_line();
--> statement-breakpoint
create trigger notify_line after insert or update of revoked_at on terminal for each row execute function app.notify_line();
--> statement-breakpoint
create function app.notify_own_line() returns trigger
language plpgsql as $$
begin
  perform pg_notify('line_changed', new.workspace_id || '/' || new.id);
  return null;
end $$;
--> statement-breakpoint
create trigger notify_line after update on line for each row execute function app.notify_own_line();
--> statement-breakpoint

-- A pairing code is typed on a tablet that does not know its workshop yet.
create function app.claim_pairing_code(p_hash text)
returns table (workspace_id uuid, kind text, line_id uuid, station_id uuid, created_by uuid)
language sql security definer set search_path = public, pg_temp as $$
  update pairing_code p set used_at = now()
  where p.code_hash = p_hash and p.used_at is null and p.expires_at > now()
  returning p.workspace_id, p.kind, p.line_id, p.station_id, p.created_by;
$$;
--> statement-breakpoint
create function app.purge_expired() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare removed integer;
begin
  delete from workspace where is_demo and expires_at < now();
  get diagnostics removed = row_count;
  delete from "user" where is_anonymous and created_at < now() - interval '25 hours';
  delete from "session" where expires_at < now();
  delete from "verification" where expires_at < now() - interval '1 day';
  delete from rate_limit where window_start < now() - interval '1 day';
  delete from auth_rate_limit where last_request < extract(epoch from now() - interval '1 day') * 1000;
  delete from pairing_code where expires_at < now() - interval '1 day';
  delete from invite where expires_at < now() - interval '30 days';
  return removed;
end $$;
--> statement-breakpoint
revoke all on function app.claim_pairing_code(text), app.purge_expired() from public;
--> statement-breakpoint
grant execute on all functions in schema app to linewright_app;
