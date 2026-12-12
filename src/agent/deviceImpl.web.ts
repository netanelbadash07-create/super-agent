// Web preview: the browser can't control the phone, so phone actions report honestly that they are not available here.
import type { Device } from './device';

const files = new Map<string, string>();
function download(name: string, content: string, mime: string) {
  try {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
  } catch { /* ignore */ }
}

export async function ensureNotificationPermission() { return false; }

export const device: Device = {
  async share(text, title) {
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (nav?.share) { try { await nav.share({ text, title }); return 'shared'; } catch { return 'dismissed'; } }
    return 'unavailable';
  },
  async shareFile() { return 'unavailable'; },
  async openUrl(url) { window.open(url, '_blank', 'noopener'); return true; },
  async openTarget() { return false; },
  async composeEmail(m) { window.location.href = `mailto:${m.to.join(',')}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`; return 'unknown'; },
  async scheduleNotification() { throw new Error('תזכורות זמינות רק באפליקציה בטלפון'); },
  async listScheduledNotifications() { return []; },
  async cancelNotification() {},
  async notifyNow() {},
  async speak(text) {
    try { const u = new SpeechSynthesisUtterance(text); u.lang = 'he-IL'; speechSynthesis.speak(u); } catch { /* ignore */ }
  },
  async writeFile(name, content, encoding = 'utf8') {
    const uri = `web://exports/${name}`;
    files.set(uri, content);
    if (encoding === 'base64') {
      const bin = atob(content); const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes])); a.download = name; a.click();
    } else download(name, content, name.endsWith('.csv') ? 'text/csv' : 'text/html');
    return uri;
  },
  async fileExists(uri) { return files.has(uri); },
  async htmlToPdf(html, name) {
    const w = window.open('', '_blank');
    if (w) { w.document.write(html); w.document.close(); w.print(); }
    const uri = `web://exports/${name}.pdf`; files.set(uri, html); return uri;
  },
  async addCalendarEvent(e) {
    const f = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    window.open(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${f(e.start)}/${f(e.end)}&details=${encodeURIComponent(e.notes ?? '')}&location=${encodeURIComponent(e.location ?? '')}`, '_blank');
    return true;
  },
  async copyToClipboard(text) { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } },
};
