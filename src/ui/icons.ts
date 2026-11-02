// Docs: docs/modules/ui/shell.md
/** Inline SVG icons (24×24 grid, currentColor) so they follow the theme. */
const bar = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1"/>`
const dot = (x: number, y: number) => `<rect x="${x - 2}" y="${y - 2}" width="4" height="4" fill="currentColor"/>`

const P: Record<string, string> = {
  select: '<path d="M6 3l12 8.5-5.2 1.2 3 6-2.6 1.3-3-6L6 18z" fill="currentColor"/>',
  node: `<path d="M5 18l6-11 8 7"/>${dot(5, 18)}${dot(11, 7)}${dot(19, 14)}`,
  polyline: `<path d="M4 18l5-9 5 6 6-10"/>${dot(4, 18)}${dot(9, 9)}${dot(14, 15)}${dot(20, 5)}`,
  rect: bar(4, 6, 16, 12),
  rectc: `${bar(3.5, 6, 17, 12)}<path d="M12 9.5v5M9.5 12h5"/>`,
  circle: '<circle cx="12" cy="12" r="8"/>',
  compact: `${bar(4, 4, 6, 6)}${bar(14, 4, 6, 6)}${bar(4, 14, 6, 6)}${bar(14, 14, 6, 6)}`,
  move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
  'arr-rect': `${bar(3, 4, 5, 5)}${bar(10, 4, 5, 5)}${bar(17, 4, 4, 5)}${bar(3, 13, 5, 5)}${bar(10, 13, 5, 5)}${bar(17, 13, 4, 5)}`,
  'arr-polar': '<path d="M9.5 12h5M12 9.5v5" stroke-width="1.3"/><circle cx="12.0" cy="4.0" r="2.1" fill="currentColor" stroke="none"/><circle cx="5.1" cy="8.0" r="2.1" fill="currentColor" stroke="none"/><circle cx="5.1" cy="16.0" r="2.1" fill="currentColor" stroke="none"/><circle cx="12.0" cy="20.0" r="2.1" fill="currentColor" stroke="none"/><circle cx="18.9" cy="16.0" r="2.1" fill="currentColor" stroke="none"/><circle cx="18.9" cy="8.0" r="2.1" fill="currentColor" stroke="none"/>',
  text: '<path d="M5 7V4h14v3M12 4v16M8.5 20h7"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="5.5"/>',
  polygon: '<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/>',
  star: '<path d="M12 3l2.7 6 6.3.6-4.8 4.3 1.5 6.4L12 17l-5.7 3.3 1.5-6.4L3 9.6 9.3 9z"/>',
  arc: `<path d="M4 18a8.5 8.5 0 0 1 16 0"/>${dot(4, 18)}${dot(20, 18)}`,

  'al-left': `<path d="M4 3v18"/>${bar(7, 6, 13, 4)}${bar(7, 14, 8, 4)}`,
  'al-hcenter': `<path d="M12 3v18"/>${bar(5, 6, 14, 4)}${bar(8, 14, 8, 4)}`,
  'al-right': `<path d="M20 3v18"/>${bar(4, 6, 13, 4)}${bar(9, 14, 8, 4)}`,
  'al-top': `<path d="M3 4h18"/>${bar(6, 7, 4, 13)}${bar(14, 7, 4, 8)}`,
  'al-vcenter': `<path d="M3 12h18"/>${bar(6, 5, 4, 14)}${bar(14, 8, 4, 8)}`,
  'al-bottom': `<path d="M3 20h18"/>${bar(6, 4, 4, 13)}${bar(14, 9, 4, 8)}`,
  'di-h-centers': `<path d="M4 3v18M20 3v18"/>${bar(9, 8, 6, 8)}`,
  'di-h-gaps': `${bar(3, 7, 4, 10)}${bar(10, 7, 4, 10)}${bar(17, 7, 4, 10)}`,
  'di-v-centers': `<path d="M3 4h18M3 20h18"/>${bar(8, 9, 8, 6)}`,
  'di-v-gaps': `${bar(7, 3, 10, 4)}${bar(7, 10, 10, 4)}${bar(7, 17, 10, 4)}`,

  flipH: '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 7L3 12l6 5zM15 7l6 5-6 5z"/>',
  flipV: '<path d="M3 12h18" stroke-dasharray="2 2"/><path d="M7 9l5-6 5 6zM7 15l5 6 5-6z"/>',
  dup: `${bar(8, 8, 12, 12)}<path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>`,
  rotate: '<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19 4v4h-4"/>',

  // vector edits: the dashed corner is the original, the solid line the result
  fillet: '<path d="M5 5h14M5 5v14" stroke-dasharray="2 2" opacity=".55"/><path d="M5 20v-6a9 9 0 0 1 9-9h6"/>',
  chamfer: '<path d="M5 5h14M5 5v14" stroke-dasharray="2 2" opacity=".55"/><path d="M5 20v-8l7-7h8"/>',
  offset: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><rect x="8" y="9.5" width="8" height="5" rx="1" stroke-dasharray="2 1.6"/>',
  // 2D toolpath operations: material (shaded), the tool's path (dashed) and the tool (filled dot)
  'op-profile-out': '<rect x="8" y="8" width="8" height="8" fill="currentColor" fill-opacity=".25"/><rect x="3.5" y="3.5" width="17" height="17" rx="3" stroke-dasharray="2.6 2"/><circle cx="3.5" cy="12" r="2.2" fill="currentColor"/>',
  'op-profile-in': '<rect x="3" y="3" width="18" height="18" fill="currentColor" fill-opacity=".25"/><rect x="7.5" y="7.5" width="9" height="9" stroke-dasharray="2.4 2"/><circle cx="7.5" cy="12" r="2.2" fill="currentColor"/>',
  'op-profile-on': '<rect x="5" y="5" width="14" height="14" fill="currentColor" fill-opacity=".25"/><rect x="5" y="5" width="14" height="14" stroke-dasharray="2.6 2" stroke-width="2.2"/><circle cx="5" cy="12" r="2.2" fill="currentColor"/>',
  'tool-flat': '<path d="M9 2h6v9H9zM8.5 11h7v11h-7z"/><path d="M8.5 15l7-2M8.5 19l7-2" stroke-width="1"/>',
  'tool-ball': '<path d="M9 2h6v9H9zM8.5 11h7v7a3.5 3.5 0 0 1-7 0z"/><path d="M8.5 15l7-2" stroke-width="1"/>',
  'tool-vbit': '<path d="M9 2h6v9H9zM8.5 11h7v3L12 22l-3.5-8z"/>',
  'tool-drill': '<path d="M9.5 2h5v6h-5zM9.5 8h5v10l-2.5 4-2.5-4z"/><path d="M9.5 11l5 2M9.5 15l5 2" stroke-width="1"/>',
  'op-pocket': '<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M7 7.5h10M7 10.5h10M7 13.5h10M7 16.5h10" stroke-dasharray="1 0"/>',
  'op-vcarve': '<path d="M3 6h6l3 11 3-11h6"/><path d="M9.5 6L12 3l2.5 3" stroke-width="1"/>',
  'op-drill': '<circle cx="12" cy="12" r="6"/><path d="M12 5V2M12 22v-3M5 12H2M22 12h-3"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/>',

  'f-new': '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  'f-open': '<path d="M3 7a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v2H6l-3 8z"/><path d="M6 11h17l-3 8H3z"/>',
  'f-save': '<path d="M4 4h13l3 3v13H4z"/><path d="M8 4v5h8V4M8 20v-6h8v6"/>',
  'f-saveas': '<path d="M4 4h13l3 3v6M4 4v16h9"/><path d="M8 4v5h8V4"/><path d="M17 15v6M14 18h6"/>',
  union: '<rect x="4" y="4" width="11" height="11" rx="1" fill="currentColor" fill-opacity=".25"/><rect x="9" y="9" width="11" height="11" rx="1" fill="currentColor" fill-opacity=".25"/>',
  subtract: '<rect x="4" y="4" width="11" height="11" rx="1" fill="currentColor" fill-opacity=".35"/><rect x="9" y="9" width="11" height="11" rx="1" stroke-dasharray="2 2"/>',
  intersect: '<rect x="4" y="4" width="11" height="11" rx="1"/><rect x="9" y="9" width="11" height="11" rx="1"/><rect x="9" y="9" width="6" height="6" fill="currentColor"/>',
  xor: '<rect x="4" y="4" width="11" height="11" rx="1" fill="currentColor" fill-opacity=".35"/><rect x="9" y="9" width="11" height="11" rx="1" fill="currentColor" fill-opacity=".35"/><rect x="9" y="9" width="6" height="6" fill="var(--face)"/>',
  join: `<path d="M4 18l6-8 4 4 6-9"/>${dot(10, 10)}${dot(14, 14)}`,
  close: '<path d="M5 17l4-10 10 3-3 8z"/>',
  rev: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
}

export function icon(name: string, size = 18): string {
  const body = P[name]
  if (!body) return ''
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}
