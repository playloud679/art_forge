// Docs: docs/modules/ui/view3d.md
// 3D view of the carved material block (WebGL2, no libraries): drag to orbit, wheel to zoom, double click to reset.
import type { Stock } from '../core/stock'
import type { Move } from '../core/types'

// Grid vertices carry only their height; x, y come from gl_VertexID. Normals come from screen-space derivatives (flat shading).
const VS_GRID = `#version 300 es
uniform mat4 M; uniform int W; uniform vec3 size; uniform float cell;
in float z; out vec3 p;
void main() {
  float ix = float(gl_VertexID % W), iy = float(gl_VertexID / W);
  p = vec3(clamp((ix - 0.5) * cell, 0.0, size.x), clamp((iy - 0.5) * cell, 0.0, size.y), z);
  gl_Position = M * vec4(p, 1.0);
}`
// The tool: a unit cylinder (radius 1, height 1) placed and scaled by uniforms.
const VS_TOOL = `#version 300 es
uniform mat4 M; uniform vec4 tool;   // x, y, z of the tip, radius
in vec3 a; out vec3 p;
void main() { p = vec3(tool.xy + a.xy * tool.w, tool.z + a.z * 30.0); gl_Position = M * vec4(p, 1.0); }`
// Cells cut through (at the bottom) are not drawn, so through cuts show as holes.
const FS = `#version 300 es
precision highp float;
uniform vec3 size; uniform vec3 col; uniform float deep;
in vec3 p; out vec4 o;
void main() {
  if (deep > 0.0 && p.z < -size.z + 0.01) discard;
  vec3 n = normalize(cross(dFdx(p), dFdy(p)));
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

/** Unit cylinder side and caps as a triangle list. */
function cylinder(n = 24): Float32Array {
  const v: number[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, [x0, y0, x1, y1] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]
    v.push(x0, y0, 0, x1, y1, 0, x1, y1, 1, x0, y0, 0, x1, y1, 1, x0, y0, 1, 0, 0, 0, x1, y1, 0, x0, y0, 0, 0, 0, 1, x0, y0, 1, x1, y1, 1)
  }
  return new Float32Array(v)
}

export class View3D {
  private gl: WebGL2RenderingContext
  private grid: WebGLProgram; private toolP: WebGLProgram
  private vao: WebGLVertexArrayObject; private zbuf: WebGLBuffer; private ibuf: WebGLBuffer; private count = 0
  private toolVao: WebGLVertexArrayObject; private toolN: number
  private st: Stock | null = null
  private tool: { pos: Move; r: number } | null = null
  private yaw = -2.0; private pitch = 0.75; private dist = 1

  /** Throws when the browser has no WebGL2. */
  constructor(private cv: HTMLCanvasElement) {
    const gl = cv.getContext('webgl2', { antialias: true })
    if (!gl) throw new Error('Il browser non supporta WebGL2: la vista 3D non è disponibile.')
    this.gl = gl
    this.grid = program(gl, VS_GRID, FS); this.toolP = program(gl, VS_TOOL, FS)
    this.vao = gl.createVertexArray()!; this.zbuf = gl.createBuffer()!; this.ibuf = gl.createBuffer()!
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.zbuf); const zl = gl.getAttribLocation(this.grid, 'z'); gl.enableVertexAttribArray(zl); gl.vertexAttribPointer(zl, 1, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibuf)
    this.toolVao = gl.createVertexArray()!; gl.bindVertexArray(this.toolVao)
    const cyl = cylinder(); this.toolN = cyl.length / 3
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, cyl, gl.STATIC_DRAW)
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
  show(st: Stock, tool: { pos: Move; r: number } | null) {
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
      gl.bindBuffer(gl.ARRAY_BUFFER, this.zbuf); gl.bufferData(gl.ARRAY_BUFFER, st.z, gl.DYNAMIC_DRAW)
      gl.bindVertexArray(null)
    } else { gl.bindBuffer(gl.ARRAY_BUFFER, this.zbuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, st.z) }
    this.tool = tool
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
    gl.uniform1i(gl.getUniformLocation(this.grid, 'W'), st.nx + 2); gl.uniform1f(gl.getUniformLocation(this.grid, 'cell'), st.cell)
    gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0)
    if (this.tool) {
      set(this.toolP, [0.55, 0.6, 0.68], 0)                                 // steel grey
      const t = this.tool; gl.uniform4f(gl.getUniformLocation(this.toolP, 'tool'), t.pos.x, t.pos.y, t.pos.z, t.r)
      gl.bindVertexArray(this.toolVao); gl.drawArrays(gl.TRIANGLES, 0, this.toolN)
    }
    gl.bindVertexArray(null)
  }
}
