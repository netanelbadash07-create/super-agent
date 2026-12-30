import * as fs from 'fs';
import * as path from 'path';

describe('cloud delete migration', () => {
  const migration = fs.readFileSync(
    path.join(__dirname, '../supabase/migrations/0005_delete_account_data.sql'),
    'utf8',
  );

  test('only the account owner key can delete, via sa.account_for', () => {
    expect(migration).toContain('sa.account_for(p_key)');
    expect(migration).toContain('security definer');
  });

  test('deletes the account row so owned data cascades, and removes the Vault key', () => {
    expect(migration).toContain('delete from sa.accounts where id = a');
    expect(migration).toContain("'gemini_' || a::text");
    expect(migration).toContain('return removed = 1');
  });

  test('grants match the other app RPCs, never public', () => {
    expect(migration).toContain('revoke all on function public.sa_delete_account_data(text) from public, anon, authenticated');
    expect(migration).toContain('grant execute on function public.sa_delete_account_data(text) to anon, authenticated, service_role');
  });
});
