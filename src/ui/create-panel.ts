// Docs: docs/modules/ui/create-panel.md
import * as C from '../core/create'
import type { Doc } from '../core/doc'
import { mk, rotate } from '../core/ops'
import * as D from '../core/dims'
import type { Pt, Shape } from '../core/types'
import type { Editor, OpHit, OpTool, PlaceStep, Tool } from './editor'

type V = Record<string, number | boolean | string>
interface Field {
  id: string
  label: string | ((v: V) => string)
  kind?: 'num' | 'check' | 'select' | 'radio'
  unit?: string
  value: number | boolean | string | ((d: Doc) => number)
  options?: [string, string][]
  step?: number
  show?: (v: V) => boolean
}
interface Ctx { doc: Doc; ed: Editor; pts: Pt[] }
interface Result { shapes: Shape[]; mode: 'add' | 'replace'; note?: string; dims?: D.Dim[] }
interface Kind { id: string; label: string; title: string; help: string; group: 'forme' | 'selezione'; fields: Field[]; adds?: boolean; build: (v: V, c: Ctx) => Result | string }

const cx = (d: Doc) => d.page.w / 2, cy = (d: Doc) => d.page.h / 2
const n = (v: V, k: string) => Number(v[k])
const add = (...shapes: (Shape | null)[]): Result => ({ shapes: shapes.filter((s): s is Shape => !!s), mode: 'add' })
const needSel = (c: Ctx) => (c.doc.selected.length ? null : 'Seleziona almeno un vettore')

