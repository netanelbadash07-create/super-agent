import * as fs from 'fs';
import * as path from 'path';

const root = path.join(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('infra hardening', () => {
  it('gitignore covers env files, pem keys and CI key files', () => {
    const gi = read('.gitignore');
    expect(gi).toContain('.env');
    expect(gi).toContain('*.pem');
    expect(gi).toContain('key.json');
  });

  it('scheduleNotification fails clearly without notification permission', () => {
    const impl = read('src/agent/deviceImpl.ts');
    expect(impl).toContain('אין הרשאת התראות');
  });
});
