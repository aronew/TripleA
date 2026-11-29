/**
 * Pixel renderer (Three.js / WebGL2).
 *  - 640×360 logical view rendered into a padded (PAD px each side) low-res target, 1 world unit = 1 px.
 *  - Passes: albedo (ground chunks, shadows, y-sorted sprites) · emissive (ground emissive, telegraphs,
 *    emissive frames / black occluders / hit flash, additive VFX) · light buffer (ambient + banded point lights)
 *    · glow (quarter-res blur of emissive) · composite (albedo*light + emissive + glow, vignette, slow-mo/low-hp
 *    grading) · final integer nearest upscale with letterbox + sub-pixel camera offset + UI canvas overlay.
 * Callers push draw commands every frame (drawSprite / drawRect / decal / light) then call render().
 */
import * as THREE from 'three';
THREE.ColorManagement.enabled = false;
import { LOGICAL_W, LOGICAL_H } from '../../shared/types';
import { Atlas, type AnyCanvas, type AtlasEntry } from './atlas';
import { InstBatch } from './batch';
import * as S from './shaders';

export const PAD = 2;
export const RW = LOGICAL_W + PAD * 2;
export const RH = LOGICAL_H + PAD * 2;

export const enum Layer { Ground = 0, World = 1, Over = 2, Top = 3 }

export interface SpriteOpts {
  flip?: boolean;
  flash?: number; // 0..1 white
  alpha?: number; // 0..1 (dithered in normal mode)
  tint?: number; // 0xRRGGBB multiply
  rot?: number; // radians (small VFX only)
  layer?: Layer;
  sortY?: number;
  /** emissive-only: draw only in the emissive pass (full bright, occluded by sprites in front) */
  glow?: boolean;
  /** additive in the emissive pass (sparks, embers). Draw after everything. */
  additive?: boolean;
  /** skip the black occluder in the emissive pass (ground-level sprites) */
  noOcclude?: boolean;
}

interface Cmd {
  e: AtlasEntry; em: AtlasEntry | null;
  x: number; y: number; w: number; h: number;
  flip: number; flash: number; alpha: number; r: number; g: number; b: number; rot: number;
  layer: number; sortY: number; seq: number;
  glow: boolean; additive: boolean; noOcclude: boolean;
}

export type DecalKind = 'circle' | 'sector' | 'lane' | 'ring' | 'shadow' | 'disc';
const DECAL_KIND: Record<DecalKind, number> = { circle: 0, sector: 1, lane: 2, ring: 3, shadow: 4, disc: 5 };
export type DecalScheme = 'enemy' | 'player' | 'hazard' | 'enemyHC' | 'void';
const SCHEME: Record<DecalScheme, number> = { enemy: 0, player: 1, hazard: 2, enemyHC: 3, void: 4 };

export interface DecalOpts {
  kind: DecalKind;
  x: number; y: number;
  /** circle/ring/sector outer radius, lane length, shadow rx */
  r: number;
  /** ring/sector inner radius, lane half-width, shadow ry */
  r0?: number;
  angle?: number;
  /** sector half-angle (rad) */
  half?: number;
  /** 0..1 fill progress (1 = active) */
  progress?: number;
  scheme?: DecalScheme;
  alpha?: number;
}

export interface ChunkIn { x: number; y: number; canvas: AnyCanvas }

class ChunkLayer {
  group = new THREE.Group();
  private items: Array<{ mesh: THREE.Mesh; x: number; y: number; w: number; h: number; mat: THREE.ShaderMaterial }> = [];
  constructor(private geo: THREE.BufferGeometry, private black = 0) {}
  set(chunks: ChunkIn[]) {
    this.clear();
    for (const c of chunks) {
      const tex = new THREE.CanvasTexture(c.canvas as HTMLCanvasElement);
      tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
      tex.colorSpace = THREE.NoColorSpace;
      const mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: S.CHUNK_VS, fragmentShader: S.CHUNK_FS,
        uniforms: { uCam: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2(RW, RH) }, uRect: { value: new THREE.Vector4(c.x, c.y, c.canvas.width, c.canvas.height) }, uTex: { value: tex }, uBlack: { value: this.black } },
        depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 0;
      this.group.add(mesh);
      this.items.push({ mesh, x: c.x, y: c.y, w: c.canvas.width, h: c.canvas.height, mat });
    }
  }
  clear() {
    for (const it of this.items) { (it.mat.uniforms.uTex.value as THREE.Texture).dispose(); it.mat.dispose(); this.group.remove(it.mesh); }
    this.items = [];
  }
  update(cx: number, cy: number) {
    for (const it of this.items) {
      it.mesh.visible = it.x < cx + RW && it.x + it.w > cx && it.y < cy + RH && it.y + it.h > cy;
      (it.mat.uniforms.uCam.value as THREE.Vector2).set(cx, cy);
    }
  }
  get count() { return this.items.length; }
}

