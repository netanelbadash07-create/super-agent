// Accessibility check on every screen of the web export: each button and field has a name and is at least 44 points. Run tools-scripts/serve-dist.js first.
const puppeteer = require('/home/user/browser/node_modules/puppeteer-core');
(async () => {
  const b = await puppeteer.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--disable-gpu', '--single-process', '--no-zygote', '--disable-dev-shm-usage'], defaultViewport: { width: 412, height: 860 } });
  const p = await b.newPage();
  await p.goto('http://localhost:8765/super-agent/', { waitUntil: 'networkidle0' }); await new Promise((r) => setTimeout(r, 3000));
  const tabs = ['/', '/chat', '/studio', '/control', '/settings'];
  for (const t of tabs) {
    await p.goto('http://localhost:8765/super-agent' + t, { waitUntil: 'networkidle0' }); await new Promise((r) => setTimeout(r, 2500));
    const title = await p.evaluate(() => document.body.innerText.slice(0, 60).replace(/\s+/g, ' '));
    console.log('PAGE', t, title);
    await p.evaluate(async () => { for (let y = 0; y < 20000; y += 800) { window.scrollTo(0, y); document.querySelectorAll('*').forEach((e) => { if (e.scrollHeight > e.clientHeight + 50) e.scrollTop = y; }); await new Promise((r) => setTimeout(r, 50)); } });
    const res = await p.evaluate(() => {
      const els = [...document.querySelectorAll('[role="button"],button,a,input,textarea,[tabindex="0"]')];
      const bad = [];
      for (const e of els) {
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height || e.getAttribute('role') === 'tab') continue;
        const name = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || '').trim();
        const small = r.height < 44 || r.width < 44;
        if (!name || small) bad.push({ name: name.slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), tag: e.tagName });
      }
      return { total: els.length, bad };
    });
    console.log(t, res.total, JSON.stringify(res.bad.slice(0, 40)));
  }
  await b.close();
})();
