// Charts as SVG (section 31): bar, line and pie, Hebrew right-to-left, no external libraries.
export type ChartType = 'bar' | 'line' | 'pie';
export interface ChartSpec { type: ChartType; title: string; labels: string[]; values: number[]; unit?: string }

const COLORS = ['#39E6A0', '#4FA3F7', '#F5B841', '#E5534B', '#A78BFA', '#2B8C67', '#F472B6', '#9AA5A0'];
const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

/** Checks a chart before it is drawn; returns a Hebrew reason, or null when it is fine. */
export function chartProblem(c: ChartSpec): string | null {
  if (!['bar', 'line', 'pie'].includes(c.type)) return 'סוג תרשים לא מוכר (עמודות, קו או עוגה)';
  if (!c.labels.length || c.labels.length !== c.values.length) return 'צריך אותו מספר של תוויות וערכים';
  if (c.labels.length > 24) return 'עד 24 ערכים בתרשים';
  if (c.values.some((v) => typeof v !== 'number' || !isFinite(v))) return 'כל הערכים צריכים להיות מספרים';
  if (c.type === 'pie' && c.values.some((v) => v < 0)) return 'בתרשים עוגה אין ערכים שליליים';
  if (c.type === 'pie' && c.values.reduce((a, b) => a + b, 0) <= 0) return 'בתרשים עוגה הסכום צריך להיות גדול מאפס';
  return null;
}

export function chartSvg(c: ChartSpec, W = 800, H = 500): string {
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" direction="rtl" font-family="Arial, sans-serif"><rect width="${W}" height="${H}" fill="#06150F"/>`
    + `<text x="${W - 24}" y="40" text-anchor="start" fill="#39E6A0" font-size="26" font-weight="bold">${esc(c.title)}</text>`;
  const unit = c.unit ? ` ${esc(c.unit)}` : '';
  if (c.type === 'pie') {
    const total = c.values.reduce((a, b) => a + b, 0);
    const cx = 250, cy = 280, r = 170;
    let a0 = -Math.PI / 2; let slices = '';
    c.values.forEach((v, i) => {
      const a1 = a0 + (v / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a: number) => `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
      slices += v / total >= 0.9999 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${COLORS[i % COLORS.length]}"/>` : `<path d="M${cx},${cy} L${p(a0)} A${r},${r} 0 ${large} 1 ${p(a1)} Z" fill="${COLORS[i % COLORS.length]}" stroke="#06150F" stroke-width="2"/>`;
      a0 = a1;
    });
    const legend = c.labels.map((l, i) => `<rect x="${W - 44}" y="${90 + i * 30}" width="18" height="18" fill="${COLORS[i % COLORS.length]}"/><text x="${W - 54}" y="${104 + i * 30}" text-anchor="start" fill="#F2F7F4" font-size="17">${esc(l)}: ${fmt(c.values[i])}${unit} (${Math.round((c.values[i] / total) * 100)}%)</text>`).join('');
    return `${head}${slices}${legend}</svg>`;
  }
  const left = 70, right = W - 30, top = 80, bottom = H - 70;
  // Round axis steps (1, 2, 2.5 or 5 times a power of ten), so the scale reads 0, 500, 1,000…
  const rawMax = Math.max(0, ...c.values), rawMin = Math.min(0, ...c.values);
  const roughStep = (rawMax - rawMin || 1) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const tick = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((t) => t >= roughStep) ?? 10 * mag;
  const min = Math.floor(rawMin / tick) * tick, max = Math.ceil(rawMax / tick) * tick;
  const span = max - min || 1;
  const y = (v: number) => bottom - ((v - min) / span) * (bottom - top);
  const n = c.values.length, step = (right - left) / n;
  // Right-to-left: the first label is on the right.
  const x = (i: number) => right - step * (i + 0.5);
  let grid = '';
  for (let v = min; v <= max + tick / 2; v += tick) { grid += `<line x1="${left}" x2="${right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#1E3A2E"/><text x="${left - 8}" y="${(y(v) + 5).toFixed(1)}" text-anchor="end" direction="ltr" fill="#9AA5A0" font-size="13">${fmt(v)}</text>`; }
  const labels = c.labels.map((l, i) => `<text x="${x(i).toFixed(1)}" y="${bottom + 26}" text-anchor="middle" fill="#F2F7F4" font-size="${n > 12 ? 11 : 15}">${esc(l.slice(0, 14))}</text>`).join('');
  let marks = '';
  if (c.type === 'bar') {
    const bw = Math.min(70, step * 0.6);
    marks = c.values.map((v, i) => `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${Math.min(y(v), y(0)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.abs(y(v) - y(0)).toFixed(1)}" fill="${v < 0 ? '#E5534B' : '#39E6A0'}" rx="4"/><text x="${x(i).toFixed(1)}" y="${(v < 0 ? y(v) + 18 : y(v) - 8).toFixed(1)}" text-anchor="middle" direction="ltr" fill="#F2F7F4" font-size="13">${fmt(v)}</text>`).join('');
  } else {
    const pts = c.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    marks = `<polyline points="${pts}" fill="none" stroke="#39E6A0" stroke-width="4" stroke-linejoin="round"/>` + c.values.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="6" fill="#4FA3F7"/><text x="${x(i).toFixed(1)}" y="${(y(v) - 12).toFixed(1)}" text-anchor="middle" direction="ltr" fill="#F2F7F4" font-size="13">${fmt(v)}</text>`).join('');
  }
  const unitLabel = c.unit ? `<text x="${left - 8}" y="${top - 14}" text-anchor="end" fill="#9AA5A0" font-size="13">${esc(c.unit)}</text>` : '';
  return `${head}${grid}<line x1="${left}" x2="${right}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="#9AA5A0"/>${marks}${labels}${unitLabel}</svg>`;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function utf8b64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}
export const chartDataUrl = (c: ChartSpec) => `data:image/svg+xml;base64,${utf8b64(chartSvg(c))}`;

/** A chart as plain lines, for Word, Excel and slides. */
export const chartLines = (c: ChartSpec) => c.labels.map((l, i) => `${l}: ${fmt(c.values[i])}${c.unit ? ` ${c.unit}` : ''}`);

export function parseChart(content: string): ChartSpec | null {
  try { const c = JSON.parse(content); return c && Array.isArray(c.labels) && Array.isArray(c.values) ? c : null; } catch { return null; }
}
