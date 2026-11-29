/**
 * Sprite atlas: packs BakedSheet frame canvases (HTMLCanvasElement or OffscreenCanvas) into layers of a
 * WebGL2 texture array (2048² per layer) with a shelf packer. Each canvas is packed once (WeakMap cache).
 */
import * as THREE from 'three';

export interface AtlasEntry { layer: number; x: number; y: number; w: number; h: number }
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

// 1024² layers keep the full-layer re-upload on a new sprite small (4 MB) to avoid hitches
const SIZE = 1024;
const MAX_LAYERS = 32;

export class Atlas {
  readonly size = SIZE;
  private layers: Uint8Array[] = [];
  private shelf: Array<{ x: number; y: number; h: number }> = [];
  private cache = new WeakMap<object, AtlasEntry>();
  texture: THREE.DataArrayTexture;
  private dirty = new Set<number>();
  private rebuild = false;
  private scratch: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;
  readonly white: AtlasEntry;
  entries = 0;
  usedPx = 0;

  constructor() {
    this.scratch = document.createElement('canvas');
    this.scratch.width = this.scratch.height = 256;
    this.sctx = this.scratch.getContext('2d', { willReadFrequently: true })!;
    this.addLayer();
    this.texture = this.makeTexture();
    this.rebuild = false;
    // reserved 4x4 white block for rect/particle primitives
    const wc = document.createElement('canvas');
    wc.width = wc.height = 4;
    const g = wc.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, 4, 4);
    this.white = this.add(wc);
    this.white = { ...this.white, x: this.white.x + 1, y: this.white.y + 1, w: 1, h: 1 };
  }

  private addLayer() {
    if (this.layers.length >= MAX_LAYERS) throw new Error('atlas full');
    this.layers.push(new Uint8Array(SIZE * SIZE * 4));
    this.shelf.push({ x: 0, y: 0, h: 0 });
    this.rebuild = true;
  }

  private makeTexture(): THREE.DataArrayTexture {
    const n = this.layers.length;
    const data = new Uint8Array(SIZE * SIZE * 4 * n);
    this.layers.forEach((l, i) => data.set(l, i * SIZE * SIZE * 4));
    // re-point layer views into the combined buffer so later writes go straight to the texture data
    this.layers = this.layers.map((_, i) => data.subarray(i * SIZE * SIZE * 4, (i + 1) * SIZE * SIZE * 4));
    const t = new THREE.DataArrayTexture(data, SIZE, SIZE, n);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false; t.flipY = false; t.unpackAlignment = 4;
    t.needsUpdate = true;
    return t;
  }

  has(c: object) { return this.cache.has(c); }

  add(canvas: AnyCanvas): AtlasEntry {
    const hit = this.cache.get(canvas);
    if (hit) return hit;
    const w = canvas.width, h = canvas.height;
    if (w > SIZE || h > SIZE) throw new Error(`sprite too large ${w}x${h}`);
    let layer = this.layers.length - 1;
    let s = this.shelf[layer];
    if (s.x + w + 1 > SIZE) { s.y += s.h + 1; s.x = 0; s.h = 0; }
    if (s.y + h + 1 > SIZE) { this.addLayer(); layer++; s = this.shelf[layer]; }
    const e: AtlasEntry = { layer, x: s.x, y: s.y, w, h };
    s.x += w + 1; s.h = Math.max(s.h, h);
    // copy pixels
    if (this.scratch.width < w || this.scratch.height < h) {
      this.scratch.width = Math.max(this.scratch.width, w); this.scratch.height = Math.max(this.scratch.height, h);
      this.sctx = this.scratch.getContext('2d', { willReadFrequently: true })!;
    }
    this.sctx.clearRect(0, 0, w, h);
    this.sctx.drawImage(canvas as CanvasImageSource, 0, 0);
    const img = this.sctx.getImageData(0, 0, w, h).data;
    const dst = this.layers[layer];
    for (let y = 0; y < h; y++) dst.set(img.subarray(y * w * 4, (y + 1) * w * 4), ((e.y + y) * SIZE + e.x) * 4);
    this.cache.set(canvas, e);
    this.dirty.add(layer);
    this.entries++; this.usedPx += w * h;
    return e;
  }

  /** Upload changes. Returns true if the texture object was replaced (materials must rebind). */
  flush(): boolean {
    if (this.rebuild) {
      this.rebuild = false;
      const old = this.texture;
      this.texture = this.makeTexture();
      old?.dispose();
      this.dirty.clear();
      return true;
    }
    if (this.dirty.size) {
      for (const l of this.dirty) this.texture.addLayerUpdate(l);
      this.texture.needsUpdate = true;
      this.dirty.clear();
    }
    return false;
  }
  get layerCount() { return this.layers.length; }
}
