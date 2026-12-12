-- SUPER AGENT cloud: private schema, accessed only through RPC functions.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists sa;
revoke all on schema sa from public, anon, authenticated;

create table sa.config (key text primary key, value text not null);
insert into sa.config values ('max_accounts', '3');

create table sa.accounts (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null unique,
  label text not null default '',
  night_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

-- Generic synced records (one row per local entity). Last write wins on updated_at.
create table sa.records (
  account_id uuid not null references sa.accounts(id) on delete cascade,
  kind text not null,
  local_id bigint not null,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null,
  server_at timestamptz not null default clock_timestamp(),
  primary key (account_id, kind, local_id)
);
create index records_pull on sa.records(account_id, server_at);

-- Cloud job queue for night mode.
create table sa.jobs (
  id bigint generated always as identity primary key,
  account_id uuid not null references sa.accounts(id) on delete cascade,
  type text not null,
  title text not null default '',
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued','running','done','failed','cancelled')),
  attempts int not null default 0,
  max_attempts int not null default 3,
  checkpoint jsonb not null default '{}'::jsonb,
  result jsonb,
  error text,
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index jobs_claim on sa.jobs(status, run_after);
create index jobs_account on sa.jobs(account_id, updated_at);

create table sa.job_logs (
  id bigint generated always as identity primary key,
  job_id bigint not null references sa.jobs(id) on delete cascade,
  line text not null,
  created_at timestamptz not null default now()
);
create index job_logs_job on sa.job_logs(job_id, id);

-- Anything the night worker wants to do outside the app waits here for her decision.
create table sa.approvals (
  id bigint generated always as identity primary key,
  account_id uuid not null references sa.accounts(id) on delete cascade,
  job_id bigint references sa.jobs(id) on delete set null,
  action text not null,
  detail text not null default '',
  risk text not null default 'medium',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table sa.morning_reports (
  account_id uuid not null references sa.accounts(id) on delete cascade,
  day date not null,
  content text not null,
  stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (account_id, day)
);

create table sa.worker_runs (
  id bigint generated always as identity primary key,
  kind text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  claimed int not null default 0,
  note text not null default ''
);

alter table sa.config enable row level security;
alter table sa.accounts enable row level security;
alter table sa.records enable row level security;
alter table sa.jobs enable row level security;
alter table sa.job_logs enable row level security;
alter table sa.approvals enable row level security;
alter table sa.morning_reports enable row level security;
alter table sa.worker_runs enable row level security;

-- ---------- helpers ----------
create or replace function sa.hash_key(p_key text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(convert_to(coalesce(p_key,''), 'UTF8'), 'sha256'), 'hex')
$$;

create or replace function sa.account_for(p_key text) returns uuid
language plpgsql set search_path = '' as $$
declare a uuid;
begin
  if p_key is null or length(p_key) < 32 then raise exception 'bad_key' using errcode = '28000'; end if;
  select id into a from sa.accounts where key_hash = sa.hash_key(p_key);
  if a is null then raise exception 'unknown_account' using errcode = '28000'; end if;
  update sa.accounts set last_seen = now() where id = a;
  return a;
end $$;

-- ---------- app RPCs (anon) ----------
create or replace function public.sa_register(p_key text, p_label text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid; n int; mx int;
begin
  if p_key is null or length(p_key) < 32 then raise exception 'bad_key' using errcode = '28000'; end if;
  select id into a from sa.accounts where key_hash = sa.hash_key(p_key);
  if a is not null then return jsonb_build_object('account', a, 'created', false); end if;
  select count(*) into n from sa.accounts;
  select value::int into mx from sa.config where key = 'max_accounts';
  if n >= coalesce(mx, 3) then raise exception 'accounts_full' using errcode = '28000'; end if;
  insert into sa.accounts(key_hash, label) values (sa.hash_key(p_key), left(coalesce(p_label,''), 60)) returning id into a;
  return jsonb_build_object('account', a, 'created', true);
end $$;

create or replace function public.sa_status(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key);
begin
  return jsonb_build_object(
    'server_time', now(),
    'records', (select count(*) from sa.records where account_id = a and not deleted),
    'jobs_queued', (select count(*) from sa.jobs where account_id = a and status in ('queued','running')),
    'jobs_done', (select count(*) from sa.jobs where account_id = a and status = 'done'),
    'approvals_pending', (select count(*) from sa.approvals where account_id = a and status = 'pending'),
    'ai_key_set', exists(select 1 from vault.secrets where name = 'gemini_' || a::text),
    'night_enabled', (select night_enabled from sa.accounts where id = a),
    'last_worker', (select max(finished_at) from sa.worker_runs)
  );
end $$;

-- rows: [{kind, local_id, data, deleted, updated_at}]
create or replace function public.sa_push(p_key text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key); applied int := 0; r jsonb; c int;
begin
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'rows must be an array'; end if;
  if jsonb_array_length(p_rows) > 500 then raise exception 'too many rows (max 500)'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into sa.records(account_id, kind, local_id, data, deleted, updated_at, server_at)
    values (a, left(r->>'kind', 40), (r->>'local_id')::bigint, coalesce(r->'data','{}'::jsonb),
            coalesce((r->>'deleted')::boolean, false), (r->>'updated_at')::timestamptz, clock_timestamp())
    on conflict (account_id, kind, local_id) do update
      set data = excluded.data, deleted = excluded.deleted, updated_at = excluded.updated_at, server_at = clock_timestamp()
      where sa.records.updated_at <= excluded.updated_at;
    get diagnostics c = row_count;
    applied := applied + c;
  end loop;
  return jsonb_build_object('applied', applied, 'received', jsonb_array_length(p_rows), 'server_time', clock_timestamp());
end $$;

create or replace function public.sa_pull(p_key text, p_since timestamptz default null, p_limit int default 500) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key); rows jsonb; last_at timestamptz;
begin
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'local_id', local_id, 'data', data, 'deleted', deleted,
           'updated_at', updated_at, 'server_at', server_at) order by server_at), '[]'::jsonb), max(server_at)
    into rows, last_at
    from (select * from sa.records where account_id = a and server_at > coalesce(p_since, '-infinity')
          order by server_at limit least(greatest(coalesce(p_limit,500),1),1000)) t;
  return jsonb_build_object('rows', rows, 'until', last_at);
