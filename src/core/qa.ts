// Bridge between the builder pipeline and the hidden test browser mounted in the root layout.
import type { RuntimeReport } from '../builder/files';

type Req = { id: number; html: string; resolve: (r: RuntimeReport | null) => void; done: () => boolean };
let host: ((req: Req) => void) | null = null;
let seq = 0;
let timedOut: (() => void) | null = null;
/** The host calls this so a request that timed out is dropped from its queue. */
export function onQaSettled(fn: (() => void) | null) { timedOut = fn; }
const waiting: Req[] = [];

export function registerQaHost(fn: ((req: Req) => void) | null) {
  host = fn;
  if (fn) while (waiting.length) fn(waiting.shift()!);
}

export function runtimeTest(html: string, timeoutMs = 15000): Promise<RuntimeReport | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (r: RuntimeReport | null) => { if (!settled) { settled = true; clearTimeout(t); resolve(r); timedOut?.(); } };
    const t = setTimeout(() => finish(null), timeoutMs);
    const req: Req = { id: ++seq, html, resolve: finish, done: () => settled };
    if (host) host(req); else waiting.push(req);
  });
}
export type { Req as QaRequest };
