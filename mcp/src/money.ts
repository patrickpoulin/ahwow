// Copper amounts as plain text, e.g. 123456 -> "12g 34s 56c".

export function gold(copper: number | null | undefined): string | null {
  if (copper == null || !Number.isFinite(copper)) return null;
  const neg = copper < 0;
  let c = Math.round(Math.abs(copper));
  const g = Math.floor(c / 10000);
  c -= g * 10000;
  const s = Math.floor(c / 100);
  c -= s * 100;
  const parts: string[] = [];
  if (g) parts.push(`${g}g`);
  if (s || (g && c)) parts.push(`${s}s`);
  if (c || (!g && !s)) parts.push(`${c}c`);
  return (neg ? '-' : '') + parts.join(' ');
}

/** A price as both exact copper (for math) and readable gold text. */
export function price(copper: number | null | undefined): { copper: number; text: string } | null {
  const text = gold(copper);
  return text == null ? null : { copper: Math.round(copper!), text };
}
