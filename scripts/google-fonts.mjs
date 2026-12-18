// Docs: docs/modules/ui/text-panel.md
// Builds src/assets/fonts/google.json, the list of Google Fonts families the Text panel downloads on demand.
// Usage: node scripts/google-fonts.mjs <checkout of github.com/google/fonts> <commit sha>
// The checkout needs only the METADATA.pb files:
//   git clone --filter=blob:none --no-checkout https://github.com/google/fonts.git gf && cd gf
//   git checkout <sha> && git sparse-checkout set --no-cone '*/*/METADATA.pb'
// One entry per family with the Latin subset: its upright style closest to weight 400 (a variable font's file
// when it has one; its default instance is what art_forge reads). Output: { sha, cats: { Category: [[family, path]] } }.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const [root, sha] = process.argv.slice(2)
if (!root || !/^[0-9a-f]{40}$/.test(sha ?? '')) { console.error('usage: node scripts/google-fonts.mjs <google/fonts checkout> <40-hex commit sha>'); process.exit(1) }
const CAT = { SANS_SERIF: 'Sans serif', SERIF: 'Serif', DISPLAY: 'Display', HANDWRITING: 'Handwriting', MONOSPACE: 'Monospace' }
const cats = {}
let n = 0
for (const lic of ['ofl', 'apache', 'ufl']) for (const dir of readdirSync(join(root, lic)).sort()) {
  const f = join(root, lic, dir, 'METADATA.pb'); if (!existsSync(f)) continue
  const m = readFileSync(f, 'utf8')
  const name = m.match(/^name: "(.*)"/m)?.[1], cat = CAT[m.match(/^category: "(.*)"/m)?.[1]]
  if (!name || !cat || !/^subsets: "latin"$/m.test(m)) continue
  const fonts = [...m.matchAll(/^fonts \{([\s\S]*?)^\}/gm)].map(b => ({
    style: b[1].match(/style: "(.*)"/)?.[1], weight: +(b[1].match(/weight: (\d+)/)?.[1] ?? 0), file: b[1].match(/filename: "(.*)"/)?.[1],
  })).filter(x => x.style === 'normal' && x.file?.endsWith('.ttf'))
  if (!fonts.length) continue
  fonts.sort((a, b) => Math.abs(a.weight - 400) - Math.abs(b.weight - 400) || a.weight - b.weight)
  ;(cats[cat] ??= []).push([name, `${lic}/${dir}/${fonts[0].file}`]); n++
}
for (const k in cats) cats[k].sort((a, b) => a[0].localeCompare(b[0]))
writeFileSync(new URL('../src/assets/fonts/google.json', import.meta.url), JSON.stringify({ sha, cats }))
console.log(`${n} families`)