const KINDS: Kind[] = [
  { id: 'rect', label: 'Rettangolo / quadrato', title: 'Creazione rettangolo', help: 'Crea quadrati e rettangoli. Imposta le dimensioni, il raggio degli angoli (anche invertiti), il punto centrale e l’angolo; Anteprima mostra la forma tratteggiata e Crea la inserisce nel disegno.', group: 'forme', fields: [
    { id: 'type', label: 'Quadrato o rettangolo', kind: 'radio', value: 'rect', options: [['rect', 'Rettangolo'], ['square', 'Quadrato']] },
    { id: 'w', label: v => (v.type === 'square' ? 'Lato' : 'Larghezza'), value: 60 },
    { id: 'h', label: 'Altezza', value: 40, show: v => v.type !== 'square' },
    { id: 'radius', label: 'Raggio angoli', value: 0 },
    { id: 'invert', label: 'Angoli invertiti', kind: 'check', value: false },
    { id: 'cx', label: 'Centro X', value: cx }, { id: 'cy', label: 'Centro Y', value: cy },
    { id: 'ang', label: 'Angolo', value: 0 },
  ], build: v => {
    const w = n(v, 'w'), h = v.type === 'square' ? w : n(v, 'h')
    if (!(w > 0 && h > 0)) return 'Larghezza e altezza devono essere positive'
    // ArtCAM defines the rectangle by its centre and rotates it about that point.
    const c = { x: n(v, 'cx'), y: n(v, 'cy') }, a = n(v, 'ang'), corner = { x: c.x - w / 2, y: c.y - h / 2 }
    const st = a ? rotate([mk([corner], false)], c, (a * Math.PI) / 180)[0]!.pts[0]! : corner
    return { ...add(C.rectangle({ x: st.x, y: st.y, w, h, radius: n(v, 'radius'), invert: !!v.invert, angle: a })), dims: D.rectDims(st.x, st.y, w, h, n(v, 'radius'), a) }
  } },
  { id: 'circle', label: 'Cerchio', title: 'Creazione cerchio', help: 'Definisci il centro e il raggio (o il diametro). Crea inserisce il cerchio mostrato dalla linea tratteggiata.', group: 'forme', fields: [
    { id: 'cx', label: 'Centro X', value: cx }, { id: 'cy', label: 'Centro Y', value: cy },
    { id: 'mode', label: 'Misura', kind: 'select', value: 'r', options: [['r', 'Raggio'], ['d', 'Diametro']] },
    { id: 'size', label: 'Valore', value: 20 },
  ], build: v => {
    const r = v.mode === 'd' ? n(v, 'size') / 2 : n(v, 'size')
    return r > 0 ? { ...add(C.circle({ x: n(v, 'cx'), y: n(v, 'cy') }, r)), dims: D.circleDims({ x: n(v, 'cx'), y: n(v, 'cy') }, r) } : 'La dimensione deve essere positiva'
  } },
  { id: 'ellipse', label: 'Ellisse', title: 'Creazione ellisse', help: 'Imposta centro, larghezza, altezza e angolo dell’ellisse.', group: 'forme', fields: [
    { id: 'cx', label: 'Centro X', value: cx }, { id: 'cy', label: 'Centro Y', value: cy },
    { id: 'w', label: 'Larghezza', value: 60 }, { id: 'h', label: 'Altezza', value: 30 }, { id: 'ang', label: 'Angolo', value: 0 },
  ], build: v => (n(v, 'w') > 0 && n(v, 'h') > 0 ? { ...add(C.ellipse({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'w'), n(v, 'h'), n(v, 'ang'))), dims: D.ellipseDims({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'w'), n(v, 'h'), n(v, 'ang')) } : 'Larghezza e altezza devono essere positive') },
  { id: 'polygon', label: 'Poligono', title: 'Creazione poligono', help: 'Numero di lati (minimo 3), raggio, centro e angolo. Con angolo 0 un vertice punta verso l’alto.', group: 'forme', fields: [
    { id: 'cx', label: 'Centro X', value: cx }, { id: 'cy', label: 'Centro Y', value: cy },
    { id: 'r', label: 'Raggio', value: 25 }, { id: 'sides', label: 'N. lati', value: 6, step: 1 }, { id: 'ang', label: 'Angolo', value: 0 },
  ], build: v => (n(v, 'sides') >= 3 && n(v, 'r') > 0 ? { ...add(C.polygon({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'r'), Math.round(n(v, 'sides')), n(v, 'ang'))), dims: D.polygonDims({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'r'), Math.round(n(v, 'sides')), n(v, 'ang')) } : 'Servono almeno 3 lati e raggio positivo') },
  { id: 'star', label: 'Stella', title: 'Creazione stella', help: 'Numero di punte (minimo 3), raggio esterno e interno, centro e angolo.', group: 'forme', fields: [
    { id: 'cx', label: 'Centro X', value: cx }, { id: 'cy', label: 'Centro Y', value: cy },
    { id: 'ro', label: 'Raggio esterno', value: 30 }, { id: 'ri', label: 'Raggio interno', value: 13 },
    { id: 'pts', label: 'N. punte', value: 5, step: 1 }, { id: 'ang', label: 'Angolo', value: 0 },
  ], build: v => (n(v, 'pts') >= 3 && n(v, 'ro') > 0 && n(v, 'ri') > 0 ? { ...add(C.star({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'ro'), n(v, 'ri'), Math.round(n(v, 'pts')), n(v, 'ang'))), dims: D.starDims({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'ro'), n(v, 'ri'), Math.round(n(v, 'pts')), n(v, 'ang')) } : 'Servono almeno 3 punte e raggi positivi') },
  { id: 'arc', label: 'Arco', title: 'Creazione arco', help: 'Arco «centro - inizio - fine»: il raggio deriva dal punto iniziale. Arco «inizio - fine - punto sull’arco»: passa per i tre punti.', group: 'forme', fields: [
    { id: 'type', label: 'Tipo', kind: 'select', value: 'swept', options: [['swept', 'Centro - Inizio - Fine'], ['fitted', 'Inizio - Fine - Punto sull’arco']] },
    { id: 'cx', label: 'Centro X', value: cx, show: v => v.type === 'swept' }, { id: 'cy', label: 'Centro Y', value: cy, show: v => v.type === 'swept' },
    { id: 'sx', label: 'Inizio X', value: d => cx(d) + 25 }, { id: 'sy', label: 'Inizio Y', value: cy },
    { id: 'ex', label: 'Fine X', value: cx }, { id: 'ey', label: 'Fine Y', value: d => cy(d) + 25 },
    { id: 'mx', label: 'Punto X', value: d => cx(d) + 17.7, show: v => v.type === 'fitted' }, { id: 'my', label: 'Punto Y', value: d => cy(d) + 17.7, show: v => v.type === 'fitted' },
    { id: 'cw', label: 'Orario', kind: 'check', value: false, show: v => v.type === 'swept' },
  ], build: v => {
    const r = v.type === 'swept'
      ? C.arcSwept({ x: n(v, 'cx'), y: n(v, 'cy') }, { x: n(v, 'sx'), y: n(v, 'sy') }, { x: n(v, 'ex'), y: n(v, 'ey') }, !!v.cw)
      : C.arcFitted({ x: n(v, 'sx'), y: n(v, 'sy') }, { x: n(v, 'ex'), y: n(v, 'ey') }, { x: n(v, 'mx'), y: n(v, 'my') })
    if (!r) return v.type === 'swept' ? 'Il punto iniziale coincide col centro' : 'I tre punti sono allineati: non esiste un arco'
    return { ...add(r.shape), note: `Raggio ${r.radius.toFixed(3)} · angolo ${Math.abs(r.sweepDeg).toFixed(2)}°`, dims: D.arcDims(r.centre, { x: n(v, 'sx'), y: n(v, 'sy') }, r.radius, r.sweepDeg) }
  } },
  { id: 'polyline', label: 'Polilinea (punto per punto)', title: 'Creazione polilinea', help: 'Scrivi il punto successivo come coordinate, angolo più lunghezza o incrementi, poi premi Aggiungi punto. Crea termina la linea.', group: 'forme', adds: true, fields: [
    { id: 'mode', label: 'Prossimo punto', kind: 'select', value: 'abs', options: [['abs', 'Coordinate X, Y'], ['polar', 'Angolo + lunghezza'], ['delta', 'Incrementi ΔX, ΔY']] },
    { id: 'a', label: v => (v.mode === 'polar' ? 'Angolo' : v.mode === 'delta' ? 'ΔX' : 'X'), value: 0 },
    { id: 'b', label: v => (v.mode === 'polar' ? 'Lunghezza' : v.mode === 'delta' ? 'ΔY' : 'Y'), value: 0 },
    { id: 'closed', label: 'Chiudi la forma', kind: 'check', value: false },
  ], build: (v, c) => (c.pts.length >= 2 ? { ...add(C.polylineShape(c.pts, !!v.closed && c.pts.length > 2)), note: `${c.pts.length} punti`, dims: D.polylineDims(c.pts) } : 'Aggiungi almeno 2 punti') },

  { id: 'fillet', label: 'Raccordo (fillet)', title: 'Raccordo', help: 'Arrotonda gli spigoli dei vettori selezionati con il raggio indicato. Gli spigoli troppo corti per il raggio vengono saltati.', group: 'selezione', fields: [
    { id: 'r', label: 'Raggio', value: 5 },
    { id: 'node', label: 'Solo il nodo scelto (strumento nodi)', kind: 'check', value: false },
  ], build: (v, c) => {
    const e = needSel(c); if (e) return e
    if (n(v, 'r') <= 0) return 'Il raggio deve essere positivo'
    const node = c.ed.getSelNode()
    let skipped = 0, done = 0
    const shapes = c.doc.selected.map(s => {
      const only = v.node && node && node.sid === s.id ? [node.idx] : v.node ? [] : undefined
      const r = C.fillet(s, n(v, 'r'), only); skipped += r.skipped; done += r.shape.pts.length !== s.pts.length ? 1 : 0
      return r.shape
    })
    return { shapes, mode: 'replace', note: skipped ? `${skipped} angoli saltati: raggio troppo grande per gli spigoli` : done ? undefined : 'Nessun angolo da raccordare' }
  } },
  { id: 'chamfer', label: 'Smusso (chamfer)', title: 'Smusso', help: 'Taglia gli spigoli dei vettori selezionati con un segmento retto: una distanza lungo ciascun lato (con la seconda a zero le due sono uguali). Gli spigoli troppo corti vengono saltati.', group: 'selezione', fields: [
    { id: 'd1', label: 'Distanza', value: 5 },
    { id: 'd2', label: 'Seconda distanza (0 = uguale)', value: 0 },
    { id: 'node', label: 'Solo il nodo scelto (strumento nodi)', kind: 'check', value: false },
  ], build: (v, c) => {
    const e = needSel(c); if (e) return e
    if (n(v, 'd1') <= 0 || n(v, 'd2') < 0) return 'Le distanze devono essere positive'
    const d2 = n(v, 'd2') || n(v, 'd1'), node = c.ed.getSelNode()
    let skipped = 0, done = 0
    const shapes = c.doc.selected.map(s => {
      const only = v.node && node && node.sid === s.id ? [node.idx] : v.node ? [] : undefined
      const r = C.chamfer(s, n(v, 'd1'), d2, only); skipped += r.skipped; done += r.shape.pts.length !== s.pts.length ? 1 : 0
      return r.shape
    })
    return { shapes, mode: 'replace', note: skipped ? `${skipped} angoli saltati: distanza troppo grande per gli spigoli` : done ? undefined : 'Nessun angolo da smussare' }
  } },
  { id: 'offset', label: 'Offset vettori', title: 'Offset vettori', help: 'Crea nuovi vettori a una distanza data da quelli selezionati: verso l’interno, l’esterno o entrambi i lati, con angoli raggiati, smussati o vivi.', group: 'selezione', fields: [
    { id: 'd', label: 'Distanza', value: 3 },
    { id: 'dir', label: 'Direzione', kind: 'select', value: 'side', options: [['side', 'Dal lato del clic'], ['in', 'Interna'], ['out', 'Esterna'], ['both', 'Entrambi i lati (cresta)']] },
    { id: 'corner', label: 'Angoli', kind: 'select', value: 'round', options: [['round', 'Raggiati'], ['chamfer', 'Smussati'], ['sharp', 'Vivi']] },
    { id: 'max', label: 'Max distanza vivo', value: 10, show: v => v.corner === 'sharp' },
  ], build: (v, c) => {
    const e = needSel(c); if (e) return e
    if (n(v, 'd') <= 0) return 'La distanza deve essere positiva'
    const out = C.offsetVectors(c.doc.selected, n(v, 'd'), (v.dir === 'side' ? 'out' : v.dir) as C.OffsetDir, v.corner as C.OffsetCorner, n(v, 'max'))   // 'side' only means something when clicking a figure
    return out.length ? { ...add(...out), note: c.doc.selected.some(s => !s.closed) ? 'I vettori aperti producono un contorno su entrambi i lati' : undefined } : 'Offset vuoto: distanza troppo grande'
  } },
  { id: 'border', label: 'Crea bordo', title: 'Crea bordo', help: 'Crea un rettangolo attorno al riquadro della selezione, con il gap indicato in X e Y.', group: 'selezione', fields: [
    { id: 'gx', label: 'Gap in X', value: 5 }, { id: 'gy', label: 'Gap in Y', value: 5 },
  ], build: (v, c) => (needSel(c) ?? (() => { const b = C.createBorder(c.doc.selected, n(v, 'gx'), n(v, 'gy')); return { ...add(b), dims: b ? D.bboxDims([b]) : [] } })()) },
  { id: 'toshapes', label: 'Converti in forme', title: 'Converti in forme', help: 'Converte i vettori selezionati in cerchi o rettangoli, con le dimensioni dell’originale o quelle indicate.', group: 'selezione', fields: [
    { id: 'to', label: 'In', kind: 'select', value: 'circles', options: [['circles', 'Cerchi'], ['rects', 'Rettangoli']] },
    { id: 'from', label: 'Dimensioni', kind: 'select', value: 'orig', options: [['orig', 'Dall’originale'], ['spec', 'Specificate']] },
    { id: 'dia', label: 'Diametro', value: 10, show: v => v.to === 'circles' && v.from === 'spec' },
    { id: 'w', label: 'Larghezza', value: 10, show: v => v.to === 'rects' && v.from === 'spec' },
    { id: 'h', label: 'Altezza', value: 10, show: v => v.to === 'rects' && v.from === 'spec' },
  ], build: (v, c) => {
    const e = needSel(c); if (e) return e
    const spec = v.from === 'spec'
    const shapes = v.to === 'circles' ? C.toCircles(c.doc.selected, spec ? n(v, 'dia') : undefined) : C.toRectangles(c.doc.selected, spec ? n(v, 'w') : undefined, spec ? n(v, 'h') : undefined)
    return { shapes, mode: 'replace' }
  } },
]

