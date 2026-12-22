-- Tighten the public app RPC boundary without changing the per-device-key model.
-- Device keys are 32 random bytes encoded as 64 lowercase hex characters.
-- This migration is additive and is not applied automatically to production.

create or replace function sa.account_for(p_key text) returns uuid
language plpgsql set search_path = '' as $$
declare a uuid;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then
    raise exception 'bad_key' using errcode = '28000';
  end if;
  select id into a from sa.accounts where key_hash = sa.hash_key(p_key);
  if a is null then raise exception 'unknown_account' using errcode = '28000'; end if;
  update sa.accounts set last_seen = now() where id = a;
  return a;
end $$;

create or replace function public.sa_register(p_key text, p_label text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid; n int; mx int;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then
    raise exception 'bad_key' using errcode = '28000';
  end if;
  select id into a from sa.accounts where key_hash = sa.hash_key(p_key);
  if a is not null then return jsonb_build_object('account', a, 'created', false); end if;
  select count(*) into n from sa.accounts;
  select value::int into mx from sa.config where key = 'max_accounts';
  if n >= coalesce(mx, 3) then raise exception 'accounts_full' using errcode = '28000'; end if;
  insert into sa.accounts(key_hash, label) values (sa.hash_key(p_key), left(coalesce(p_label,''), 60)) returning id into a;
  return jsonb_build_object('account', a, 'created', true);
end $$;

-- A device may sync only the tables the app actually owns. Reject malformed rows
-- before any cast or write so arbitrary JSON cannot create unbounded record kinds.
create or replace function public.sa_push(p_key text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a uuid := sa.account_for(p_key);
  applied int := 0;
  r jsonb;
  c int;
  row_kind text;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'rows must be an array';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'too many rows (max 500)';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(r) is distinct from 'object' then
      raise exception 'each row must be an object';
    end if;

    row_kind := coalesce(r->>'kind', '');
    if row_kind not in ('projects','tasks','conversations','messages','memories','documents','clients','transactions','automations','builder_projects') then
      raise exception 'unsupported record kind';
    end if;
    if coalesce(r->>'local_id', '') !~ '^[1-9][0-9]{0,18}$' then
      raise exception 'invalid local_id';
    end if;
    if (r->>'local_id')::numeric > 9223372036854775807 then
      raise exception 'invalid local_id';
    end if;
    if jsonb_typeof(r->'data') is distinct from 'object' then
      raise exception 'row data must be an object';
    end if;
    if r->>'updated_at' is null or length(r->>'updated_at') > 64 then
      raise exception 'invalid updated_at';
    end if;
    if r ? 'deleted' and jsonb_typeof(r->'deleted') not in ('boolean','null') then
      raise exception 'deleted must be boolean';
    end if;

    insert into sa.records(account_id, kind, local_id, data, deleted, updated_at, server_at)
    values (
      a,
      row_kind,
      (r->>'local_id')::bigint,
      r->'data',
      coalesce((r->>'deleted')::boolean, false),
      (r->>'updated_at')::timestamptz,
      clock_timestamp()
    )
    on conflict (account_id, kind, local_id) do update
      set data = excluded.data,
          deleted = excluded.deleted,
          updated_at = excluded.updated_at,
          server_at = clock_timestamp()
      where sa.records.updated_at <= excluded.updated_at;
    get diagnostics c = row_count;
    applied := applied + c;
  end loop;

  return jsonb_build_object('applied', applied, 'received', jsonb_array_length(p_rows), 'server_time', clock_timestamp());
end $$;
