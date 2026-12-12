import { openNodeDb } from '../src/db/nodeDb';
import { migrate } from '../src/db/schema';
import type { Device } from '../src/agent/device';

export async function testDb() { const db = openNodeDb(); await migrate(db); return db; }

/** Fake fetch that answers Gemini calls from a queue of responses. */
export function fakeGemini(responses: Array<{ status?: number; body: any } | Error>) {
  const calls: any[] = [];
  const impl = async (url: string, init: any) => {
    calls.push({ url, body: init?.body ? JSON.parse(init.body) : null, headers: init?.headers });
    const r = responses.shift();
    if (!r) throw new Error('no more fake responses');
    if (r instanceof Error) throw r;
    return { ok: (r.status ?? 200) < 400, status: r.status ?? 200, json: async () => r.body, text: async () => JSON.stringify(r.body) } as any;
  };
  return { impl: impl as unknown as typeof fetch, calls };
}
export const textReply = (text: string) => ({ body: { candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] } });
export const callReply = (name: string, args: any) => ({ body: { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name, args } }] }, finishReason: 'STOP' }] } });

export function fakeDevice(): Device & { log: string[] } {
  const scheduled: string[] = [];
  const files = new Set<string>();
  const log: string[] = [];
  return {
    log,
    async share(t) { log.push(`share:${t}`); return 'shared'; },
    async shareFile(u) { log.push(`shareFile:${u}`); return 'shared'; },
    async openUrl(u) { log.push(`open:${u}`); return true; },
    async openTarget(t, v) { log.push(`target:${t}:${v ?? ''}`); return true; },
    async composeEmail(m) { log.push(`mail:${m.to.join(',')}`); return 'sent'; },
    async scheduleNotification(t) { const id = `n${scheduled.length + 1}`; scheduled.push(id); log.push(`notify:${t}`); return id; },
    async listScheduledNotifications() { return [...scheduled]; },
    async cancelNotification(id) { scheduled.splice(scheduled.indexOf(id), 1); },
    async notifyNow(t) { log.push(`now:${t}`); },
    async speak(t) { log.push(`speak:${t}`); },
    async writeFile(name) { const u = `file:///docs/${name}`; files.add(u); return u; },
    async fileExists(u) { return files.has(u); },
    async htmlToPdf(_h, name) { const u = `file:///docs/${name}.pdf`; files.add(u); return u; },
    async copyToClipboard() { return true; },
    async addCalendarEvent(e) { log.push(`cal:${e.title}`); return true; },
  };
}
