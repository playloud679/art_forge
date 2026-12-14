// Docs: docs/modules/ui/view3d.md
// 3D view of the carved material block (WebGL2, no libraries): drag to orbit, wheel to zoom, double click to reset.
import type { Stock } from '../core/stock'
import type { Move } from '../core/types'

// Grid vertices have no attributes: x, y come from gl_VertexID, the height and its neighbours from the height-map texture,
// which gives a smooth normal per vertex (central differences) for per-pixel lighting.
const VS_GRID = `#version 300 es
uniform mat4 M; uniform int W; uniform int H; uniform vec3 size; uniform float cell; uniform highp sampler2D hm;
out vec3 p; out vec3 nv;
float hz(int x, int y) { return texelFetch(hm, ivec2(clamp(x, 0, W - 1), clamp(y, 0, H - 1)), 0).r; }
void main() {
  int ix = gl_VertexID % W, iy = gl_VertexID / W;
  p = vec3(clamp((float(ix) - 0.5) * cell, 0.0, size.x), clamp((float(iy) - 0.5) * cell, 0.0, size.y), hz(ix, iy));
  nv = vec3((hz(ix - 1, iy) - hz(ix + 1, iy)) / (2.0 * cell), (hz(ix, iy - 1) - hz(ix, iy + 1)) / (2.0 * cell), 1.0);
  gl_Position = M * vec4(p, 1.0);
}`
// The tool: a mesh in mm with the tip at the origin (see toolMesh), moved to the tip position; q = local point for the flutes.
const VS_TOOL = `#version 300 es
uniform mat4 M; uniform vec3 tip;
in vec3 a; out vec3 p; out vec3 q;
void main() { q = a; p = tip + a; gl_Position = M * vec4(p, 1.0); }`
// Steel, the cutting part with dark helical flutes: fl = flute length, nf = flutes, tw = twist (rad per mm of height).
const FS_TOOL = `#version 300 es
precision highp float;
uniform vec3 col; uniform float fl; uniform float nf; uniform float tw;
in vec3 p; in vec3 q; out vec4 o;
void main() {
  vec3 n = normalize(cross(dFdx(p), dFdy(p)));
  float d = 0.35 + 0.65 * abs(dot(n, normalize(vec3(-0.35, -0.55, 1.0))));
  vec3 c = col;
  if (q.z < fl && length(q.xy) > 0.05) { float s = fract((atan(q.y, q.x) - q.z * tw) * nf / 6.2831853); c = s < 0.3 ? col * 0.45 : col * 1.12; }
  else if (q.z >= fl) c = col * 0.9;
  o = vec4(c * d, 1.0);
}`
// Cells cut through (at the bottom) are not drawn, so through cuts show as holes. Floors and slopes use the smooth normal;
// steep faces (walls, block sides) the flat one from screen-space derivatives, so edges stay sharp.
const FS = `#version 300 es
precision highp float;
uniform vec3 size; uniform vec3 col; uniform float deep;
in vec3 p; in vec3 nv; out vec4 o;
void main() {
  if (deep > 0.0 && p.z < -size.z + 0.01) discard;
  vec3 n = normalize(cross(dFdx(p), dFdy(p)));
  if (abs(n.z) > 0.3) n = normalize(nv);
  float d = 0.35 + 0.65 * abs(dot(n, normalize(vec3(-0.35, -0.55, 1.0))));
  o = vec4(mix(col, col * 0.6, deep * clamp(-p.z / size.z, 0.0, 1.0)) * d, 1.0);
}`

type V3 = [number, number, number]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
/** Column-major perspective × look-at (Z up). */
function camera(eye: V3, at: V3, fov: number, aspect: number, near: number, far: number): Float32Array {
  const f = norm(sub(at, eye)), s = norm(cross(f, [0, 0, 1])), u = cross(s, f)
  const view = [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]
  const t = 1 / Math.tan(fov / 2), proj = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]
  const m = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let v = 0; for (let k = 0; k < 4; k++) v += proj[k * 4 + r]! * view[c * 4 + k]!; m[c * 4 + r] = v }
  return m
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
    gl.attachShader(p, s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
  return p
}

