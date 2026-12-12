// Test-only runtime runner: executes the bundled app with the QA harness in jsdom.
import type { RuntimeReport } from '../src/builder/files';

export function jsdomRuntimeTest(html: string): Promise<RuntimeReport | null> {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { JSDOM, VirtualConsole } = require('jsdom');
  return new Promise((resolve) => {
    const vc = new VirtualConsole();
    const timer = setTimeout(() => { resolve(null); try { dom.window.close(); } catch {} }, 8000);
    const dom = new JSDOM(html, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://p1.superagent.invalid/', virtualConsole: vc,
      beforeParse(win: any) {
        win.__qaDone = (r: RuntimeReport) => { clearTimeout(timer); resolve(JSON.parse(JSON.stringify(r))); setTimeout(() => win.close(), 0); };
        // jsdom has no layout: innerText is missing, so map it to textContent
        Object.defineProperty(win.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
      },
    });
  });
}
