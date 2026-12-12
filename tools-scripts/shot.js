// usage: node shot.js url out.png [actions.json]

const puppeteer = require('/home/user/browser/node_modules/puppeteer-core');
(async () => {
  const [url, out] = process.argv.slice(2);
  const browser = await puppeteer.launch({ args: ['--no-sandbox','--disable-gpu','--single-process','--no-zygote','--disable-dev-shm-usage','--lang=he'], executablePath: '/tmp/chromium', headless: true, defaultViewport: { width: 412, height: 860, deviceScaleFactor: 1 } });
  const page = await browser.newPage();
  const logs = [];
  page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`PAGEERROR: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2500));
  await page.screenshot({ path: out });
  console.log(logs.filter((l) => !/Download the React DevTools/.test(l)).slice(0, 30).join('\n'));
  await browser.close();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