/** What the 3D view needs to draw the cutter: radius and shape (flat end mill when neither vTan, ball nor drill). */
export interface ToolLook { r: number; vTan?: number; ball?: boolean; drill?: boolean; flutes?: number; fluteLen?: number }

/**
 * The cutter as a solid of revolution (triangle list, mm, tip at the origin, Z up) and its flute length.
 * Profile from the tip: flat end, hemisphere (ball), cone of the V bit's angle, 118° point (drill); then the fluted body
 * and the shank (3.175 / 6 mm for small cutters, else the cutting diameter).
 */
export function toolMesh(t: ToolLook, n = 32): { v: Float32Array; fl: number } {
  const R = t.r, D = 2 * R, prof: [number, number][] = [[0, 0]]
  let fl = t.fluteLen && t.fluteLen > 0 ? t.fluteLen : Math.min(30, Math.max(4, 3 * D))
  if (t.vTan && t.vTan > 0) { fl = R / t.vTan; prof.push([R, fl]) }
  else if (t.ball) { for (let k = 1; k <= 8; k++) { const f = (k / 8) * Math.PI / 2; prof.push([R * Math.sin(f), R - R * Math.cos(f)]) } prof.push([R, fl]) }
  else if (t.drill) { if (!(t.fluteLen! > 0)) fl = Math.min(40, Math.max(6, 6 * D)); prof.push([R, R / Math.tan(59 * Math.PI / 180)], [R, fl]) }
  else prof.push([R, 0], [R, fl])
  const Rs = t.vTan || t.drill ? R : R <= 1.6 ? 1.5875 : R <= 3 ? 3 : R, top = fl + 25
  if (Rs !== R) prof.push([Rs, fl + 1.5 * Math.abs(Rs - R)])
  prof.push([Rs, top], [0, top])
  const v: number[] = []
  for (let j = 0; j + 1 < prof.length; j++) {
    const [r0, z0] = prof[j]!, [r1, z1] = prof[j + 1]!
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b)
      v.push(r0 * ca, r0 * sa, z0, r0 * cb, r0 * sb, z0, r1 * cb, r1 * sb, z1, r0 * ca, r0 * sa, z0, r1 * cb, r1 * sb, z1, r1 * ca, r1 * sa, z1)
    }
  }
  return { v: new Float32Array(v), fl }
}

export class View3D {
  private gl: WebGL2RenderingContext
  private grid: WebGLProgram; private toolP: WebGLProgram
  private vao: WebGLVertexArrayObject; private tex: WebGLTexture; private ibuf: WebGLBuffer; private count = 0
  private toolVao: WebGLVertexArrayObject; private toolN: number
  private st: Stock | null = null
  private tool: ({ pos: Move } & ToolLook) | null = null
  private toolKey = ''; private toolFl = 0; private toolBuf: WebGLBuffer
  private yaw = -2.0; private pitch = 0.75; private dist = 1