end $$;

create or replace function public.sa_enqueue(p_key text, p_type text, p_title text, p_payload jsonb, p_run_after timestamptz default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key); jid bigint;
begin
  if p_type not in ('agent_goal','research','summary','selftest') then raise exception 'unknown job type'; end if;
  if (select count(*) from sa.jobs where account_id = a and status in ('queued','running')) >= 50 then raise exception 'queue_full'; end if;
  insert into sa.jobs(account_id, type, title, payload, run_after)
  values (a, p_type, left(coalesce(p_title,''), 200), coalesce(p_payload,'{}'::jsonb), coalesce(p_run_after, now()))
  returning id into jid;
  insert into sa.job_logs(job_id, line) values (jid, 'נכנס לתור הלילה');
  return jid;
end $$;

create or replace function public.sa_jobs(p_key text, p_limit int default 30) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key);
begin
  return coalesce((select jsonb_agg(j order by j.id desc) from (
    select id, type, title, status, attempts, max_attempts, result, error, run_after, created_at, updated_at,
      (select coalesce(jsonb_agg(l.line order by l.id), '[]'::jsonb) from (select line, id from sa.job_logs where job_id = jobs.id order by id desc limit 20) l) as log
    from sa.jobs where account_id = a order by id desc limit least(greatest(p_limit,1),100)) j), '[]'::jsonb);
end $$;

create or replace function public.sa_cancel_job(p_key text, p_job bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key); c int;
begin
  update sa.jobs set status = 'cancelled', updated_at = now(), locked_at = null
   where id = p_job and account_id = a and status in ('queued','running');
  get diagnostics c = row_count;
  if c > 0 then insert into sa.job_logs(job_id, line) values (p_job, 'בוטל על ידי המשתמשת'); end if;
  return c > 0;
end $$;

create or replace function public.sa_approvals(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key);
begin
  return coalesce((select jsonb_agg(x order by x.id desc) from (select id, job_id, action, detail, risk, status, created_at, decided_at
    from sa.approvals where account_id = a order by id desc limit 50) x), '[]'::jsonb);
end $$;

create or replace function public.sa_decide(p_key text, p_id bigint, p_approve boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key); c int;
begin
  update sa.approvals set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now()
   where id = p_id and account_id = a and status = 'pending';
  get diagnostics c = row_count; return c > 0;
end $$;

create or replace function public.sa_morning_report(p_key text, p_day date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key);
begin
  return (select to_jsonb(m) - 'account_id' from sa.morning_reports m where account_id = a
           and (p_day is null or day = p_day) order by day desc limit 1);
end $$;

-- Her Gemini key, only if she turns on night work in the app. Stored encrypted in Vault, never readable by the app.
create or replace function public.sa_set_ai_key(p_key text, p_ai_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key); sid uuid; nm text;
begin
  nm := 'gemini_' || a::text;
  select id into sid from vault.secrets where name = nm;
  if p_ai_key is null or length(trim(p_ai_key)) = 0 then
    if sid is not null then delete from vault.secrets where id = sid; end if;
    return false;
  end if;
  if sid is null then perform vault.create_secret(trim(p_ai_key), nm, 'SUPER AGENT night worker key');
  else perform vault.update_secret(sid, trim(p_ai_key)); end if;
  return true;
end $$;

