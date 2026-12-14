// Docs: docs/modules/core/types.md
export interface Pt { x: number; y: number }
/** Where the machine zero is in X/Y: a corner of the page (b/t = bottom/top, l/r = left/right) or its centre. */
export type OriginXY = 'bl' | 'br' | 'tl' | 'tr' | 'c'
/**
 * Work area in mm: width, height and material thickness (t, along Z). Inside ArtForge the top of the material is Z 0 and
 * the page's bottom-left corner is X/Y 0; `xy` and `z0` only move the zero of the exported G-code (absent = 'bl', 'top').
 */
/** `mat`: the material (an id of `core/tools` MATERIALS), used to compute cutting data. */
export interface Page { w: number; h: number; t: number; xy?: OriginXY; z0?: 'top' | 'bottom'; mat?: string }
export type Poly = Pt[]

export interface Shape { id: number; pts: Poly; closed: boolean; color?: string }

export type MoveKind = 'rapid' | 'feed' | 'plunge'
export interface Move { kind: MoveKind; x: number; y: number; z: number }

/** Tool shapes: flat end mill, ball nose, V bit, drill. */
export type ToolShape = 'flat' | 'ball' | 'vbit' | 'drill'
/** A cutting tool; `shape` (flat when absent), `flutes` and the V bit's included `angle` come from the library (0.12.0). */
/** `fluteLen`: cutting length in mm (absent = `core/tools.fluteLength` default). */
export interface Tool { name: string; diameter: number; spindle: number; feed: number; plunge: number; number?: number; shape?: ToolShape; flutes?: number; angle?: number; fluteLen?: number }

export interface Toolpath { name: string; tool: Tool; moves: Move[] }

export type OpKind = 'profile-out' | 'profile-in' | 'profile-on' | 'pocket' | 'drill' | 'vcarve'
/** How several selected closed figures combine into the area to machine. 'auto' = the area between the figures (outer minus inner) when one lies inside another; otherwise each figure on its own (a pocket also treats overlaps as even-odd). */
export type MultiMode = 'auto' | 'separate' | 'intersect' | 'union' | 'evenodd' | 'areas'
export interface OpParams {
  kind: OpKind
  tool: Tool
  depth: number      // final depth, positive number below the surface
  passDepth: number
  safeZ: number
  stepover: number   // fraction of tool diameter, pocket only
  multi?: MultiMode
  /** With multi = 'areas': indices (in computeFaces order) of the areas the user chose to machine. */
  areas?: number[]
  /** Ramp entry (profiles and pockets, closed contours): length in mm along the contour over which the tool descends to each pass. 0 or absent = vertical plunge (new toolpaths get `defaultRamp` unless the user sets 0). */
  ramp?: number
  /** Holding tabs (profiles only): count per contour, evenly spaced; 0 or absent = none. */
  tabs?: number
  /** Width in mm of the material bridge left by each tab (the tool lifts over width + diameter). */
  tabWidth?: number
  /** Height in mm of the tabs above the final depth (the bottom of the part, overcut excluded); only passes deeper than the tab top lift over them. */
  tabHeight?: number
  /** Profiles: mm cut below `depth` into the spoilboard, so a through cut leaves no skin; tabs stay `tabHeight` above `depth`. 0 or absent = none. */
  overcut?: number
  /** Cutting direction for a spindle turning clockwise: climb (default) keeps the wall on the right of the travel, conventional on the left. Profiles on the line follow the drawing. */
  dir?: 'climb' | 'conv'
  /** Side allowance in mm (profiles out/in and pockets): roughing stays this far from the wall, then one finishing lap at full depth cuts it. */
  allowance?: number
  /** Direction of the finishing lap(s), when different from the roughing one (e.g. climb roughing, conventional finish on a router with play). */
  finishDir?: 'climb' | 'conv'
  /** One more lap at full depth on the finished contour (spring pass): it removes what the tool's bending left. */
  springPass?: boolean
  /** V-carve: included angle of the V bit in degrees (60 by default); `depth` is the maximum depth (flat bottom where the area is wider). */
  vAngle?: number
  /** V-carve: distance in mm between successive inward contours (0.1 by default; smaller = smoother, slower). */
  vStep?: number
  /** Pockets and profiles in/out: 'z' (default) = layers of `passDepth`, each cleared across; 'xy' = trochoidal: layers as deep as the cutting length, each entered with a helix (pitch `passDepth`) and cut with small loops advancing `xyStep` per turn, in a slot a little wider than the tool. */
  strategy?: 'z' | 'xy'
  /** 'xy' strategy: advance per loop in mm, at most the tool radius. */
  xyStep?: number
}

/** A toolpath as stored in the document: its settings and a snapshot of the vectors it was made from. */
export interface ToolpathDef { id: number; name: string; params: OpParams; source: Shape[]; visible: boolean }