  /** Throws when the browser has no WebGL2. */
  constructor(private cv: HTMLCanvasElement) {
    const gl = cv.getContext('webgl2', { antialias: true })
    if (!gl) throw new Error('This browser does not support WebGL2: the 3D view is not available.')
    this.gl = gl
    this.grid = program(gl, VS_GRID, FS); this.toolP = program(gl, VS_TOOL, FS_TOOL)
    this.vao = gl.createVertexArray()!; this.ibuf = gl.createBuffer()!; this.tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, this.tex)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k!, v!)
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibuf)
    this.toolVao = gl.createVertexArray()!; gl.bindVertexArray(this.toolVao)
    this.toolN = 0; this.toolBuf = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.toolBuf)
    const al = gl.getAttribLocation(this.toolP, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 3, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)

    let drag: { x: number; y: number } | null = null
    cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId) })
    cv.addEventListener('pointermove', e => {
      if (!drag) return
      this.yaw -= (e.clientX - drag.x) * 0.01; this.pitch = Math.min(1.55, Math.max(0.05, this.pitch + (e.clientY - drag.y) * 0.01))
      drag = { x: e.clientX, y: e.clientY }; this.draw()
    })
    cv.addEventListener('pointerup', () => { drag = null })
    cv.addEventListener('wheel', e => { e.preventDefault(); this.dist = Math.min(5, Math.max(0.2, this.dist * Math.exp(e.deltaY * 0.001))); this.draw() }, { passive: false })
    cv.addEventListener('dblclick', () => { this.yaw = -2.0; this.pitch = 0.75; this.dist = 1; this.draw() })
    new ResizeObserver(() => this.draw()).observe(cv)
  }

  /** Show this stock (and the tool, if any); call again after carving it. */
  show(st: Stock, tool: ({ pos: Move } & ToolLook) | null) {
    const gl = this.gl
    if (st !== this.st) {
      // new block: triangle indices over the (nx+2) × (ny+2) vertices
      this.st = st
      const W = st.nx + 2, H = st.ny + 2, idx = new Uint32Array((W - 1) * (H - 1) * 6)
      let k = 0
      for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const i = y * W + x; idx.set([i, i + 1, i + W, i + 1, i + W + 1, i + W], k); k += 6 }
      this.count = k
      gl.bindVertexArray(this.vao)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW)
      gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, W, H, 0, gl.RED, gl.FLOAT, st.z)
      gl.bindVertexArray(null)
    } else { gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, st.nx + 2, st.ny + 2, gl.RED, gl.FLOAT, st.z) }
    this.tool = tool
    const key = tool ? [tool.r, tool.vTan, tool.ball, tool.drill, tool.fluteLen].join() : ''
    if (tool && key !== this.toolKey) {   // a different cutter: rebuild its mesh
      const m = toolMesh(tool); this.toolKey = key; this.toolFl = m.fl; this.toolN = m.v.length / 3
      gl.bindBuffer(gl.ARRAY_BUFFER, this.toolBuf); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW)
    }
    this.draw()
  }

  draw() {
    const gl = this.gl, st = this.st, cv = this.cv, r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1
    if (!st || !r.width || !r.height) return
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr) }
    gl.viewport(0, 0, cv.width, cv.height)
    gl.clearColor(0.945, 0.949, 0.941, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST)
    const size = Math.max(st.w, st.h, st.t), d = 1.7 * size * this.dist, at: V3 = [st.w / 2, st.h / 2, -st.t / 2]
    const eye: V3 = [at[0] + d * Math.cos(this.pitch) * Math.cos(this.yaw), at[1] + d * Math.cos(this.pitch) * Math.sin(this.yaw), at[2] + d * Math.sin(this.pitch)]
    const M = camera(eye, at, 0.8, r.width / r.height, size * 0.01, size * 20)
    const set = (p: WebGLProgram, col: V3, deep: number) => {
      gl.useProgram(p); gl.uniformMatrix4fv(gl.getUniformLocation(p, 'M'), false, M)
      gl.uniform3f(gl.getUniformLocation(p, 'size'), st.w, st.h, st.t); gl.uniform3f(gl.getUniformLocation(p, 'col'), ...col); gl.uniform1f(gl.getUniformLocation(p, 'deep'), deep)
    }
    set(this.grid, [0.86, 0.72, 0.52], 1)                                   // light wood
    gl.uniform1i(gl.getUniformLocation(this.grid, 'W'), st.nx + 2); gl.uniform1i(gl.getUniformLocation(this.grid, 'H'), st.ny + 2)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(gl.getUniformLocation(this.grid, 'hm'), 0); gl.uniform1f(gl.getUniformLocation(this.grid, 'cell'), st.cell)
    gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0)
    if (this.tool) {
      set(this.toolP, [0.55, 0.6, 0.68], 0)                                 // steel grey
      const t = this.tool, P = this.toolP, nf = t.flutes || 2
      gl.uniform3f(gl.getUniformLocation(P, 'tip'), t.pos.x, t.pos.y, t.pos.z)
      gl.uniform1f(gl.getUniformLocation(P, 'fl'), this.toolFl); gl.uniform1f(gl.getUniformLocation(P, 'nf'), nf)
      // 30° helix (straight flutes on a V bit): twist = tan(30°) / r
      gl.uniform1f(gl.getUniformLocation(P, 'tw'), t.vTan ? 0 : Math.tan(Math.PI / 6) / Math.max(t.r, 0.1))
      gl.bindVertexArray(this.toolVao); gl.drawArrays(gl.TRIANGLES, 0, this.toolN)
    }
    gl.bindVertexArray(null)
  }
}
