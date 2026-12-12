create extension if not exists pg_cron;
create extension if not exists pg_net;

-- shared secret between the scheduler and the night-worker function (random, never shown)
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'worker_token', 'SUPER AGENT scheduler -> night-worker')
where not exists (select 1 from vault.secrets where name = 'worker_token');

create or replace function sa.call_worker(p_task text) returns bigint
language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://buvsncngflediiunrkoa.supabase.co/functions/v1/night-worker?task=' || p_task,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-worker-token', (select decrypted_secret from vault.decrypted_secrets where name = 'worker_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000);
$$;
revoke all on function sa.call_worker(text) from public, anon, authenticated;

-- every 15 minutes: process due jobs (night jobs are queued for 22:00 Israel time)
select cron.schedule('sa-night-worker', '*/15 * * * *', $$select sa.call_worker('work')$$);
-- 05:00 UTC = 07:00 Israel (winter time): morning report
select cron.schedule('sa-morning-report', '0 5 * * *', $$select sa.call_worker('morning')$$);
