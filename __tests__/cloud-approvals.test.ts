import { decideCloudApprovalAs } from '../src/cloud/night';

function fakeCloud(result = true) {
  const calls: any[] = [];
  return { calls, rpc: async (fn: string, args: any) => { calls.push({ fn, args }); return result; } } as any;
}

describe('cloud approvals identity gate', () => {
  test('a named person can approve and the decision is logged with identity', async () => {
    const cloud = fakeCloud(true); const logs: string[] = [];
    expect(await decideCloudApprovalAs(cloud, 7, true, 'נתנאל', async (t) => { logs.push(t); })).toBe(true);
    expect(cloud.calls).toEqual([{ fn: 'sa_decide', args: { p_id: 7, p_approve: true } }]);
    expect(logs[0]).toContain('נתנאל');
  });

  test('empty identity and the agent itself are refused before any RPC', async () => {
    const cloud = fakeCloud(true);
    await expect(decideCloudApprovalAs(cloud, 7, true, '  ')).rejects.toThrow();
    await expect(decideCloudApprovalAs(cloud, 7, true, 'הסוכן')).rejects.toThrow();
    expect(cloud.calls).toHaveLength(0);
  });

  test('already-decided approval returns false and is not logged as decided', async () => {
    const cloud = fakeCloud(false); const logs: string[] = [];
    expect(await decideCloudApprovalAs(cloud, 7, false, 'נתנאל', async (t) => { logs.push(t); })).toBe(false);
    expect(logs).toHaveLength(0);
  });
});
