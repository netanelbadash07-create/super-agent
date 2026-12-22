import * as fs from 'fs';
import * as path from 'path';

const root = path.join(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('infra hardening', () => {
  it('CI runs typecheck and tests on pull requests', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toContain('pull_request:');
    expect(ci).toContain('npm run typecheck');
    expect(ci).toContain('npx jest --ci');
  });

  it('APK workflow does not hardcode a stale default version', () => {
    const apk = read('.github/workflows/android-apk.yml');
    expect(apk).not.toContain('default: "1.7.9"');
    expect(apk).toContain("require('./app.json').expo.version");
  });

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