create or replace function public.sa_set_night(p_key text, p_enabled boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a uuid := sa.account_for(p_key);
begin update sa.accounts set night_enabled = p_enabled where id = a; return p_enabled; end $$;

-- ---------- worker RPCs (service_role only) ----------
create or replace function public.sa_worker_claim(p_worker text, p_limit int default 3) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  -- jobs stuck in running for more than 10 minutes count as timed out and go back to the queue
  update sa.jobs set status = 'queued', locked_at = null, locked_by = null, updated_at = now(),
         error = case when error is null then 'timeout' else error || ' | timeout' end
   where status = 'running' and locked_at < now() - interval '10 minutes';
  with picked as (
    select q.id from sa.jobs q join sa.accounts ac on ac.id = q.account_id
     where q.status = 'queued' and q.run_after <= now() and ac.night_enabled
     order by q.run_after, q.id
     for update of q skip locked
     limit least(greatest(p_limit,1),10)),
  upd as (
    update sa.jobs j set status = 'running', locked_at = now(), locked_by = p_worker, attempts = j.attempts + 1, updated_at = now()
     from picked where j.id = picked.id
    returning j.id, j.account_id, j.type, j.title, j.payload, j.attempts, j.max_attempts, j.checkpoint)
  select coalesce(jsonb_agg(to_jsonb(upd)), '[]'::jsonb) into out from upd;
  return out;
end $$;

create or replace function public.sa_worker_ai_key(p_account uuid) returns text
language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'gemini_' || p_account::text limit 1
$$;

create or replace function public.sa_worker_log(p_job bigint, p_line text) returns void
language sql security definer set search_path = '' as $$
  insert into sa.job_logs(job_id, line) values (p_job, left(p_line, 2000));
$$;

create or replace function public.sa_worker_checkpoint(p_job bigint, p_worker text, p_checkpoint jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare c int;
begin
  update sa.jobs set checkpoint = p_checkpoint, locked_at = now(), updated_at = now()
   where id = p_job and status = 'running' and locked_by = p_worker;
  get diagnostics c = row_count; return c > 0;  -- false = cancelled or taken over
end $$;

-- outcome: 'done' | 'retry' | 'yield' (time slice over, continue next run) | 'failed'
create or replace function public.sa_worker_finish(p_job bigint, p_worker text, p_outcome text, p_result jsonb, p_error text) returns text
language plpgsql security definer set search_path = '' as $$
declare j sa.jobs; st text;
begin
  select * into j from sa.jobs where id = p_job for update;
  if j.id is null or j.status <> 'running' or j.locked_by <> p_worker then return 'ignored'; end if;
  if p_outcome = 'done' then st := 'done';
  elsif p_outcome = 'yield' then st := 'queued';
  elsif p_outcome = 'retry' and j.attempts < j.max_attempts then st := 'queued';
  else st := 'failed'; end if;
  update sa.jobs set status = st, result = coalesce(p_result, result), error = p_error, locked_at = null, locked_by = null,
     attempts = case when p_outcome = 'yield' then greatest(attempts - 1, 0) else attempts end,
     run_after = case when p_outcome = 'retry' and st = 'queued' then now() + make_interval(mins => power(2, j.attempts)::int) else now() end,
     updated_at = now()
   where id = p_job;
  return st;
end $$;

create or replace function public.sa_worker_approval(p_job bigint, p_action text, p_detail text, p_risk text) returns bigint
language sql security definer set search_path = '' as $$
  insert into sa.approvals(account_id, job_id, action, detail, risk)
  select account_id, id, left(p_action,300), left(coalesce(p_detail,''),2000), coalesce(p_risk,'medium') from sa.jobs where id = p_job
  returning id;
$$;

create or replace function public.sa_worker_report_inputs(p_since timestamptz) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select a.id as account,
      (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'status', status, 'type', type, 'result', result, 'error', error)), '[]'::jsonb)
         from sa.jobs j where j.account_id = a.id and j.updated_at >= p_since) as jobs,
      (select count(*) from sa.approvals p where p.account_id = a.id and p.status = 'pending') as approvals_pending,
      (select coalesce(jsonb_agg(jsonb_build_object('title', r.data->>'title', 'status', r.data->>'status', 'due', r.data->>'due')), '[]'::jsonb)
         from sa.records r where r.account_id = a.id and r.kind = 'tasks' and not r.deleted
          and coalesce(r.data->>'status','todo') not in ('done','cancelled')) as open_tasks,
      exists(select 1 from vault.secrets s where s.name = 'gemini_' || a.id::text) as has_ai
    from sa.accounts a) x;
$$;

create or replace function public.sa_worker_save_report(p_account uuid, p_day date, p_content text, p_stats jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into sa.morning_reports(account_id, day, content, stats) values (p_account, p_day, p_content, coalesce(p_stats,'{}'))
  on conflict (account_id, day) do update set content = excluded.content, stats = excluded.stats, created_at = now();
$$;

create or replace function public.sa_worker_run(p_kind text, p_claimed int, p_note text) returns void
language sql security definer set search_path = '' as $$
  insert into sa.worker_runs(kind, finished_at, claimed, note) values (p_kind, now(), p_claimed, left(p_note, 500));
  delete from sa.worker_runs where started_at < now() - interval '14 days';
$$;

create or replace function public.sa_worker_check_token(p_token text) returns boolean
language sql security definer set search_path = '' as $$
  select exists(select 1 from vault.decrypted_secrets where name = 'worker_token' and decrypted_secret = p_token)
$$;

-- permissions
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'sa\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f like 'sa_worker%' then
      execute format('grant execute on function %s to service_role', f);
    else
      execute format('grant execute on function %s to anon, authenticated, service_role', f);
    end if;
  end loop;
end $$;