function rt(w: number, h: number, linear = false) {
  const t = new THREE.WebGLRenderTarget(w, h, {
    minFilter: linear ? THREE.LinearFilter : THREE.NearestFilter,
    magFilter: linear ? THREE.LinearFilter : THREE.NearestFilter,
    depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
  });
  t.texture.colorSpace = THREE.NoColorSpace;
  return t;
}

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly atlas: Atlas;
  /** ui canvas (640x360) composited last; UI code draws into uiCtx each frame */
  readonly uiCanvas: HTMLCanvasElement;
  readonly uiCtx: CanvasRenderingContext2D;
  private uiTex: THREE.CanvasTexture;

  private rtAlb = rt(RW, RH); private rtEm = rt(RW, RH, true); /* linear: composite samples exact texel centres, glow-down gets free 2x2 averaging */ private rtLight = rt(Math.ceil(RW / 2), Math.ceil(RH / 2)); private rtComp = rt(RW, RH);
  private rtGlowA = rt(Math.ceil(RW / 4), Math.ceil(RH / 4), true); private rtGlowB = rt(Math.ceil(RW / 4), Math.ceil(RH / 4), true);
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quadGeo = new THREE.BufferGeometry();
  private fsQuad: THREE.Mesh;

  private sceneAlb = new THREE.Scene(); private sceneEm = new THREE.Scene(); private sceneLight = new THREE.Scene(); private sceneFs = new THREE.Scene();
  private spritesAlb: InstBatch; private spritesEm: InstBatch; private spritesAdd: InstBatch;
  private shadows: InstBatch; private telegraphs: InstBatch; private lightsB: InstBatch;
  private ground: ChunkLayer; private groundEm: ChunkLayer;
  private matGlowDown: THREE.ShaderMaterial; private matBlur: THREE.ShaderMaterial; private matComp: THREE.ShaderMaterial; private matFinal: THREE.ShaderMaterial;
  private worldMats: THREE.ShaderMaterial[] = [];
  private spriteMats: THREE.ShaderMaterial[] = [];

  private cmds: Cmd[] = [];
  private ncmd = 0;
  private seq = 0;
  private decalsShadow: number[][] = [];
  private decalsTele: number[][] = [];
  private lightList: number[][] = [];

  /** composite params */
  ambient: [number, number, number] = [0.5, 0.52, 0.6];
  glow = 0.9;
  vignette = 0.42;
  lowHp = 0;
  slow = 0;
  flash = 0;
  time = 0;
  lightBands = 5;
  /** perf toggles (probes) */
  passes = { lights: true, glow: true, emissive: true };
  /** when true, gl.finish() after each pass and record ms (probe only; slows rendering) */
  profile = false;
  passMs: Record<string, number> = {};
  private pt = 0;
  private mark(name: string) { if (!this.profile) return; const g = this.gl.getContext(); g.finish(); const n = performance.now(); this.passMs[name] = +(n - this.pt).toFixed(2); this.pt = n; }

  /** letterbox */
  scale = 2; offX = 0; offY = 0;
  stats = { sprites: 0, decals: 0, lights: 0, chunks: 0, drawCalls: 0 };

  constructor(parent: HTMLElement) {
    this.gl = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.gl.autoClear = false;
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = this.gl.domElement;
    parent.appendChild(this.canvas);
    this.atlas = new Atlas();
    this.uiCanvas = document.createElement('canvas');
    this.uiCanvas.width = LOGICAL_W; this.uiCanvas.height = LOGICAL_H;
    this.uiCtx = this.uiCanvas.getContext('2d', { willReadFrequently: true })!; // CPU-backed: avoids a GPU readback stall on every texture upload
    this.uiCtx.imageSmoothingEnabled = false;
    this.uiTex = new THREE.CanvasTexture(this.uiCanvas);
    this.uiTex.magFilter = THREE.NearestFilter; this.uiTex.minFilter = THREE.NearestFilter; this.uiTex.generateMipmaps = false;
    this.uiTex.colorSpace = THREE.NoColorSpace;

    this.quadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
    this.quadGeo.setIndex([0, 1, 2, 0, 2, 3]);

    const worldMat = (vs: string, fs: string, blend: THREE.Blending, extra: Record<string, THREE.IUniform> = {}) => {
      const m = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs,
        uniforms: { uCam: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2(RW, RH) }, ...extra },
        depthTest: false, depthWrite: false, transparent: true, blending: blend, side: THREE.DoubleSide,
      });
      this.worldMats.push(m);
      return m;
    };
    const spriteMat = (mode: number, blend: THREE.Blending) => {
      const m = worldMat(S.SPRITE_VS, S.SPRITE_FS, blend, { uAtlas: { value: this.atlas.texture }, uMode: { value: mode } });
      if (blend === THREE.CustomBlending) { m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendEquation = THREE.AddEquation; }
      this.spriteMats.push(m);
      return m;
    };
    const add = THREE.CustomBlending;
    const SPR = ['aRect', 'aUV', 'aP', 'aTint'];
    const DEC = ['aRect', 'aA', 'aB', 'aC'];
    this.spritesAlb = new InstBatch(SPR, 1024, spriteMat(0, THREE.NoBlending));
    this.spritesEm = new InstBatch(SPR, 1024, spriteMat(0, THREE.NoBlending));
    this.spritesAdd = new InstBatch(SPR, 512, spriteMat(1, add));
    this.shadows = new InstBatch(DEC, 128, worldMat(S.DECAL_VS, S.DECAL_FS, THREE.NormalBlending));
    const teleMat = worldMat(S.DECAL_VS, S.DECAL_FS, add);
    teleMat.blendSrc = THREE.OneFactor; teleMat.blendDst = THREE.OneFactor;
    this.telegraphs = new InstBatch(DEC, 64, teleMat);
    const lightMat = worldMat(S.LIGHT_VS, S.LIGHT_FS, add);
    lightMat.blendSrc = THREE.OneFactor; lightMat.blendDst = THREE.OneFactor;
    this.lightsB = new InstBatch(['aRect', 'aL', 'aCol'], 128, lightMat);

    this.ground = new ChunkLayer(this.quadGeo);
    this.groundEm = new ChunkLayer(this.quadGeo);
    for (const m of [this.ground.group]) this.sceneAlb.add(m);
    this.shadows.mesh.renderOrder = 1; this.spritesAlb.mesh.renderOrder = 2;
    this.sceneAlb.add(this.shadows.mesh, this.spritesAlb.mesh);
    this.sceneEm.add(this.groundEm.group);
    this.telegraphs.mesh.renderOrder = 1; this.spritesEm.mesh.renderOrder = 2; this.spritesAdd.mesh.renderOrder = 3;
    this.sceneEm.add(this.telegraphs.mesh, this.spritesEm.mesh, this.spritesAdd.mesh);
    this.sceneLight.add(this.lightsB.mesh);

    const fsMat = (fs: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.FS_VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });
    this.matGlowDown = fsMat(S.GLOW_DOWN_FS, { tSrc: { value: this.rtEm.texture }, uTexel: { value: new THREE.Vector2(1 / RW, 1 / RH) } });
    this.matBlur = fsMat(S.BLUR_FS, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.matComp = fsMat(S.COMPOSITE_FS, {
      tAlb: { value: this.rtAlb.texture }, tEm: { value: this.rtEm.texture }, tLight: { value: this.rtLight.texture }, tGlow: { value: this.rtGlowA.texture },
      uGlow: { value: 1 }, uVig: { value: 0.4 }, uLowHp: { value: 0 }, uSlow: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 },
      uRes: { value: new THREE.Vector2(RW, RH) }, uPad: { value: PAD },
    });
    this.matFinal = fsMat(S.FINAL_FS, { tComp: { value: this.rtComp.texture }, tUi: { value: this.uiTex }, uOff: { value: new THREE.Vector2(PAD, PAD) }, uRes: { value: new THREE.Vector2(RW, RH) }, uView: { value: new THREE.Vector2(LOGICAL_W, LOGICAL_H) } });
    this.fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.matComp);
    this.fsQuad.frustumCulled = false;
    this.sceneFs.add(this.fsQuad);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** low-res output: canvas backing store = 640x360 and the browser upscales with image-rendering:pixelated
   *  (used automatically when software GL cannot hold 60 fps; loses sub-pixel camera smoothing). */
  lowResOutput = false;
  setLowResOutput(v: boolean) { this.lowResOutput = v; this.resize(); }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (this.lowResOutput) {
      const s = Math.max(1, Math.floor(Math.min(window.innerWidth / LOGICAL_W, window.innerHeight / LOGICAL_H)));
      this.gl.setPixelRatio(1); this.gl.setSize(LOGICAL_W, LOGICAL_H, false);
      this.canvas.style.width = LOGICAL_W * s + 'px'; this.canvas.style.height = LOGICAL_H * s + 'px';
      this.scale = 1; this.offX = 0; this.offY = 0;
      return;
    }
    const w = Math.max(1, Math.floor(window.innerWidth * dpr)), h = Math.max(1, Math.floor(window.innerHeight * dpr));
    this.gl.setPixelRatio(1);
    this.gl.setSize(w, h, false);
    this.canvas.style.width = window.innerWidth + 'px';
    this.canvas.style.height = window.innerHeight + 'px';
    this.scale = Math.max(1, Math.floor(Math.min(w / LOGICAL_W, h / LOGICAL_H)));
    this.offX = Math.floor((w - LOGICAL_W * this.scale) / 2);
    this.offY = Math.floor((h - LOGICAL_H * this.scale) / 2);
  }

  /** CSS px (relative to canvas) -> logical view px (0..640, 0..360). */
  screenToLogical(cssX: number, cssY: number): { x: number; y: number } {
    const dpr = this.canvas.width / Math.max(1, this.canvas.clientWidth || window.innerWidth);
    return { x: (cssX * dpr - this.offX) / this.scale, y: (cssY * dpr - this.offY) / this.scale };
  }

  setGround(ground: ChunkIn[], emissive: ChunkIn[]) { this.ground.set(ground); this.groundEm.set(emissive); }

  // ------------------------------------------------------------ draw commands
  private nextCmd(): Cmd {
    let c = this.cmds[this.ncmd];
    if (!c) { c = {} as Cmd; this.cmds[this.ncmd] = c; }
    this.ncmd++;
    return c;
  }

  /** Draw a canvas with its top-left at world (x, y). Positions are rounded to whole pixels. */
  drawSprite(canvas: AnyCanvas, emissive: AnyCanvas | null | undefined, x: number, y: number, o: SpriteOpts = {}) {
    const c = this.nextCmd();
    c.e = this.atlas.add(canvas);
    c.em = emissive ? this.atlas.add(emissive) : null;
    c.x = Math.round(x); c.y = Math.round(y); c.w = c.e.w; c.h = c.e.h;
    this.fill(c, o, y + c.h);
  }

  /** Solid rect via the white atlas texel. */
  drawRect(x: number, y: number, w: number, h: number, color: number, o: SpriteOpts = {}) {
    const c = this.nextCmd();
    c.e = this.atlas.white; c.em = null;
    c.x = o.rot ? x : Math.round(x); c.y = o.rot ? y : Math.round(y); c.w = w; c.h = h;
    this.fill(c, { ...o, tint: color }, y + h);
  }

  private fill(c: Cmd, o: SpriteOpts, defSort: number) {
    c.flip = o.flip ? 1 : 0; c.flash = o.flash ?? 0; c.alpha = o.alpha ?? 1;
    const t = o.tint ?? 0xffffff;
    c.r = ((t >> 16) & 255) / 255; c.g = ((t >> 8) & 255) / 255; c.b = (t & 255) / 255;
    c.rot = o.rot ?? 0; c.layer = o.layer ?? Layer.World; c.sortY = o.sortY ?? defSort; c.seq = this.seq++;
    c.glow = !!o.glow; c.additive = !!o.additive; c.noOcclude = !!o.noOcclude;
  }

  decal(d: DecalOpts) {
    const kind = DECAL_KIND[d.kind];
    const r = d.r;
    let bx: number, by: number, bw: number, bh: number;
    if (d.kind === 'lane') {
      const a = d.angle ?? 0, hw = d.r0 ?? 8;
      const ex = d.x + Math.cos(a) * r, ey = d.y + Math.sin(a) * r;
      bx = Math.min(d.x, ex) - hw - 1; by = Math.min(d.y, ey) - hw - 1;
      bw = Math.abs(ex - d.x) + hw * 2 + 2; bh = Math.abs(ey - d.y) + hw * 2 + 2;
    } else if (d.kind === 'shadow') {
      bx = d.x - r - 1; by = d.y - (d.r0 ?? r / 2) - 1; bw = r * 2 + 2; bh = (d.r0 ?? r / 2) * 2 + 2;
    } else { bx = d.x - r - 1; by = d.y - r - 1; bw = bh = r * 2 + 2; }
    const v = [Math.floor(bx), Math.floor(by), Math.ceil(bw) + 1, Math.ceil(bh) + 1,
      d.x, d.y, kind, d.angle ?? 0,
      d.r0 ?? (d.kind === 'shadow' ? r / 2 : 0), r, d.half ?? Math.PI, d.progress ?? 0,
      SCHEME[d.scheme ?? 'enemy'], this.time, d.alpha ?? 1, 0];
    (d.kind === 'shadow' ? this.decalsShadow : this.decalsTele).push(v);
  }

  light(x: number, y: number, radius: number, color: number, intensity: number) {
    if (intensity <= 0.001 || radius < 2) return;
    this.lightList.push([x - radius, y - radius, radius * 2, radius * 2, x, y, radius, intensity,
      ((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, this.lightBands]);
  }

  // ------------------------------------------------------------ frame
  render(viewX: number, viewY: number) {
    const gl = this.gl;
    if (this.atlas.flush()) for (const m of this.spriteMats) m.uniforms.uAtlas.value = this.atlas.texture;
    const fx = Math.floor(viewX), fy = Math.floor(viewY);
    const camX = fx - PAD, camY = fy - PAD;
    for (const m of this.worldMats) (m.uniforms.uCam.value as THREE.Vector2).set(camX, camY);
    this.ground.update(camX, camY); this.groundEm.update(camX, camY);

    // sort + fill sprite batches (cull to padded view)
    const list = this.cmds.slice(0, this.ncmd).filter((c) => c.x < camX + RW + 64 && c.x + c.w > camX - 64 && c.y < camY + RH + 64 && c.y + c.h > camY - 64);
    list.sort((a, b) => a.layer - b.layer || a.sortY - b.sortY || a.seq - b.seq);
    this.spritesAlb.begin(); this.spritesEm.begin(); this.spritesAdd.begin();
    const v = new Array(16);
    const put = (b: InstBatch, c: Cmd, e: AtlasEntry, r: number, g: number, bl: number, flash: number) => {
      v[0] = c.x; v[1] = c.y; v[2] = c.w; v[3] = c.h;
      v[4] = e.x; v[5] = e.y; v[6] = e.w; v[7] = e.h;
      v[8] = e.layer; v[9] = c.flip; v[10] = c.alpha; v[11] = flash;
      v[12] = r; v[13] = g; v[14] = bl; v[15] = c.rot;
      b.push(v);
    };
    for (const c of list) {
      if (c.additive) { put(this.spritesAdd, c, c.e, c.r, c.g, c.b, c.flash); continue; }
      if (c.glow) { put(this.spritesEm, c, c.e, c.r, c.g, c.b, c.flash); continue; }
      put(this.spritesAlb, c, c.e, c.r, c.g, c.b, c.flash);
      if (c.em) put(this.spritesEm, c, c.em, 1, 1, 1, c.flash);
      else if (!c.noOcclude || c.flash > 0) put(this.spritesEm, c, c.e, 0, 0, 0, c.flash);
    }
    this.spritesAlb.end(); this.spritesEm.end(); this.spritesAdd.end();
    this.shadows.begin(); for (const d of this.decalsShadow) this.shadows.push(d); this.shadows.end();
    this.telegraphs.begin(); for (const d of this.decalsTele) this.telegraphs.push(d); this.telegraphs.end();
    this.lightsB.begin(); for (const l of this.lightList) this.lightsB.push(l); this.lightsB.end();
    this.stats = { sprites: list.length, decals: this.decalsTele.length + this.decalsShadow.length, lights: this.lightList.length, chunks: this.ground.count, drawCalls: 0 };

    gl.setViewport(0, 0, RW, RH);
    if (this.profile) { this.gl.getContext().finish(); this.pt = performance.now(); }
    gl.setRenderTarget(this.rtAlb); gl.setClearColor(0x04060b, 1); gl.clear(); gl.render(this.sceneAlb, this.cam);
    this.mark('albedo');
    gl.setRenderTarget(this.rtEm); gl.setClearColor(0x000000, 1); gl.clear(); if (this.passes.emissive) gl.render(this.sceneEm, this.cam);
    this.mark('emissive');
    const [ar, ag, ab] = this.ambient;
    gl.setRenderTarget(this.rtLight); gl.setClearColor(new THREE.Color(ar / 2, ag / 2, ab / 2), 1); gl.clear(); if (this.passes.lights) gl.render(this.sceneLight, this.cam);
    this.mark('lights');
    // glow
    const gw = this.rtGlowA.width, gh = this.rtGlowA.height;
    if (this.passes.glow) {
    this.fsQuad.material = this.matGlowDown;
    gl.setRenderTarget(this.rtGlowA); gl.render(this.sceneFs, this.cam);
    this.fsQuad.material = this.matBlur;
    this.matBlur.uniforms.tSrc.value = this.rtGlowA.texture; (this.matBlur.uniforms.uDir.value as THREE.Vector2).set(1 / gw, 0);
    gl.setRenderTarget(this.rtGlowB); gl.render(this.sceneFs, this.cam);
    this.matBlur.uniforms.tSrc.value = this.rtGlowB.texture; (this.matBlur.uniforms.uDir.value as THREE.Vector2).set(0, 1 / gh);
    gl.setRenderTarget(this.rtGlowA); gl.render(this.sceneFs, this.cam);
    }
    this.mark('glow');
    // composite
    const u = this.matComp.uniforms;
    u.uGlow.value = this.glow; u.uVig.value = this.vignette; u.uLowHp.value = this.lowHp; u.uSlow.value = this.slow; u.uTime.value = this.time; u.uFlash.value = this.flash;
    this.fsQuad.material = this.matComp;
    gl.setRenderTarget(this.rtComp); gl.render(this.sceneFs, this.cam);
    this.mark('composite');
    // final upscale + UI
    this.uiTex.needsUpdate = true;
    (this.matFinal.uniforms.uOff.value as THREE.Vector2).set(PAD + (viewX - fx), PAD + (viewY - fy));
    this.fsQuad.material = this.matFinal;
    gl.setRenderTarget(null);
    gl.setViewport(0, 0, this.canvas.width, this.canvas.height);
    gl.setScissorTest(false);
    gl.setClearColor(0x000000, 1); gl.clear();
    gl.setViewport(this.offX, this.canvas.height - this.offY - LOGICAL_H * this.scale, LOGICAL_W * this.scale, LOGICAL_H * this.scale);
    gl.render(this.sceneFs, this.cam);
    this.mark('final+ui');
    this.stats.drawCalls = gl.info.render.calls;

    // reset per-frame lists
    this.ncmd = 0; this.seq = 0;
    this.decalsShadow.length = 0; this.decalsTele.length = 0; this.lightList.length = 0;
  }
}
