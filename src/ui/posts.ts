// Docs: docs/modules/ui/api.md
// Post-processors (ArtCAM .con files) bundled into the page so it also runs from file://, by file name.
const POSTS = import.meta.glob('../postp/*.{con,CON}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
/** The post-processor chosen when nothing else is: ISO G-code in mm (the arc variant: same linear output, G17 plane set). */
export const DEFAULT_POST = 'gcode_arc_mm.con'
export const postTexts: Record<string, string> = Object.fromEntries(Object.entries(POSTS).map(([k, v]) => [k.split('/').pop()!, v]))
