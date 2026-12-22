import * as fs from 'fs';
import path from 'path';

describe('cloud RPC input validation migration', () => {
  const migration = fs.readFileSync(
    path.join(__dirname, '../supabase/migrations/0004_cloud_rpc_input_validation.sql'),
    'utf8',
  );

  test('requires the exact device key format at registration and lookup', () => {
    expect(migration.split("p_key !~ '^[0-9a-f]{64}$'").length - 1).toBe(2);
    expect(migration).toContain("raise exception 'bad_key'");
  });

  test('limits sync to app-owned tables and validates every row before writing', () => {
    expect(migration).toContain("'builder_projects')");
    expect(migration).toContain("jsonb_typeof(r) is distinct from 'object'");
    expect(migration).toContain("row data must be an object");
    expect(migration).toContain("invalid local_id");
    expect(migration).toContain("jsonb_array_length(p_rows) > 500");
  });
});
