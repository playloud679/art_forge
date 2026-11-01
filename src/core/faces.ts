// Docs: docs/modules/core/faces.md
import ClipperLib from 'clipper-lib'
import { fromC, toC } from './toolpath'
import type { Poly } from './types'

/** One area of the drawing: a region bounded by figure edges (outer contour first, then holes). `cover` = figures that contain it. */
export interface Face { paths: Poly[]; cover: number[] }

type CPath = { X: number; Y: number }[]
const { PolyType: PT, ClipType: CT, PolyFillType: FT } = ClipperLib

/** Connected pieces of a clipping result; islands inside holes come out as separate pieces. */
function pieces(subj: CPath[], clip: CPath[], type: number): CPath[][] {
  const c = new ClipperLib.Clipper()
  c.AddPaths(subj, PT.ptSubject, true)
  if (clip.length) c.AddPaths(clip, PT.ptClip, true)
  const tree = new ClipperLib.PolyTree()
  c.Execute(type, tree, FT.pftNonZero, FT.pftNonZero)
  const out: CPath[][] = []
  const walk = (node: any) => {
    const paths: CPath[] = [node.Contour()]
    for (const hole of node.Childs()) { paths.push(hole.Contour()); for (const island of hole.Childs()) walk(island) }
    out.push(paths)
  }
  for (const n of tree.Childs()) walk(n)
  return out
}

function minus(a: CPath[], b: CPath[]): CPath[] {
  const c = new ClipperLib.Clipper()
  c.AddPaths(a, PT.ptSubject, true); c.AddPaths(b, PT.ptClip, true)
  const sol: CPath[] = []
  c.Execute(CT.ctDifference, sol, FT.pftNonZero, FT.pftNonZero)
  return sol
}

/**
 * Split the plane into the areas formed by all the figures together, like the profiles of a sketch: overlapping figures
 * give one area for each overlap and each leftover part. Sorted left to right, so Tab walks through them in a stable order.
 */
export function computeFaces(polys: Poly[]): Face[] {
  let faces: { paths: CPath[]; cover: number[] }[] = []
  polys.forEach((poly, idx) => {
    const P: CPath[] = [toC(poly)], next: typeof faces = []
    let rest: CPath[] = P
    for (const f of faces) {
      for (const paths of pieces(f.paths, P, CT.ctIntersection)) next.push({ paths, cover: [...f.cover, idx] })
      for (const paths of pieces(f.paths, P, CT.ctDifference)) next.push({ paths, cover: f.cover })
      rest = minus(rest, f.paths)
    }
    for (const paths of pieces(rest, [], CT.ctUnion)) next.push({ paths, cover: [idx] })
    faces = next
  })
  const keep = faces.filter(f => Math.abs(ClipperLib.Clipper.Area(f.paths[0]!)) / 1e6 > 0.01)   // drop slivers under 0.01 mm²
  const out: Face[] = keep.map(f => ({ paths: f.paths.map(fromC), cover: f.cover }))
  const c = (f: Face) => { const xs = f.paths[0]!.map(p => p.x), ys = f.paths[0]!.map(p => p.y); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] as const }
  return out.sort((a, b) => { const [ax, ay] = c(a), [bx, by] = c(b); return Math.abs(ax - bx) > 1e-6 ? ax - bx : ay - by })
}

/** The "area between the figures" choice: areas covered by an odd number of figures (even-odd). */
export const defaultAreas = (faces: Face[]) => faces.map((f, i) => (f.cover.length % 2 === 1 ? i : -1)).filter(i => i >= 0)

/** Is the point inside this area (inside the outer contour and outside every hole)? */
export function inFace(p: { x: number; y: number }, f: Face): boolean {
  const inside = (poly: Poly) => {
    let r = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i]!, b = poly[j]!
      if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) r = !r
    }
    return r
  }
  return inside(f.paths[0]!) && !f.paths.slice(1).some(inside)
}
