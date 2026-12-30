import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';

const root = path.resolve(__dirname, '..', 'proof', 'freeform-product');
const htmlSource = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const storageKey = 'baderech-shelanu:v1';

type StorageSnapshot = Record<string, string>;

function openProduct(snapshot?: StorageSnapshot): JSDOM {
  const html = htmlSource.replace('<script src="app.js" defer></script>', '');
  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    url: 'https://baderech-shelanu.test/',
    pretendToBeVisual: true,
  });
  if (snapshot) {
    for (const [key, value] of Object.entries(snapshot)) dom.window.localStorage.setItem(key, value);
  }
  dom.window.eval(appSource);
  return dom;
}

function click(dom: JSDOM, selector: string) {
  const target = dom.window.document.querySelector(selector);
  if (!target) throw new Error(`missing clickable element: ${selector}`);
  target.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
}

describe('free-form product: shared-car planner', () => {
  test('a collision answer, alternative, approval, new request and conversation survive a full page reload', () => {
    const first = openProduct();
    const { document, localStorage, Event } = first.window;

    expect(document.querySelector('[data-product-screen="השבוע"]')).not.toBeNull();
    expect(document.querySelectorAll('.ride-row').length).toBe(2); // Thursday opens on the real coordination conflict.
    expect(document.querySelector('#conflict-banner')?.hasAttribute('hidden')).toBe(false);
    expect(JSON.parse(localStorage.getItem(storageKey) || '{}').bookings).toHaveLength(6);

    // The product's in-app planning engine reasons over the actual overlap in the schedule.
    click(first, '[data-screen-target="assistant"]');
    const assistantInput = document.querySelector<HTMLInputElement>('#assistant-input')!;
    assistantInput.value = 'איך נפתור את ההתנגשות ביום חמישי?';
    document.querySelector('#assistant-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const answer = document.querySelectorAll('.message.assistant')[1]?.textContent || '';
    expect(answer).toContain('מצאתי חפיפה ביום חמישי');
    expect(answer).toContain('16:30–17:30');
    expect(answer).toContain('לא נשמר');

    // A generated recommendation is only applied after an explicit owner click.
    click(first, '[data-screen-target="requests"]');
    click(first, '[data-suggest="demo-5"]');
    let state = JSON.parse(localStorage.getItem(storageKey) || '{}');
    let dentist = state.bookings.find((b: any) => b.id === 'demo-5');
    expect(dentist.start).toBe('16:30');
    expect(dentist.status).toBe('pending');
    expect(document.querySelector('[data-approve="demo-5"]')).not.toBeNull();
    click(first, '[data-approve="demo-5"]');
    state = JSON.parse(localStorage.getItem(storageKey) || '{}');
    dentist = state.bookings.find((b: any) => b.id === 'demo-5');
    expect(dentist.status).toBe('approved');
    expect(document.querySelector('[data-request="demo-5"]')).toBeNull();

    // The create-request flow validates fields, saves, and opens the relevant screen.
    click(first, '[data-open-request]');
    const requestForm = document.querySelector<HTMLFormElement>('#request-form')!;
    (requestForm.elements.namedItem('person') as HTMLInputElement).value = 'מיכל';
    (requestForm.elements.namedItem('purpose') as HTMLInputElement).value = 'איסוף מהתחנה';
    (requestForm.elements.namedItem('day') as HTMLSelectElement).value = 'thu';
    (requestForm.elements.namedItem('start') as HTMLInputElement).value = '18:00';
    (requestForm.elements.namedItem('end') as HTMLInputElement).value = '19:00';
    requestForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    state = JSON.parse(localStorage.getItem(storageKey) || '{}');
    const added = state.bookings.find((b: any) => b.person === 'מיכל');
    expect(added).toBeDefined();
    expect(added.status).toBe('pending');

    // Reopen a new browsing context with only the browser's persisted origin storage.
    const persisted: StorageSnapshot = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      persisted[key] = localStorage.getItem(key)!;
    }
    first.window.close();
    const afterReload = openProduct(persisted);
    const reloadedState = JSON.parse(afterReload.window.localStorage.getItem(storageKey) || '{}');
    expect(reloadedState.bookings.find((b: any) => b.person === 'מיכל')).toBeDefined();
    expect(reloadedState.bookings.find((b: any) => b.id === 'demo-5')?.status).toBe('approved');
    expect(reloadedState.messages.some((m: any) => m.text === 'איך נפתור את ההתנגשות ביום חמישי?')).toBe(true);
    expect(afterReload.window.document.querySelector('#screen-week')).not.toBeNull();
    afterReload.window.close();
  });

  test('all primary navigation targets are present and weekday controls are generated from product data', () => {
    const dom = openProduct();
    const { document } = dom.window;
    expect(document.querySelectorAll('[data-screen-target]')).toHaveLength(4);
    expect(document.querySelectorAll('.day-choice')).toHaveLength(7);
    click(dom, '[data-day="thu"]');
    expect(document.querySelector('#schedule-heading')?.textContent).toBe('המסלול של חמישי');
    expect(document.querySelectorAll('.ride-row')).toHaveLength(2);
    expect(document.querySelector('#conflict-banner')?.hasAttribute('hidden')).toBe(false);
    dom.window.close();
  });
});
