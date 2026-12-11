// A small sortable table that renders a page of rows at a time.

import { esc } from './format';

export interface Column<T> {
  key: string;
  label: string;
  title?: string; // header tooltip
  num?: boolean; // right-aligned, sorts descending first
  sort?: (row: T) => number | string | null;
  cell: (row: T) => string; // HTML
  csv?: (row: T) => string | number | null;
}

export interface TableState {
  sort: string;
  desc: boolean;
  limit: number;
}

const PAGE = 200;

export function sortRows<T>(rows: T[], cols: Column<T>[], state: TableState): T[] {
  const col = cols.find((c) => c.key === state.sort);
  if (!col?.sort) return rows;
  const get = col.sort;
  const dir = state.desc ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    // Empty values always sink to the bottom.
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    if (typeof x === 'string' || typeof y === 'string') return String(x).localeCompare(String(y)) * dir;
    return (x - y) * dir;
  });
}

/**
 * Renders into `host`. `rowAttrs` adds attributes to each <tr> (e.g. data-id) and
 * `after` can inject an extra row below a given row (used for drill-downs).
 */
export function renderTable<T>(
  host: HTMLElement,
  rows: T[],
  cols: Column<T>[],
  state: TableState,
  opts: { rowAttrs?: (row: T) => string; after?: (row: T) => string; empty?: string; onChange?: () => void } = {},
) {
  const sorted = sortRows(rows, cols, state);
  const shown = sorted.slice(0, state.limit);
  const head = cols
    .map((c) => {
      const active = c.key === state.sort;
      const arrow = active ? (state.desc ? ' ▾' : ' ▴') : '';
      return `<th class="${c.num ? 'num' : ''}${c.sort ? ' sortable' : ''}${active ? ' active' : ''}" data-sort="${c.sort ? c.key : ''}" ${c.title ? `title="${esc(c.title)}"` : ''}>${esc(c.label)}${arrow}</th>`;
    })
    .join('');
  const body = shown.length
    ? shown
        .map(
          (r) =>
            `<tr ${opts.rowAttrs?.(r) ?? ''}>${cols.map((c) => `<td class="${c.num ? 'num' : ''}">${c.cell(r)}</td>`).join('')}</tr>${opts.after?.(r) ?? ''}`,
        )
        .join('')
    : `<tr><td colspan="${cols.length}" class="empty">${opts.empty ?? 'Nothing matches these filters.'}</td></tr>`;
  const more =
    sorted.length > shown.length
      ? `<button class="more">Show ${Math.min(PAGE, sorted.length - shown.length)} more (${sorted.length - shown.length} hidden)</button>`
      : '';
  host.innerHTML = `<div class="count">${sorted.length.toLocaleString()} ${sorted.length === 1 ? "row" : "rows"}</div><div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${more}`;

  host.querySelectorAll<HTMLElement>('th[data-sort]').forEach((th) => {
    const key = th.dataset.sort;
    if (!key) return;
    th.addEventListener('click', () => {
      const col = cols.find((c) => c.key === key)!;
      if (state.sort === key) state.desc = !state.desc;
      else {
        state.sort = key;
        state.desc = !!col.num;
      }
      state.limit = PAGE;
      opts.onChange ? opts.onChange() : renderTable(host, rows, cols, state, opts);
    });
  });
  host.querySelector('.more')?.addEventListener('click', () => {
    state.limit += PAGE;
    opts.onChange ? opts.onChange() : renderTable(host, rows, cols, state, opts);
  });
  return sorted;
}

export function newState(sort: string, desc = true): TableState {
  return { sort, desc, limit: PAGE };
}

export function tableCsv<T>(rows: T[], cols: Column<T>[]): (string | number | null)[][] {
  const withCsv = cols.filter((c) => c.csv);
  return [withCsv.map((c) => c.label), ...rows.map((r) => withCsv.map((c) => c.csv!(r)))];
}
