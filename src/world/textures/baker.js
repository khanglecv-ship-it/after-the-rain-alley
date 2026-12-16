// GPU texture baker: renders tileable procedural shaders into render targets and keeps the
// render-target textures as material maps (no CPU readback). One RawShaderMaterial per program;
// variants are just uniform changes. Height is rendered to a half-float scratch target and turned
// into a tangent-space normal map by a Sobel pass.
import * as THREE from 'three';
import { COMMON, MAIN, NORMAL_FRAG, VERT } from './glsl/common.js';

const hex3 = (hex, v = new THREE.Vector3()) => v.set(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);

export class Baker {
  constructor(renderer) {
    this.renderer = renderer;
    this.aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy?.() || 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.geo = g;
    this.mesh = new THREE.Mesh(g);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.programs = new Map();
    this.scratch = new Map();
    this.targets = [];
    this.bytes = 0;
    this.normalMat = this._raw('bake:normal', NORMAL_FRAG, {
      uH: { value: null }, uTexel: { value: new THREE.Vector2() }, uMPT: { value: new THREE.Vector2() }, uStr: { value: 1 },
    });
  }

  _raw(name, frag, uniforms) {
    const m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: frag, uniforms,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    m.name = name;
    return m;
  }

  program(name, surfSrc) {
    const m = this._raw('bake:' + name, COMMON + surfSrc + MAIN, {
      uTile: { value: new THREE.Vector2(1, 1) }, uSeed: { value: 1 }, uOut: { value: 0 }, uVar: { value: 0 }, uZ: { value: 0 },
      uC0: { value: new THREE.Vector3(0.5, 0.5, 0.5) }, uC1: { value: new THREE.Vector3(0.5, 0.5, 0.5) }, uP: { value: new THREE.Vector4() },
    });
    this.programs.set(name, m);
    return m;
  }

  /** Compile every program in parallel (KHR_parallel_shader_compile when available). */
  async compileAll() {
    const sc = new THREE.Scene();
    for (const m of [...this.programs.values(), this.normalMat]) {
      const me = new THREE.Mesh(this.geo, m);
      me.frustumCulled = false;
      sc.add(me);
    }
    if (this.renderer.compileAsync) await this.renderer.compileAsync(sc, this.cam);
    else this.renderer.compile(sc, this.cam);
  }

  target(w, h, srgb, mips = true) {
    const opts = {
      depthBuffer: false, stencilBuffer: false, generateMipmaps: mips,
      minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: this.aniso,
      colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
    };
    const rt = new THREE.WebGLRenderTarget(w, h, opts);
    const t = rt.texture;
    // set explicitly too (all of these must be in place before the first render into the target)
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = opts.minFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = this.aniso; t.generateMipmaps = mips;
    t.colorSpace = opts.colorSpace;
    this.targets.push(rt);
    this.bytes += w * h * 4 * (mips ? 4 / 3 : 1);
    return rt;
  }

  _scratch(w, h) {
    const k = w + 'x' + h;
    let rt = this.scratch.get(k);
    if (!rt) {
      rt = new THREE.WebGLRenderTarget(w, h, {
        depthBuffer: false, stencilBuffer: false, generateMipmaps: false, type: THREE.HalfFloatType,
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      });
      rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping;
      rt.texture.minFilter = rt.texture.magFilter = THREE.NearestFilter;
      this.scratch.set(k, rt);
    }
    return rt;
  }

  /** false if the program failed to compile/link (three logs the shader error). */
  ok(progName) {
    const mat = this.programs.get(progName);
    const p = this.renderer.properties.get(mat)?.currentProgram;
    return !(p && p.diagnostics && p.diagnostics.runnable === false);
  }

  _draw(mat, rt) {
    this.mesh.material = mat;
    this.renderer.setRenderTarget(rt);
    this.renderer.render(this.scene, this.cam);
  }

  /**
   * def: { prog, tile:[w,h] m, res:[w,h] px, seed, variant, c0, c1 (hex), p:[4], out:'AONEX', normalStrength, auxRes }
   * returns { albedo, orm, normal, emissive, aux } textures
   */
  bake(def) {
    const mat = this.programs.get(def.prog);
    if (!mat) throw new Error('no bake program ' + def.prog);
    const U = mat.uniforms;
    U.uTile.value.set(def.tile[0], def.tile[1]);
    U.uSeed.value = def.seed ?? 1;
    U.uVar.value = def.variant ?? 0;
    hex3(def.c0 ?? 0x808080, U.uC0.value);
    hex3(def.c1 ?? 0x808080, U.uC1.value);
    U.uP.value.fromArray(def.p ?? [0, 0, 0, 0]);
    const [w, h] = def.res;
    const out = {};
    const o = def.out;
    const pass = (code, srgb, res = def.res) => {
      const rt = this.target(res[0], res[1], srgb);
      U.uOut.value = code;
      this._draw(mat, rt);
      return rt.texture;
    };
    if (o.includes('A')) out.albedo = pass(0, true);
    if (o.includes('O')) out.orm = pass(1, false, def.oScale ? [Math.round(w * def.oScale), Math.round(h * def.oScale)] : def.res);
    if (o.includes('E')) out.emissive = pass(3, true);
    if (o.includes('X')) out.aux = pass(4, false, def.auxRes ?? def.res);
    if (o.includes('N')) {
      const sc = this._scratch(w, h);
      U.uOut.value = 2;
      this._draw(mat, sc);
      const nu = this.normalMat.uniforms;
      nu.uH.value = sc.texture;
      nu.uTexel.value.set(1 / w, 1 / h);
      nu.uMPT.value.set(def.tile[0] / w, def.tile[1] / h);
      nu.uStr.value = def.normalStrength ?? 1;
      const rt = this.target(w, h, false);
      this._draw(this.normalMat, rt);
      out.normal = rt.texture;
    }
    for (const t of Object.values(out)) {
      if (def.repeat !== false) t.repeat.set(1 / def.tile[0], 1 / def.tile[1]);
      t.name = def.name;
    }
    return out;
  }

  /** Average linear albedo luminance of a set (small readback, used to normalize detail maps). */
  meanAlbedo(def, size = 64) {
    const mat = this.programs.get(def.prog);
    const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: false, type: THREE.UnsignedByteType });
    mat.uniforms.uOut.value = 0;
    this._draw(mat, rt);
    const px = new Uint8Array(size * size * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    rt.dispose();
    let s = 0;
    for (let i = 0; i < px.length; i += 4) s += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    return Math.round((s / (size * size * 255)) * 1000) / 1000;
  }

  dispose() {
    for (const rt of this.scratch.values()) rt.dispose();
    this.scratch.clear();
    for (const m of this.programs.values()) m.dispose();
    this.normalMat.dispose();
  }
}
