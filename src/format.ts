// Formatting helpers.

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Copper to "12g 34s 56c" (HTML with coin colours). Negative values get a minus sign. */
export function money(copper: number | null | undefined): string {
  if (copper == null || !Number.isFinite(copper)) return '<span class="muted">–</span>';
  const neg = copper < 0;
  let c = Math.round(Math.abs(copper));
  const g = Math.floor(c / 10000);
  c -= g * 10000;
  const s = Math.floor(c / 100);
  c -= s * 100;
  const parts: string[] = [];
  if (g) parts.push(`${g.toLocaleString()}<span class="g">g</span>`);
  if (s || (g && c)) parts.push(`${s}<span class="s">s</span>`);
  if (c || (!g && !s)) parts.push(`${c}<span class="c">c</span>`);
  return `<span class="money${neg ? ' neg' : ''}">${neg ? '−' : ''}${parts.join(' ')}</span>`;
}

/** Plain-text money for chart axes and CSV. */
export function moneyText(copper: number | null | undefined): string {
  if (copper == null || !Number.isFinite(copper)) return '';
  const g = copper / 10000;
  if (Math.abs(g) >= 1) return `${g.toFixed(Math.abs(g) >= 100 ? 0 : 2)}g`;
  const s = copper / 100;
  if (Math.abs(s) >= 1) return `${s.toFixed(1)}s`;
  return `${Math.round(copper)}c`;
}

export function num(n: number | null | undefined): string {
  return n == null ? '<span class="muted">–</span>' : n.toLocaleString();
}

export function pct(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '<span class="muted">–</span>';
  const v = n * 100;
  const cls = v > 0 ? 'pos' : v < 0 ? 'neg' : '';
  return `<span class="${cls}">${v > 0 ? '+' : ''}${v.toFixed(Math.abs(v) >= 100 ? 0 : 1)}%</span>`;
}

export function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function qualityClass(q: string): string {
  return 'q-' + (q || 'common').toLowerCase();
}

/** Tiny inline SVG sparkline. */
export function sparkline(values: number[], w = 80, h = 20): string {
  const v = values.filter((x) => x != null && Number.isFinite(x));
  if (v.length < 2) return '';
  const min = Math.min(...v);
  const max = Math.max(...v);
  const span = max - min || 1;
  const step = w / (v.length - 1);
  const pts = v.map((x, i) => `${(i * step).toFixed(1)},${(h - 2 - ((x - min) / span) * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" /></svg>`;
}

export function toCsv(rows: (string | number | null)[][]): string {
  return rows
    .map((r) => r.map((c) => (c == null ? '' : /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(','))
    .join('\n');
}

export function download(filename: string, text: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const WOWHEAD = 'https://www.wowhead.com/forever';

/**
 * Link to an item. The href points at Wowhead so its tooltip script shows what the item does
 * on hover; a click is caught in main.ts and opens our own item page instead.
 */
export function itemLink(id: number, name: string, q?: string): string {
  return `<a href="${WOWHEAD}/item=${id}" data-item="${id}" class="${q ? qualityClass(q) : ''}">${esc(name)}</a>`;
}
