// Runs a layer's effects on the GPU: the live canvas's twin of the engine's registry.apply_stack.
// Each pass is the effect's GLSL (prelude included) drawn over the raster's pixel grid, reading the
// previous pass as uIn and the effect's input as uOrig. Row 0 of every texture here is row 0 of
// the engine's raster (the region's y0): vPx is (column, row) + 0.5, as in the engine's tensors.
import type { Affine, Effect, EffectSpec, Region, Transform } from "../protocol";
import { invert } from "../gl/affine";
import { resolveParams, type Uniforms } from "./space";

export type PassStep = { kind: string; pass: number };
export type Target = { fbo: WebGLFramebuffer; tex: WebGLTexture; width: number; height: number };

/** The passes to draw, in order: every pass of each enabled effect the catalogue knows. */
export function planPasses(stack: Effect[], catalogue: Record<string, EffectSpec>): PassStep[] {
  return stack.flatMap((e) => {
    const spec = e.enabled ? catalogue[e.kind] : undefined;
    return spec ? spec.passes.map((_, pass) => ({ kind: e.kind, pass })) : [];
  });
}

/** The layer placement a raster was rendered under, from its document -> layer affine. */
export function transformOf(toLocal: Affine): Transform {
  const [a, b, , , tx, ty] = invert(toLocal); // layer -> document: scale * rotation, then the offset
  return { tx, ty, scale: Math.hypot(a, b), rotation: Math.atan2(b, a) };
}

const EFFECT_VERTEX = `#version 300 es
in vec2 aPos;
uniform vec2 uSize;
out vec2 vPx;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); vPx = (aPos * 0.5 + 0.5) * uSize; }`;

/** Free targets kept for reuse, of any size; more than this and the oldest are deleted. */
const KEEP_FREE = 4;

type Pass = { program: WebGLProgram; uniforms: Map<string, { loc: WebGLUniformLocation; type: number }> };

export class EffectRunner {
  private catalogue: Record<string, EffectSpec> = {};
  private readonly passes = new Map<string, Pass>();
  private free: Target[] = [];
  private readonly leased = new Map<WebGLTexture, Target>();
  private readonly float: boolean;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.float = !!gl.getExtension("EXT_color_buffer_float");
  }

  setCatalogue(c: Record<string, EffectSpec>): void {
    if (c === this.catalogue) return;
    this.catalogue = c;
    for (const p of this.passes.values()) this.gl.deleteProgram(p.program);
    this.passes.clear();
  }

  /** A target of this size, yours until `release(target.tex)`. */
  target(width: number, height: number): Target {
    const gl = this.gl;
    const i = this.free.findIndex((t) => t.width === width && t.height === height);
    let t: Target;
    if (i >= 0) {
      t = this.free.splice(i, 1)[0];
    } else {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (this.float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      t = { fbo, tex, width, height };
    }
    this.leased.set(t.tex, t);
    return t;
  }

  /** Give back a texture from `target` or `run`. */
  release(tex: WebGLTexture): void {
    const t = this.leased.get(tex);
    if (!t) return;
    this.leased.delete(tex);
    this.free.push(t);
    while (this.free.length > KEEP_FREE) {
      const old = this.free.shift()!;
      this.gl.deleteFramebuffer(old.fbo);
      this.gl.deleteTexture(old.tex);
    }
  }

  private pass(kind: string, index: number): Pass | null {
    const id = `${kind}:${index}`;
    const known = this.passes.get(id);
    if (known) return known;
    const source = this.catalogue[kind]?.passes[index];
    if (!source) return null;
    const gl = this.gl;
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`effect ${id}: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, shader(gl.VERTEX_SHADER, EFFECT_VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, source));
    gl.bindAttribLocation(program, 0, "aPos");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`effect ${id}: ${gl.getProgramInfoLog(program)}`);
    const uniforms = new Map<string, { loc: WebGLUniformLocation; type: number }>();
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i)!;
      uniforms.set(info.name, { loc: gl.getUniformLocation(program, info.name)!, type: info.type });
    }
    const pass = { program, uniforms };
    this.passes.set(id, pass);
    return pass;
  }

  private setUniforms(pass: Pass, values: Uniforms): void {
    const gl = this.gl;
    for (const [name, value] of Object.entries(values)) {
      const u = pass.uniforms.get(name);
      if (!u) continue; // the compiler dropped an unused uniform
      const v = Array.isArray(value) ? value : [value];
      const ints = [gl.SAMPLER_2D, gl.INT, gl.BOOL, gl.INT_VEC2, gl.BOOL_VEC2, gl.INT_VEC3, gl.BOOL_VEC3, gl.INT_VEC4, gl.BOOL_VEC4].includes(u.type as never);
      const fns = ints ? [gl.uniform1iv, gl.uniform2iv, gl.uniform3iv, gl.uniform4iv] : [gl.uniform1fv, gl.uniform2fv, gl.uniform3fv, gl.uniform4fv];
      fns[v.length - 1].call(gl, u.loc, ints ? v.map(Math.round) : v);
    }
  }

  /**
   * Run the enabled effects of `stack` over `input` (premultiplied RGBA of `region`'s pixels,
   * rendered with the placement `toLocal`; a texture from `target`). Returns a premultiplied
   * texture of the same size, owned by the runner, `input` itself if no pass ran: hand it back
   * with `release` when done with it. Changes the bound
   * framebuffer, program, viewport and texture units 0 and 1.
   */
  run(input: WebGLTexture, width: number, height: number, stack: Effect[], region: Region, toLocal: Affine): WebGLTexture {
    const gl = this.gl;
    const transform = transformOf(toLocal);
    let current = null as Target | null; // null: still the input
    const texOf = (t: Target | null) => (t ? t.tex : input);
    gl.viewport(0, 0, width, height);
    for (const effect of stack) {
      const spec = effect.enabled ? this.catalogue[effect.kind] : undefined;
      if (!spec) continue;
      const uniforms = resolveParams(spec, effect.params, region, transform);
      const orig: Target | null = current;
      for (let i = 0; i < spec.passes.length; i++) {
        const pass = this.pass(effect.kind, i);
        if (!pass) continue;
        const out = this.target(width, height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
        gl.useProgram(pass.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texOf(current));
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texOf(orig));
        this.setUniforms(pass, { uIn: 0, uOrig: 1, uSize: [width, height], ...uniforms });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (current && current !== orig) this.release(current.tex);
        current = out;
      }
      if (orig && orig !== current) this.release(orig.tex);
    }
    if (!current) return input; // nothing ran
    return current.tex;
  }
}
