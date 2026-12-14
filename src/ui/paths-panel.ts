// Docs: docs/modules/ui/paths-panel.md
import type { Doc } from '../core/doc'
import { DEFAULT_DWELL, DEFAULT_PARK_Z, isGcode, parseCon, runPost, toolChanges } from '../core/post'
import { KIND_LABEL, defaultName, emptyReason as coreEmptyReason, jobOf, makeToolpath, movesOf, originOf, pathLengths, toRuntime } from '../core/toolpaths'
import { icon } from './icons'
import { DEFAULT_POST, addPost, isUserPost, postNames, postTexts, postsChanged, removePost } from './posts'
import { loadMachine, machineChanged, mountToolLibrary, saveMachine } from './tool-library'
import { feedUnit } from './units'
import { REACH, fluteLength, type CutData } from '../core/tools'
import { computeFaces, defaultAreas } from '../core/faces'
import { rampFor } from '../core/toolpath'
import { RAPID_FEED, simulate, toolAt, type Sim } from '../core/sim'
import { Carver, makeStock } from '../core/stock'
import { View3D } from './view3d'
import type { MultiMode, OpKind, OpParams, Shape, Tool, ToolpathDef, ToolShape } from '../core/types'
import type { Editor } from './editor'

/** The 3D-view / timing description of toolpaths for `core/sim`. */
export const simPaths = (defs: ToolpathDef[]) => defs.map(d => ({
  moves: movesOf(d), diameter: d.params.tool.diameter, feed: d.params.tool.feed, plunge: d.params.tool.plunge,
  // the cutter's shape for the 3D view: a V-carve, or a V bit in any toolpath, cuts a cone; a ball nose a sphere
  vTan: d.params.kind === 'vcarve' ? Math.tan(((d.params.vAngle ?? 60) / 2) * Math.PI / 180)
    : d.params.tool.shape === 'vbit' && d.params.tool.angle ? Math.tan((d.params.tool.angle / 2) * Math.PI / 180) : undefined,
  ball: d.params.tool.shape === 'ball', drill: d.params.tool.shape === 'drill', flutes: d.params.tool.flutes, fluteLen: d.params.tool.fluteLen,
}))
/** Minutes as m:ss. */
const fmt = (min: number) => { const s = Math.round(min * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** Cutting and rapid length in mm, and the estimated machining time (feed, plunge and rapid rates). */
function stats(t: ToolpathDef) {
  const m = movesOf(t)
  return { moves: m.length, ...pathLengths(m), minutes: simulate(simPaths([t])).total }
}

export function mountPathsPanel(doc: Doc, ed: Editor) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const val = (id: string) => $<HTMLInputElement>(id).value
  const num = (id: string) => parseFloat(val(id)) || 0
  const list = $('tplist'), msg = $('tpmsg'), info = $('tpinfo')
  let anchor = -1, lastSel = '', gcode = '', ext = 'nc'

  // ---- post-processors: the bundled ones plus the user's imported .con files (marked ★, removable) ----
  const sel = $<HTMLSelectElement>('post'), del = $<HTMLButtonElement>('postdel'), pfile = $<HTMLInputElement>('postfile')
  const postState = () => {
    const mine = isUserPost(sel.value)
    del.disabled = !mine
    del.title = mine ? `Remove ${sel.value} from this browser` : 'Only imported post-processors (★) can be removed'
    $('tpmach').hidden = !isGcode(parseCon(postTexts[sel.value] ?? ''))   // spin-up wait: G-code posts only (not HPGL)
  }
  const fillPosts = (pick = sel.value || DEFAULT_POST) => {
    sel.replaceChildren(...postNames().map(n => { const o = document.createElement('option'); o.value = n; o.textContent = (isUserPost(n) ? '★ ' : '') + n.replace(/\.con$/i, ''); return o }))
    sel.value = pick in postTexts ? pick : DEFAULT_POST
    postState()
  }
  fillPosts(DEFAULT_POST)
  const note = (t: string) => { $('smsg').textContent = t }   // status bar: in view whichever section is open
  postsChanged.push(() => fillPosts())
  sel.addEventListener('change', postState)
  $('postadd').addEventListener('click', () => pfile.click())
  pfile.addEventListener('change', async () => {
    const files = [...(pfile.files ?? [])]; pfile.value = ''
    const ok: string[] = [], bad: string[] = []; let stored = true
    for (const f of files) {
      // .con posts are Windows-1252 text
      try { const r = addPost(f.name, new TextDecoder('windows-1252').decode(await f.arrayBuffer())); ok.push(r.name); stored &&= r.stored } catch { bad.push(f.name) }
    }
    if (ok.length) fillPosts(ok[0])
    note(`${ok.length} post-processor${ok.length === 1 ? '' : 's'} imported${bad.length ? ` · not a post-processor: ${bad.join(', ')}` : ''}${ok.length && !stored ? ' · browser storage full: kept for this session only' : ''}`)
  })
  del.addEventListener('click', () => { const n = sel.value; if (removePost(n)) note(`${n.replace(/\.con$/i, '')} removed`) })

  ed.pathProvider = () => doc.toolpaths.filter(t => t.visible).map(t => ({ moves: movesOf(t), selected: doc.tpSel.includes(t.id) }))
  ed.onDeleteKey = () => {
    if (($('tabs').querySelector('.on') as HTMLElement | null)?.dataset.t !== 'paths' || !doc.tpSel.length) return false
    remove(); return true
  }

  // ---- operation icons (buttons instead of a drop-down) ----
  const kinds: OpKind[] = ['profile-out', 'profile-in', 'profile-on', 'pocket', 'vcarve', 'drill']
  const grid = $('opgrid')
  for (const k of kinds) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'op'; b.dataset.k = k; b.title = KIND_LABEL[k]
    b.setAttribute('role', 'radio'); b.innerHTML = icon('op-' + k, 30) + `<span>${KIND_LABEL[k]}</span>`
    b.addEventListener('click', () => setKind(k)); grid.append(b)
  }
  const MULTI_HINT: Record<string, string> = {
    areas: 'Tab steps through the areas formed by the shapes; Space or click includes/excludes them; Esc ends the choice.',
    pocket: 'With one shape inside another the pocket machines the area between them.',
    profile: 'With one shape inside another the profile follows the outer and the inner edge (area between them); otherwise each shape on its own.',
  }
  /** Tabs only for profiles; their width and height only once there is at least one tab. */
  function showTabs() {
    const prof = val('kind').startsWith('profile'), on = prof && num('tabn') >= 1
    $('ltabs').hidden = !prof; $('ltabw').parentElement!.hidden = !on
  }
  $('tabn').addEventListener('input', showTabs)
  /** Strategy for pockets and profiles in/out; the flute length and XY step only for 'xy', which also replaces the stepover. */
  function showXY() {
    const k = val('kind'), can = k === 'pocket' || k === 'profile-out' || k === 'profile-in', on = can && val('strat') === 'xy'
    $('lxy').hidden = !can; $('lflen').style.visibility = $('lxystep').style.visibility = on ? '' : 'hidden'
    $('lstep').hidden = k !== 'pocket' || on
  }
  $('strat').addEventListener('change', showXY)
  function setKind(k: OpKind) {
    $<HTMLInputElement>('kind').value = k
    grid.querySelectorAll<HTMLButtonElement>('.op').forEach(b => { const on = b.dataset.k === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)) })
    // drilling has neither ramp nor tabs; a pocket only has the ramp
    $('tpextra').hidden = k === 'drill' || k === 'vcarve'
    // V-carve: bit angle and contour step; the depth is the maximum one, there are no passes
    $('lvc').hidden = k !== 'vcarve'; $('lpass').style.visibility = k === 'vcarve' ? 'hidden' : ''
    $('ldepth').title = k === 'vcarve' ? 'Maximum depth: where the area is wider the bit stops here and clears a flat bottom' : 'Final depth'
    $('ldir').hidden = k === 'profile-on'          // on the line: the drawing's direction, no wall to leave material on
    $('lfin').hidden = k === 'profile-on'
    showTabs(); showXY()
    $('lmulti').hidden = k === 'drill'; $('multihint').hidden = k === 'drill'
    const m = $<HTMLSelectElement>('multi').value
    $('multihint').textContent = m === 'auto' ? MULTI_HINT[k === 'pocket' ? 'pocket' : 'profile']! : m === 'areas' ? MULTI_HINT.areas! : ''
    $('tpareas').hidden = !(m === 'areas' && k !== 'drill')
    if (k === 'drill') ed.setAreaPick(null)
  }

  // ---- choosing the areas formed by overlapping figures (Tab) ----
  let picked: number[] | null = null, pickKey = '', pickCount = 0
  const closedOf = (shapes: Shape[]) => shapes.filter(s => s.closed && s.pts.length >= 3)
  const keyOf = (shapes: Shape[]) => closedOf(shapes).map(s => s.id).join(',')
  /** The vectors the areas are computed from: the selected toolpath's own source when editing it, else the selection (or everything). */
  function pickBase(): { base: Shape[]; editing: ToolpathDef | null } {
    const cur = doc.selectedPaths, editing = cur.length === 1 && !$<HTMLInputElement>('tpresrc').checked ? cur[0]! : null
    return { base: editing ? editing.source : doc.selection.length ? doc.selected : doc.shapes, editing }
  }
  function startPick() {
    if (val('multi') !== 'areas' || val('kind') === 'drill') return
    const { base, editing } = pickBase()
    const faces = computeFaces(closedOf(base).map(s => s.pts))
    if (!faces.length) { ed.setAreaPick(null); return say('Closed shapes are needed to pick areas') }
    pickKey = keyOf(base); pickCount = faces.length
    picked = [...(editing?.params.multi === 'areas' && editing.params.areas ? editing.params.areas : defaultAreas(faces))]
    ed.setAreaPick(faces, picked)
    say('Pick the areas: Tab steps, Space or click includes/excludes, Esc ends.')
  }
  ed.onAreaChange = c => { picked = c; say(`${c.length} ${c.length === 1 ? 'area' : 'areas'} of ${pickCount}`) }
  ed.onAreaExit = () => say('Choice done: press «Create toolpath» (or «Update selected»).')
  $('multi').addEventListener('change', e => {
    setKind(val('kind') as OpKind)
    ;(e.target as HTMLElement).blur()          // so Tab goes to the canvas instead of the next form field
    if (val('multi') === 'areas') startPick(); else ed.setAreaPick(null)
  })
  $('tpareas').addEventListener('click', startPick)
  setKind('profile-out')

  // ---- tool library: shape, material, size → the form's tool fields ----
  /** What the form's tool is beyond its numbers: its shape, flutes and V angle (from the library, or the edited toolpath). */
  let toolMeta: { shape?: ToolShape; flutes?: number; angle?: number } = {}
  const lib = mountToolLibrary(doc, (t: Tool, c: CutData) => {
    toolMeta = { shape: t.shape, flutes: t.flutes, angle: t.angle }
    $<HTMLInputElement>('tooln').value = t.name
    $<HTMLInputElement>('flen').value = String(fluteLength(t))
    if (c.xyStep > 0) $<HTMLInputElement>('xystep').value = String(c.xyStep)
    for (const [id, v] of [['dia', t.diameter], ['rpm', c.spindle], ['step', c.stepover * 100]] as const) $<HTMLInputElement>(id).value = String(+v.toFixed(4))
    setFeeds(c.feed, c.plunge)
    // a V bit carves, a drill drills; a flat or ball cutter picked while on V-carve / drilling switches to a profile
    const k = val('kind') as OpKind
    if (t.shape === 'vbit') { $<HTMLInputElement>('vang').value = String(t.angle ?? 60); setKind('vcarve') }
    else if (t.shape === 'drill') setKind('drill')
    else if (k === 'vcarve' || k === 'drill') setKind('profile-out')
    if (t.shape !== 'vbit') $<HTMLInputElement>('pass').value = String(c.pass)
    warnDepth()
    say(`${t.name}: ${c.spindle} rpm, ${feedUnit.text(c.feed)} (plunge ${feedUnit.text(c.plunge)}), pass ${t.shape === 'vbit' ? '—' : c.pass + ' mm'}`)
  }, () => ({ name: val('tooln'), shape: toolMeta.shape, depth: num('depth') }))
  $('depth').addEventListener('input', () => lib.render())   // the stickout follows the depth
  /** The depth warnings shown live under the depth fields, before the toolpath is made. */
  const warnDepth = () => {
    // overcut: only for a profile that cuts through the material (depth ≥ thickness)
    $('lover').hidden = !(val('kind').startsWith('profile') && num('depth') >= doc.page.t)
    $('depthwarn').textContent = deep(params()).replace(/^ · /, '').replace(/ · /g, '\n')
  }
  for (const id of ['depth', 'dia']) $(id).addEventListener('input', warnDepth)
  grid.addEventListener('click', () => warnDepth())        // the kind decides whether the warning applies
  $('tlopen').addEventListener('click', () => { lib.toggle(); $('tlopen').setAttribute('aria-pressed', String(!$('tlib').hidden)); $('tlopen').classList.toggle('on', !$('tlib').hidden) })
  doc.onChange(lib.render)
  doc.onChange(warnDepth)     // the thickness decides whether a profile cuts through (overcut)    // the material may have changed (it is part of the project)

  // ---- feed unit: the form shows mm/s or mm/min, toolpaths keep mm/min ----
  const funit = $<HTMLSelectElement>('funit')
  /** Put feeds given in mm/min into the form, in the unit shown. */
  function setFeeds(feed: number, plunge: number) { $<HTMLInputElement>('feed').value = String(feedUnit.show(feed)); $<HTMLInputElement>('plunge').value = String(feedUnit.show(plunge)) }
  function showUnit() {
    funit.value = feedUnit.perSec ? 's' : 'min'
    $('lfeed').title = `Feed (${feedUnit.label})`; $('lplunge').title = `Plunge rate (${feedUnit.label})`
  }
  funit.addEventListener('change', () => {
    const feed = feedUnit.read(num('feed')), plunge = feedUnit.read(num('plunge'))   // in the old unit
    feedUnit.set(funit.value === 's'); setFeeds(feed, plunge); showUnit(); lib.render(); render()
  })
  showUnit(); setFeeds(1000, 300)

  function params(): OpParams {
    const k = val('kind') as OpKind
    return {
      kind: val('kind') as OpParams['kind'],
      tool: { name: val('tooln'), diameter: num('dia'), spindle: num('rpm'), feed: feedUnit.read(num('feed')), plunge: feedUnit.read(num('plunge')), ...(num('flen') > 0 ? { fluteLen: num('flen') } : {}), ...Object.fromEntries(Object.entries(toolMeta).filter(([, v]) => v !== undefined)) },
      depth: num('depth'), passDepth: num('pass'), safeZ: num('safe'), stepover: num('step') / 100, multi: val('multi') as MultiMode, areas: val('multi') === 'areas' && picked ? [...picked] : undefined,
      // ramp: empty = auto (defaultRamp of the pass), 0 = straight plunge
      ramp: rampFor(k, num('pass'), val('ramp').trim() === '' ? undefined : num('ramp')),
      ...(k === 'vcarve' ? { vAngle: num('vang'), vStep: num('vstep') } : {}),
      ...((k === 'pocket' || k === 'profile-out' || k === 'profile-in') && val('strat') === 'xy' ? { strategy: 'xy' as const, xyStep: num('xystep') } : {}),
      dir: k !== 'drill' && k !== 'profile-on' && k !== 'vcarve' && val('dir') === 'conv' ? 'conv' : undefined,
      allowance: k !== 'drill' && k !== 'profile-on' && k !== 'vcarve' && num('allow') > 0 ? num('allow') : undefined,
      finishDir: k !== 'drill' && k !== 'profile-on' && k !== 'vcarve' && val('fdir') ? val('fdir') as 'climb' | 'conv' : undefined,
      springPass: k !== 'drill' && k !== 'profile-on' && k !== 'vcarve' && $<HTMLInputElement>('spring').checked ? true : undefined,
      ...(!$('lover').hidden && num('overcut') > 0 ? { overcut: num('overcut') } : {}),
      ...(k.startsWith('profile') && Math.floor(num('tabn')) >= 1 ? { tabs: Math.floor(num('tabn')), tabWidth: num('tabw'), tabHeight: num('tabh') } : {}),
    }
  }
  /** Why these settings cannot make a toolpath, or '' when they can. */
  function invalid(p: OpParams): string {
    if (p.kind === 'vcarve') {
      if (p.tool.diameter <= 0 || p.depth <= 0) return 'Diameter and depth must be positive'
      if (!(p.vAngle! > 0 && p.vAngle! < 180)) return 'The V-bit angle must be between 1° and 179°'
      if (!(p.vStep! >= 0.02)) return 'The V-carve step must be at least 0.02 mm'
      return ''
    }
    if (p.tool.diameter <= 0 || p.depth <= 0 || p.passDepth <= 0) return 'Diameter, depth and pass must be positive'
    if (p.tabs && !(p.tabWidth! > 0 && p.tabHeight! > 0)) return 'Tab width and height must be positive'
    if (p.tabs && p.tabHeight! >= p.depth) return 'Tabs must be lower than the depth'
    if (p.allowance && p.allowance >= p.tool.diameter) return 'The allowance must be smaller than the tool diameter'
    if (p.strategy === 'xy' && !(p.xyStep! > 0 && p.xyStep! <= p.tool.diameter / 2)) return 'The XY step must be positive and at most the cutter radius'
    return ''
  }
  function fill(t: ToolpathDef) {
    const p = t.params
    $<HTMLInputElement>('tname').value = t.name; $<HTMLInputElement>('tooln').value = p.tool.name
    toolMeta = { shape: p.tool.shape, flutes: p.tool.flutes, angle: p.tool.angle }
    $<HTMLSelectElement>('multi').value = p.multi ?? 'auto'; picked = p.areas ? [...p.areas] : null; setKind(p.kind)
    setFeeds(p.tool.feed, p.tool.plunge)
    for (const [id, v] of [['dia', p.tool.diameter], ['rpm', p.tool.spindle], ['depth', p.depth], ['pass', p.passDepth], ['safe', p.safeZ], ['step', p.stepover * 100], ['ramp', p.ramp ?? 0], ['tabn', p.tabs ?? 0], ['tabw', p.tabWidth ?? 6], ['tabh', p.tabHeight ?? 2], ['overcut', p.overcut ?? 0], ['allow', p.allowance ?? 0], ['vang', p.vAngle ?? 60], ['vstep', p.vStep ?? 0.1]] as const) $<HTMLInputElement>(id).value = String(+v.toFixed(4))
    showTabs(); warnDepth()
    $<HTMLSelectElement>('strat').value = p.strategy ?? 'z'; $<HTMLInputElement>('xystep').value = String(p.xyStep ?? 1); $<HTMLInputElement>('flen').value = p.tool.fluteLen ? String(p.tool.fluteLen) : ''; showXY()
    $<HTMLSelectElement>('dir').value = p.dir ?? 'climb'; $<HTMLSelectElement>('fdir').value = p.finishDir ?? ''; $<HTMLInputElement>('spring').checked = !!p.springPass
    if (p.tabs || p.allowance || p.dir === 'conv' || p.finishDir || p.springPass) $<HTMLDetailsElement>('tpextra').open = true   // show the options this toolpath uses
  }

  function render() {
    list.replaceChildren()
    if (!doc.toolpaths.length) {
      const e = document.createElement('div'); e.className = 'tpempty'; e.textContent = 'No toolpaths. Select some vectors and press «Create toolpath».'; list.append(e)
    }
    doc.toolpaths.forEach((t, i) => {
      const row = document.createElement('div'); row.className = 'tprow' + (doc.tpSel.includes(t.id) ? ' sel' : ''); row.dataset.id = String(t.id)
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = t.name; nm.title = t.name
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = t.visible; cb.title = 'Show in 2D'
      cb.addEventListener('click', e => e.stopPropagation())
      cb.addEventListener('change', () => { t.visible = cb.checked; doc.emit() })   // visibility is not part of the cut data, so no cache reset
      row.append(nm, cb)
      row.addEventListener('click', e => {
        const ids = doc.toolpaths.map(x => x.id)
        if (e.shiftKey && anchor >= 0) { const [a, b] = [Math.min(anchor, i), Math.max(anchor, i)]; doc.tpSel = ids.slice(a, b + 1) }
        else if (e.metaKey || e.ctrlKey) { doc.tpSel = doc.tpSel.includes(t.id) ? doc.tpSel.filter(x => x !== t.id) : [...doc.tpSel, t.id]; anchor = i }
        else { doc.tpSel = [t.id]; anchor = i }
        selectSources(); doc.emit(); list.focus()
      })
      row.addEventListener('dblclick', () => { $<HTMLInputElement>('tname').focus(); $<HTMLInputElement>('tname').select() })
      list.append(row)
    })
    const sel1 = doc.selectedPaths, n = sel1.length, has = n > 0
    for (const id of ['tpupdate', 'tpdup', 'tpdel', 'tpup', 'tpdown']) $<HTMLButtonElement>(id).disabled = !has
    $<HTMLButtonElement>('tpdl').disabled = !doc.toolpaths.length
    if (n === 1) {
      const s = stats(sel1[0]!)
      info.textContent = `${s.moves} moves · cut ${s.cut.toFixed(1)} mm · rapids ${s.rapid.toFixed(1)} mm · about ${fmt(s.minutes)}${deep(sel1[0]!.params)}`
    } else info.textContent = `${doc.toolpaths.length} toolpath${doc.toolpaths.length === 1 ? '' : 's'}${n > 1 ? ` · ${n} selected` : ''}${doc.toolpaths.length ? ` · about ${fmt(simulate(simPaths(n ? sel1 : doc.toolpaths)).total)}` : ''}`
    if (sim) { simBuild(); simShow() }   // keep a running simulation on the current toolpaths
    // load the settings of a single selected toolpath into the form, but only when the selection changes
    const key = doc.tpSel.join(',')
    if (key !== lastSel) { lastSel = key; if (n === 1) fill(sel1[0]!) }
    if (ed.areaPick && val('multi') === 'areas' && keyOf(pickBase().base) !== pickKey) startPick()   // the vectors changed under an open choice
    $('tpexp').textContent = n ? `Generate G-code: ${n} ${n === 1 ? 'selected toolpath' : 'selected toolpaths'}` : 'Generate G-code: all toolpaths'
  }

  const say = (t: string) => { msg.textContent = t }
  /** A cut deeper than the material also cuts the machine bed: warn (a little extra depth to cut through cleanly is common, so it is not refused). */
  /**
   * Warnings about the depth: past the material (it also cuts the bed), or past a flat/ball cutter's typical cutting length
   * (REACH × Ø: the tool must stick out further and bends much more).
   */
  const deep = (p: OpParams) => {
    const D = p.tool.diameter, sideCut = p.kind !== 'drill' && p.kind !== 'vcarve' && p.tool.shape !== 'vbit' && p.tool.shape !== 'drill'
    return (p.depth > doc.page.t ? ` · warning: ${+(p.depth - doc.page.t).toFixed(2)} mm past the thickness (${doc.page.t} mm)` : '') +
      (sideCut && D > 0 && p.depth > REACH * D ? ` · warning: depth ${+p.depth.toFixed(2)} mm = ${+(p.depth / D).toFixed(1)} × Ø, past the typical cutting length (${REACH} × Ø = ${+(REACH * D).toFixed(2)} mm): longer cutter, more deflection` : '')
  }

  function create() {
    const src = doc.selection.length ? doc.selected : doc.shapes
    if (!src.length) return say('There are no vectors: draw or select something')
    const p = params(), bad = invalid(p); if (bad) return say(bad)
    if (p.multi === 'areas') {
      if (!picked || keyOf(src) !== pickKey) return say('First pick the areas with «Pick areas…» (the selection changed).')
      if (!picked.length) return say('No area picked: press Tab and then Space on the area to machine.')
    }
    const typed = val('tname').trim(), cur = doc.selectedPaths[0]
    const def = makeToolpath(src, p, typed && typed !== cur?.name ? typed : undefined)
    if (!movesOf(def).length) return say(emptyReason(p, src))
    ed.setAreaPick(null)
    doc.checkpoint(); doc.addToolpath(def); doc.emit()
    say(`Toolpath created from ${src.length} vector${src.length === 1 ? '' : 's'}${deep(p)}`)
  }
  /** Why a toolpath came out empty, in words the user can act on. */
  function emptyReason(p: OpParams, src: Shape[]) {
    if (p.multi === 'areas') return 'No toolpath: the picked areas are too small for the tool (or none is picked).'
    if (p.kind !== 'drill' && src.length > 1 && p.multi === 'intersect') return 'No toolpath: the shapes do not intersect (or the tool is too wide). Try «Even/odd» or «Each shape on its own».'
    return 'No toolpath: ' + coreEmptyReason(src, p)
  }
  function update() {
    const defs = doc.selectedPaths; if (!defs.length) return
    const p = params(), bad = invalid(p); if (bad) return say(bad)
    const resrc = $<HTMLInputElement>('tpresrc').checked
    if (resrc && !doc.selection.length) return say('Select some vectors to recompute from them')
    // replace (never mutate) so the cached moves are recomputed
    const next = defs.map(d => ({ ...d, name: defs.length === 1 ? val('tname').trim() || defaultName(p) : d.name, params: p, source: resrc ? doc.selected.map(s => ({ ...s, pts: s.pts.map(q => ({ ...q })) })) : d.source }))
    if (p.multi === 'areas' && (!picked || next.some(d => keyOf(d.source) !== pickKey))) return say('Press «Pick areas…» to pick the areas of this toolpath.')
    if (next.some(d => !movesOf(d).length)) return say(emptyReason(p, next.find(d => !movesOf(d).length)!.source))
    ed.setAreaPick(null)
    doc.checkpoint()
    for (const d of next) doc.replaceToolpath(d)
    doc.emit(); say((defs.length === 1 ? 'Toolpath updated' : `${defs.length} toolpaths updated`) + deep(p))
  }
  function remove() {
    const ids = [...doc.tpSel]; if (!ids.length) return
    doc.checkpoint(); doc.removeToolpaths(ids); doc.emit(); say(ids.length === 1 ? 'Toolpath deleted' : `${ids.length} toolpaths deleted`)
  }
  function duplicate() {
    const defs = doc.selectedPaths; if (!defs.length) return
    doc.checkpoint()
    const copies = defs.map(d => makeToolpath(d.source, d.params, d.name + ' (copy)'))
    doc.toolpaths.push(...copies); doc.tpSel = copies.map(c => c.id); doc.emit()
  }
  function shift(dir: -1 | 1) {
    const ids = doc.toolpaths.map(t => t.id).filter(i => doc.tpSel.includes(i))
    if (!ids.length) return
    doc.checkpoint()
    for (const id of dir < 0 ? ids : [...ids].reverse()) doc.moveToolpath(id, dir)
    doc.emit()
  }
  function generateCode() {
    const defs = doc.selectedPaths.length ? doc.toolpaths.filter(t => doc.tpSel.includes(t.id)) : doc.toolpaths
    if (!defs.length) return say('Create at least one toolpath')
    const cfg = parseCon(postTexts[sel.value] ?? '')
    ext = cfg.extension || 'nc'
    const rt = toRuntime(defs, originOf(doc.page))
    const pause = $<HTMLInputElement>('tppause').checked, m = loadMachine()
    gcode = runPost(cfg, rt, { fileName: 'job', ...jobOf(defs, doc.page, m.parkZ ?? DEFAULT_PARK_Z), pause, dwell: m.dwell ?? DEFAULT_DWELL })
    $<HTMLTextAreaElement>('out').value = gcode
    const nt = new Set(rt.map(t => t.tool.number)).size, tc = toolChanges(cfg, rt, pause)
    const tcText = !tc.changes ? '' : tc.pauses ? ` · ${tc.pauses} ${tc.pauses === 1 ? 'pause' : 'pauses'} for tool change (M0)`
      : cfg.lists['TOOLCHANGE']?.length ? ` · ${tc.changes} tool changes` : ` · warning: this post cannot change tools, export the toolpaths one tool at a time`
    say(`G-code: ${defs.length} ${defs.length === 1 ? 'toolpath' : 'toolpaths'}, ${nt} ${nt === 1 ? 'tool' : 'tools'}, ${gcode.split(/\r?\n/).length - 1} lines${tcText}`)
  }

  // ---- simulation: the selected toolpaths (or all visible ones) in list order ----
  let sim: Sim | null = null, time = 0, playing = false, last = 0
  const bar = $<HTMLInputElement>('simbar'), play = $('simplay'), simInfo = $('siminfo')
  /** (Re)build the timeline; false when there is nothing to simulate. */
  function simBuild() {
    const defs = doc.toolpaths.filter(t => doc.tpSel.length ? doc.tpSel.includes(t.id) : t.visible)
    sim = defs.length ? simulate(simPaths(defs)) : null
    if (!sim) playing = false; else time = Math.min(time, sim.total)
    return !!sim
  }
  // 3D view: the block (page × thickness) carved up to the simulation time; replaces the 2D canvas while on
  let v3: View3D | null = null, carver: Carver | null = null, on3d = false
  function set3d(on: boolean) {
    if (on && !v3) { try { v3 = new View3D($<HTMLCanvasElement>('cv3')) } catch (e) { say((e as Error).message); on = false } }
    on3d = on; $('cv3').hidden = !on; $('cv').hidden = on; $('sim3d').setAttribute('aria-pressed', String(on)); $('sim3d').classList.toggle('on', on)
    if (!on) { carver = null; ed.render() }
  }
  function show3d() {
    if (!on3d || !sim || !v3) return
    if (carver?.sim !== sim) carver = new Carver(makeStock(doc.page.w, doc.page.h, doc.page.t), sim)   // toolpaths or page changed
    const at = carver.to(time)
    const sp = at && sim.paths[at.k]!
    v3.show(carver.st, sp ? { pos: at.pos, r: sp.diameter / 2, vTan: sp.vTan, ball: sp.ball, drill: sp.drill, flutes: sp.flutes, fluteLen: sp.fluteLen } : null)
  }
  // toolpaths and simulation show only on the Toolpaths tab; leaving it also goes back to the 2D drawing
  const tabBtns = document.querySelectorAll<HTMLButtonElement>('#tabs button[data-t]')
  const onTab = (t: string | undefined) => { ed.showPaths = t === 'paths'; if (on3d && !ed.showPaths) set3d(false); ed.render() }
  tabBtns.forEach(b => b.addEventListener('click', () => onTab(b.dataset.t)))
  onTab(document.querySelector<HTMLButtonElement>('#tabs button.on[data-t]')?.dataset.t)
  $('sim3d').addEventListener('click', () => {
    if (on3d) return set3d(false)
    if (!sim) { if (!simBuild()) return say('Create at least one toolpath'); time = sim!.total }   // nothing simulated yet: show the finished work
    set3d(true); simShow()
    if (on3d) say('3D view: drag to rotate, wheel to zoom, double click for the initial view; «3D» goes back to the drawing.')
  })
  function simShow() {
    ed.sim = sim ? { s: sim, time } : null; ed.render(); show3d()
    play.textContent = playing ? '❚❚ Pause' : '▶ Play'
    bar.value = String(sim && sim.total > 0 ? Math.round(time / sim.total * 1000) : 0)
    const at = sim && toolAt(sim, time)
    simInfo.textContent = sim ? `${fmt(time)} / ${fmt(sim.total)} · Z ${at ? at.pos.z.toFixed(2) : '–'}` : `Times estimated with rapids at ${feedUnit.text(RAPID_FEED)}.`
  }
  function tick(now: number) {
    if (!playing || !sim) return
    time = Math.min(sim.total, time + (now - last) / 60000 * num('simspeed')); last = now
    if (time >= sim.total) playing = false
    simShow(); if (playing) requestAnimationFrame(tick)
  }
  play.addEventListener('click', () => {
    if (playing) { playing = false; return simShow() }
    if (!sim && !simBuild()) return say('Create at least one toolpath')
    if (time >= sim!.total) time = 0   // replay from the start
    playing = true; last = performance.now(); simShow(); requestAnimationFrame(tick)
  })
  $('simstop').addEventListener('click', () => { playing = false; sim = null; time = 0; set3d(false); simShow() })
  bar.addEventListener('input', () => {
    if (!sim && !simBuild()) return say('Create at least one toolpath')
    time = sim!.total * +bar.value / 1000; simShow()
  })
  simShow()

  $('tpcreate').addEventListener('click', create)
  $('tpupdate').addEventListener('click', update)
  $('tpdel').addEventListener('click', remove)
  $('tpdup').addEventListener('click', duplicate)
  $('tpup').addEventListener('click', () => shift(-1))
  $('tpdown').addEventListener('click', () => shift(1))
  $('tpdl').addEventListener('click', generateCode)
  $('tppause').addEventListener('change', () => { if (gcode) generateCode() })
  // machine settings of the G-code (remembered with the machine profile, in this browser)
  const machineFields = [['tpdwell', 'dwell', DEFAULT_DWELL], ['tppark', 'parkZ', DEFAULT_PARK_Z]] as const
  machineChanged.push(() => { for (const [id, key, def] of machineFields) $<HTMLInputElement>(id).value = String(loadMachine()[key] ?? def) })
  for (const [id, key, def] of machineFields) {
    const el = $<HTMLInputElement>(id)
    el.value = String(loadMachine()[key] ?? def)
    el.addEventListener('change', () => {
      const v = parseFloat(el.value), m = loadMachine()
      if (v >= 0) saveMachine({ ...m, [key]: v }); else el.value = String(m[key] ?? def)
      if (gcode) generateCode()
    })
  }
  $('dl').addEventListener('click', () => {
    if (!gcode) generateCode()
    if (!gcode) return
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([gcode])); a.download = `job.${ext.trim() || 'nc'}`; a.click()
  })
  // a click on the list's empty space (not on a row) clears the toolpath selection
  list.addEventListener('click', e => { if (e.target === list && doc.tpSel.length) { doc.tpSel = []; anchor = -1; selectSources(); doc.emit() } })
  /** The vectors the selected toolpaths were made from (those still in the drawing) become the canvas selection. */
  function selectSources() {
    const want = new Set(doc.selectedPaths.flatMap(t => t.source.map(s => s.id)))
    doc.selection = doc.shapes.filter(s => want.has(s.id)).map(s => s.id)
  }
  list.addEventListener('keydown', e => {
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove() }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const i = doc.toolpaths.findIndex(t => t.id === doc.tpSel[doc.tpSel.length - 1]), j = Math.min(doc.toolpaths.length - 1, Math.max(0, i + (e.key === 'ArrowUp' ? -1 : 1)))
      if (doc.toolpaths[j]) { doc.tpSel = [doc.toolpaths[j]!.id]; anchor = j; doc.emit() }
    }
  })
  doc.onChange(render)
  render()
}