for (const k of KINDS) for (const f of k.fields) {
  if (f.kind === undefined && !f.unit) f.unit = f.id === 'ang' ? '°' : ['sides', 'pts', 'a', 'b'].includes(f.id) ? undefined : 'mm'
}

/** "Crea oggetto 2D" panel: parameter form → dashed preview → Create / Close, as in ArtCAM's Geometry sidebar. */
export function mountCreatePanel(doc: Doc, ed: Editor) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const sel = $<HTMLSelectElement>('ckind'), box = $('cfields'), msg = $('cmsg'), addRow = $('cadd')
  const store: Record<string, V> = {}
  const pts: Pt[] = []
  /** Shapes defined by a centre: they are inserted where the user clicks, never at an arbitrary default position. */
  const POS_KINDS = new Set(['rect', 'circle', 'ellipse', 'polygon', 'star'])
  let positioned = false
  let kind = KINDS[0]!, previewOn = false   // nothing is previewed until a drawing tool or Anteprima asks for it

  for (const g of [['forme', 'Forme'], ['selezione', 'Su vettori selezionati']] as const) {
    const og = document.createElement('optgroup'); og.label = g[1]
    for (const k of KINDS.filter(k => k.group === g[0])) { const o = document.createElement('option'); o.value = k.id; o.textContent = k.label; og.append(o) }
    sel.append(og)
  }
  const values = (): V => (store[kind.id] ??= Object.fromEntries(kind.fields.map(f => [f.id, typeof f.value === 'function' ? f.value(doc) : f.value])))

  // Mouse drawing uses this panel's settings (sides, star points and radii, corner radius): one place to set them.
  const fieldOf = (k: string, f: string): number => {
    const v = store[k]?.[f]; if (v !== undefined) return Number(v)
    const d = KINDS.find(x => x.id === k)!.fields.find(x => x.id === f)!.value
    return Number(typeof d === 'function' ? d(doc) : d)
  }
  function syncMouse() {
    ed.polySides = Math.max(3, Math.round(fieldOf('polygon', 'sides')))
    ed.starPoints = Math.max(3, Math.round(fieldOf('star', 'pts')))
    const ro = fieldOf('star', 'ro'), ri = fieldOf('star', 'ri')
    ed.starRatio = ro > 0 && ri > 0 ? Math.min(0.95, Math.max(0.05, ri / ro)) : 0.45
    ed.cornerRadius = fieldOf('rect', 'radius')
  }
  syncMouse()

  function build() {
    const v = values()
    box.replaceChildren()
    for (const f of kind.fields) {
      if (f.show && !f.show(v)) continue
      const l = document.createElement('label')
      const text = typeof f.label === 'function' ? f.label(v) : f.label
      if (f.kind === 'radio') {
        const wrap = document.createElement('div'); wrap.append(text)
        const grp = document.createElement('div'); grp.className = 'rad'
        for (const [val, t] of f.options!) {
          const rl = document.createElement('label'), ri = document.createElement('input')
          ri.type = 'radio'; ri.name = 'r_' + kind.id + f.id; ri.checked = v[f.id] === val
          ri.addEventListener('change', () => { v[f.id] = val; previewOn = true; build(); refresh() })
          rl.append(ri, t); grp.append(rl)
        }
        wrap.append(grp); box.append(wrap); continue
      }
      l.append(text)
      if (f.unit) l.classList.add('u')
      let inp: HTMLInputElement | HTMLSelectElement
      if (f.kind === 'select') {
        inp = document.createElement('select')
        for (const [val, text] of f.options!) { const o = document.createElement('option'); o.value = val; o.textContent = text; inp.append(o) }
        inp.value = String(v[f.id])
      } else if (f.kind === 'check') {
        inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!v[f.id]; l.prepend(inp)
      } else {
        inp = document.createElement('input'); inp.type = 'number'; inp.step = String(f.step ?? 'any'); inp.value = String(+Number(v[f.id]).toFixed(4)); inp.dataset.f = f.id
      }
      inp.addEventListener('input', () => {
        v[f.id] = f.kind === 'check' ? (inp as HTMLInputElement).checked : f.kind === 'select' ? inp.value : parseFloat(inp.value) || 0
        previewOn = true
        if (f.id === 'cx' || f.id === 'cy') positioned = true   // typing the centre is an explicit position too
        if (f.kind === 'select' || f.kind === 'check') build()   // labels / visible fields may change
        syncMouse(); refresh()
      })
      inp.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); create() } })
      if (f.kind !== 'check') l.append(inp)
      if (f.unit && f.kind === undefined) { const u = document.createElement('span'); u.textContent = f.unit === '°' ? 'gradi' : f.unit; l.append(u) }
      box.append(l)
    }
    addRow.style.display = kind.adds ? '' : 'none'
  }

  const title = $('ctitle'), help = $('chelp')
  $('chelpbar').addEventListener('click', () => { help.hidden = !help.hidden })
  function head() { title.textContent = kind.title; help.textContent = kind.help }

  function result(): Result | string { return kind.build(values(), { doc, ed, pts }) }

  function refresh() {
    if (!previewOn) { ed.preview = []; ed.previewDims = []; msg.textContent = ''; ed.render(); return }
    const r = result()
    if (typeof r === 'string') { ed.preview = []; ed.previewDims = []; msg.textContent = r }
    else { ed.preview = r.shapes; ed.previewDims = r.dims ?? []; msg.textContent = r.note ?? '' }
    ed.render()
  }

  function create() {
    if (POS_KINDS.has(kind.id) && !positioned) { msg.textContent = 'Clicca sul disegno per scegliere dove inserirlo (oppure scrivi il centro).'; return }
    const r = result()
    if (typeof r === 'string') { msg.textContent = r; return }
    doc.checkpoint()
    if (r.mode === 'add') doc.add(r.shapes); else doc.replaceSelected(r.shapes)
    ed.setCreated(r.shapes, r.dims ?? [])
    if (kind.adds) { pts.length = 0 }
    if (kind.group === 'selezione' || kind.adds) previewOn = false
    ed.preview = []; ed.previewDims = []
    doc.emit()
    msg.textContent = r.note ?? 'Creato'
  }
  function close() { previewOn = false; pts.length = 0; ed.preview = []; ed.previewDims = []; msg.textContent = ''; ed.render() }

  sel.addEventListener('change', () => { kind = KINDS.find(k => k.id === sel.value)!; pts.length = 0; positioned = false; previewOn = true; head(); build(); refresh() })
  $('cprev').addEventListener('click', () => { previewOn = true; refresh() })
  $('ccreate').addEventListener('click', create)
  $('cclose').addEventListener('click', close)
  $('cpush').addEventListener('click', () => {
    const v = values(), prev = pts[pts.length - 1] ?? { x: 0, y: 0 }
    pts.push(C.nextPoint(prev, v.mode as 'abs' | 'polar' | 'delta', n(v, 'a'), n(v, 'b')))
    previewOn = true; refresh()
  })
  $('cpop').addEventListener('click', () => { pts.pop(); refresh() })
  doc.onChange(() => { if (previewOn && kind.group === 'selezione') refresh() })

  /** Drawing tool → the form it creates (the centre rectangle uses the same centre-based form). */
  const OP_TOOLS = new Set<Tool>(['fillet', 'chamfer', 'offset'])
  const TOOL_KIND: Partial<Record<Tool, string>> = { fillet: 'fillet', chamfer: 'chamfer', offset: 'offset', rect: 'rect', rectc: 'rect', circle: 'circle', ellipse: 'ellipse', polygon: 'polygon', star: 'star', arc: 'arc', polyline: 'polyline' }

  /**
   * Called when the user picks a tool icon: the panel switches to that shape and shows its preview, so Crea acts on it.
   * Selection / node tools clear the preview instead of leaving a stale shape on the page.
   */
  function forTool(t: Tool) {
    const id = TOOL_KIND[t]
    if (!id) { previewOn = false; refresh(); return }
    document.querySelector<HTMLElement>('#tabs [data-t=assist]')?.click()   // make sure the panel is on screen
    ;($('csec') as HTMLDetailsElement).open = true
    kind = KINDS.find(k => k.id === id)!; sel.value = id
    pts.length = 0; positioned = false; previewOn = false; head(); build(); refresh()   // no ghost shape until the position is clicked
    if (POS_KINDS.has(id)) msg.textContent = 'Clicca sul disegno per inserirlo in quel punto.'
    if (t === 'fillet') msg.textContent = 'Clicca uno spigolo per raccordarlo con il raggio indicato.'
    if (t === 'chamfer') msg.textContent = 'Clicca uno spigolo per smussarlo con le distanze indicate.'
    if (t === 'offset') msg.textContent = 'Clicca una figura: dentro per l’offset interno, fuori (vicino al bordo) per quello esterno.'
  }

  const syncPos = (v: V) => {
    for (const id of ['cx', 'cy']) { const el = box.querySelector<HTMLInputElement>(`[data-f=${id}]`); if (el) el.value = String(+Number(v[id]).toFixed(4)) }
  }
  /**
   * The cursor is over the page before the insertion click: nothing is previewed, only the crosshair cursor shows
   * where it will land. The shape appears once the position is fixed and its measures are being given.
   */
  function hover(_p: Pt | null) {
    if (!POS_KINDS.has(kind.id)) return
    if (ed.preview.length || ed.previewDims.length) { ed.preview = []; ed.previewDims = []; ed.render() }
  }
  /** The measures to ask for after the insertion click, in order; the angle comes last, only for shapes that have one. */
  function plan(): PlaceStep[] {
    const v = values()
    const W: PlaceStep = { field: 'w', label: 'L', unit: 'mm', name: 'larghezza', measure: 'dx2' }
    const H: PlaceStep = { field: 'h', label: 'A', unit: 'mm', name: 'altezza', measure: 'dy2' }
    const ANG: PlaceStep = { field: 'ang', label: '∠', unit: '°', name: 'angolo', measure: 'angle' }
    switch (kind.id) {
      case 'rect': return v.type === 'square' ? [{ ...W, name: 'lato' }, ANG] : [W, H, ANG]
      case 'ellipse': return [W, H, ANG]
      case 'circle': return [{ field: 'size', label: v.mode === 'd' ? 'Ø' : 'R', unit: 'mm', name: v.mode === 'd' ? 'diametro' : 'raggio', measure: 'dist', scale: v.mode === 'd' ? 2 : 1 }]
      case 'polygon': return [{ field: 'r', label: 'R', unit: 'mm', name: 'raggio', measure: 'dist' }, { ...ANG, measure: 'angleUp' }]
      case 'star': return [{ field: 'ro', label: 'Re', unit: 'mm', name: 'raggio esterno', measure: 'dist' }, { field: 'ri', label: 'Ri', unit: 'mm', name: 'raggio interno', measure: 'dist' }, { ...ANG, measure: 'angleUp' }]
      default: return []
    }
  }
  /** Fill panel fields as the user fixes them with clicks; the preview follows. */
  function set(vals: Record<string, number>) {
    const v = values()
    for (const [id, x] of Object.entries(vals)) { v[id] = x; if (id === 'cx' || id === 'cy') positioned = true }
    for (const id of Object.keys(vals)) { const el = box.querySelector<HTMLInputElement>(`[data-f=${id}]`); if (el) el.value = String(+Number(v[id]).toFixed(4)) }
    previewOn = true; refresh()
  }

  // ---- click-to-edit tools: what the cursor is over → preview, click → apply ----
  type OpOutcome = { replace?: Shape; add?: Shape[]; done: string } | string
  function opOutcome(t: OpTool, hit: OpHit): OpOutcome {
    const s = doc.shapes.find(x => x.id === hit.shapeId); if (!s) return 'Figura non trovata'
    const v = values()
    if (t === 'offset') {
      if (n(v, 'd') <= 0) return 'La distanza deve essere positiva'
      const dir = (v.dir === 'side' ? hit.side ?? 'out' : v.dir) as C.OffsetDir
      const out = C.offsetVectors([s], n(v, 'd'), dir, v.corner as C.OffsetCorner, n(v, 'max'))
      return out.length ? { add: out, done: out.length === 1 ? 'Offset creato' : `${out.length} contorni creati` } : 'Offset vuoto: distanza troppo grande'
    }
    if (hit.node === undefined) return 'Clicca su uno spigolo'
    if (t === 'fillet') {
      if (n(v, 'r') <= 0) return 'Il raggio deve essere positivo'
      const r = C.fillet(s, n(v, 'r'), [hit.node])
      return r.shape.pts.length !== s.pts.length ? { replace: r.shape, done: 'Spigolo raccordato' } : r.skipped ? 'Raggio troppo grande per questo spigolo' : 'Qui non c’è uno spigolo da raccordare'
    }
    if (n(v, 'd1') <= 0 || n(v, 'd2') < 0) return 'Le distanze devono essere positive'
    const r = C.chamfer(s, n(v, 'd1'), n(v, 'd2') || n(v, 'd1'), [hit.node])
    return r.shape.pts.length !== s.pts.length ? { replace: r.shape, done: 'Spigolo smussato' } : r.skipped ? 'Distanza troppo grande per questo spigolo' : 'Qui non c’è uno spigolo da smussare'
  }
  function opPreview(t: OpTool, hit: OpHit | null) {
    if (!hit) { ed.preview = []; ed.previewDims = []; ed.render(); return }
    const r = opOutcome(t, hit)
    if (typeof r === 'string') { ed.preview = []; msg.textContent = r } else { ed.preview = r.replace ? [r.replace] : r.add ?? []; msg.textContent = '' }
    ed.previewDims = []
  }
  function opApply(t: OpTool, hit: OpHit) {
    const r = opOutcome(t, hit)
    if (typeof r === 'string') { msg.textContent = r; return }
    doc.checkpoint()
    if (r.replace) { doc.shapes = doc.shapes.map(x => (x.id === r.replace!.id ? r.replace! : x)); doc.selection = [r.replace.id] } else doc.add(r.add!)
    ed.preview = []; ed.previewDims = []
    doc.emit(); msg.textContent = r.done
  }

  head(); build(); refresh()
  return { forTool, hover, plan, set, commit: create, opPreview, opApply }
}
