-- Morning report inputs: adds projects, task update times, tasks finished and worker runs.
create or replace function public.sa_worker_report_inputs(p_since timestamptz) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select a.id as account,
      (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'status', status, 'type', type, 'result', result, 'error', error, 'attempts', attempts)), '[]'::jsonb)
         from sa.jobs j where j.account_id = a.id and j.updated_at >= p_since) as jobs,
      (select count(*) from sa.approvals p where p.account_id = a.id and p.status = 'pending') as approvals_pending,
      (select coalesce(jsonb_agg(jsonb_build_object('title', r.data->>'title', 'status', r.data->>'status', 'due', r.data->>'due',
              'updated_at', r.data->>'updated_at', 'project_id', r.data->>'project_id', 'priority', r.data->>'priority')), '[]'::jsonb)
         from sa.records r where r.account_id = a.id and r.kind = 'tasks' and not r.deleted
          and coalesce(r.data->>'status','todo') not in ('done','cancelled')) as open_tasks,
      (select coalesce(jsonb_agg(jsonb_build_object('id', r.local_id, 'name', r.data->>'name', 'status', r.data->>'status')), '[]'::jsonb)
         from sa.records r where r.account_id = a.id and r.kind = 'projects' and not r.deleted) as projects,
      (select count(*) from sa.records r where r.account_id = a.id and r.kind = 'tasks' and not r.deleted
          and r.data->>'status' = 'done' and r.updated_at >= p_since) as tasks_done_since,
      (select count(*) from sa.worker_runs w where w.started_at >= p_since and w.kind = 'work') as worker_runs,
      exists(select 1 from vault.secrets s where s.name = 'gemini_' || a.id::text) as has_ai
    from sa.accounts a) x;
$$;
revoke all on function public.sa_worker_report_inputs(timestamptz) from public, anon, authenticated;
grant execute on function public.sa_worker_report_inputs(timestamptz) to service_role;
