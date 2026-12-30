-- Delete this device account and everything it owns in the cloud.
-- Additive migration; apply manually in the Supabase SQL editor like 0004.
-- records, jobs, job_logs, approvals and morning_reports cascade from sa.accounts.
-- The night-work Gemini key lives in Vault under gemini_<account_id> and is removed first.

create or replace function public.sa_delete_account_data(p_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  a uuid := sa.account_for(p_key);
  removed int;
begin
  if to_regclass('vault.secrets') is not null then
    execute 'delete from vault.secrets where name = $1' using 'gemini_' || a::text;
  end if;
  delete from sa.accounts where id = a;
  get diagnostics removed = row_count;
  return removed = 1;
end $$;

revoke all on function public.sa_delete_account_data(text) from public, anon, authenticated;
grant execute on function public.sa_delete_account_data(text) to anon, authenticated, service_role;
