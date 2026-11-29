/**
 * Generic instanced quad batch: a unit quad (0..1) instanced with K vec4 attributes, filled per frame.
 * Draw order == fill order (no depth test), so callers sort on the CPU.
 */
import * as THREE from 'three';

export class InstBatch {
  readonly mesh: THREE.Mesh;
  readonly geo: THREE.InstancedBufferGeometry;
  private attrs: THREE.InstancedBufferAttribute[] = [];
  private arrays: Float32Array[] = [];
  count = 0;
  constructor(readonly names: string[], public capacity: number, readonly material: THREE.ShaderMaterial) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo = g;
    this.alloc(capacity);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }
  private alloc(cap: number) {
    this.capacity = cap;
    this.arrays = this.names.map(() => new Float32Array(cap * 4));
    this.attrs = this.names.map((n, i) => {
      const a = new THREE.InstancedBufferAttribute(this.arrays[i], 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, a);
      return a;
    });
  }
  begin() { this.count = 0; }
  /** Push one instance; values = K*4 floats in attribute order. Returns false if full. */
  push(v: ArrayLike<number>): boolean {
    if (this.count >= this.capacity) {
      const old = this.arrays;
      const oldCount = this.count;
      this.alloc(this.capacity * 2);
      old.forEach((a, i) => this.arrays[i].set(a.subarray(0, oldCount * 4)));
    }
    const o = this.count * 4;
    for (let i = 0; i < this.arrays.length; i++) {
      const a = this.arrays[i];
      a[o] = v[i * 4]; a[o + 1] = v[i * 4 + 1]; a[o + 2] = v[i * 4 + 2]; a[o + 3] = v[i * 4 + 3];
    }
    this.count++;
    return true;
  }
  end() {
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, Math.max(4, this.count * 4));
      a.needsUpdate = true;
    }
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
  }
}
