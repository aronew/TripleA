/**
 * Enemy base: explicit windup → active → recovery attack phases, attack tokens, on-screen-only attacks,
 * flinch / stagger handling, anim selection. Subclasses implement think() and declare EnemyAttack data.
 */
import { Actor } from '../entity';
import type { World, Telegraph } from '../world';
import type { DecalOpts } from '../../engine/render/renderer';
import { getCharacterSheet } from '../../art/characters';
import { ENEMY_META } from '../../art/characters/enemies';
import { resolveAnim, frameAt, animLength } from '../anim';
import type { StatusId } from '../../shared/types';

export interface EnemyDef {
  id: string; hp: number; speed: number; r: number;
  armor?: number; poise?: number; heavy?: boolean; kbResist?: number; mass?: number;
  material?: 'flesh' | 'metal' | 'stone';
}

export interface EnemyAttack {
  id: string;
  windup: number; active: number; recovery: number; // ms (windup ≥300, heavy ≥500)
  cooldown: number; // ms after recovery before next attack
  range: number; // start attack when player within this distance
  tokenCost: number;
  anim?: { windup: string; attack: string };
  sfxWindup?: string;
  /** telegraph shape relative to attack origin/aim (enemy owns it during windup) */
  tele?: (e: Enemy) => DecalOpts | DecalOpts[] | null;
  /** called once when active begins */
  onActive?: (e: Enemy, w: World) => void;
  /** called each step during active */
  onActiveStep?: (e: Enemy, w: World, tMs: number) => void;
  /** aim keeps tracking the player until this many ms before active (default: locked at windup start) */
  trackUntil?: number;
  /** colour of the windup glow light (default crimson) */
  windupLight?: number;
}

export type EState = 'spawn' | 'idle' | 'move' | 'windup' | 'active' | 'recover' | 'flinch' | 'stagger' | 'dead';

export abstract class Enemy extends Actor {
  abstract readonly def: EnemyDef;
  state: EState = 'spawn';
  stateMs = 0;
  atk: EnemyAttack | null = null;
  aimA = 0; ax = 0; ay = 0;
  cooldown = 600;
  teles: Telegraph[] = [];
  deathMs = 0;
  animT = 0;
  staggered = false;
  /** difficulty scaling set by the encounter director (no HP bloat): damage and attack-frequency multipliers */
  dmgMult = 1; aggro = 1;
  /** scaled damage amount for this enemy's attacks */
  dmg(n: number) { return Math.max(1, Math.round(n * this.dmgMult)); }

  init() {
    const d = this.def;
    this.hp = this.maxHp = d.hp; this.r = d.r; this.armor = d.armor ?? 0;
    this.poise = this.maxPoise = d.poise ?? 10; this.heavy = !!d.heavy; this.kbResist = d.kbResist ?? 0;
    this.mass = d.mass ?? 1; this.material = d.material ?? 'flesh';
    const m = ENEMY_META.find((q) => q.id === d.id);
    this.hurtR = m?.hurtR ?? d.r + 1; this.hurtY = m?.hurtY ?? 8;
    this.cooldown = 500 + Math.random() * 600;
    return this;
  }

  get player() { return null as never; }
  distToPlayer(w: World) { const p = w.player!; return Math.hypot(p.x - this.x, p.y - this.y); }
  angleToPlayer(w: World) { const p = w.player!; return Math.atan2(p.y - this.y, p.x - this.x); }

  setState(s: EState) { this.state = s; this.stateMs = 0; this.animT = 0; }

  /** Begin an attack if allowed (token, cooldown, on screen, player alive). */
  tryAttack(w: World, a: EnemyAttack): boolean {
    const p = w.player!;
    if (this.cooldown > 0 || p.dead || this.statuses.stunned) return false;
    if (!w.camera.inView(this.x, this.y, 10)) return false; // never attack from off-screen
    if (this.distToPlayer(w) > a.range) return false;
    if (!w.requestToken(this, a.tokenCost)) return false;
    this.atk = a; this.aimA = this.angleToPlayer(w); this.ax = p.x; this.ay = p.y;
    this.facing = this.aimA;
    this.setState('windup');
    w.sfx(a.sfxWindup ?? 'enemy_windup', this.x, this.y);
    const t = a.tele?.(this);
    this.teles = t ? (Array.isArray(t) ? t : [t]).map((d) => w.telegraph({ ...d, dur: a.windup / 1000 })) : [];
    return true;
  }
  cancelAttack(w: World) {
    for (const t of this.teles) t.done = true;
    this.teles = [];
    w.releaseToken(this); this.atk = null;
  }

  override onFlinch(w: World, stagger: boolean) {
    if (this.dead) return;
    // light enemies flinch on any hit (interrupts windup); heavies only on poise break (stagger)
    if (this.heavy && !stagger) return;
    if (this.state === 'windup' || this.state === 'active') this.cancelAttack(w);
    this.setState(stagger ? 'stagger' : 'flinch');
    this.staggered = stagger;
    this.cooldown = Math.max(this.cooldown, 300);
  }
  override onDeath(w: World) { this.cancelAttack(w); this.setState('dead'); }
  override statusTick(_id: StatusId, dmg: number) { this.world?.damage(this, { amount: dmg, team: 0, weight: 'tick', canCrit: false, noTrigger: true }); }
  statusProc(id: StatusId) {
    if (id === 'shock' && this.world) { this.world.sfx('shock_apply', this.x, this.y); this.world.chain(this, this.x, this.y, 2, 70, 6, 'shock'); if (this.state === 'windup') this.cancelAttack(this.world); this.setState('flinch'); }
  }
  world: World | null = null;

  /** Steer toward a point with walk collision; speed scaled by slow. */
  steer(w: World, tx: number, ty: number, speed: number, dt: number, k = 10) {
    const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy) || 1;
    const s = speed * this.statuses.speedMult;
    this.vx += ((dx / d) * s - this.vx) * Math.min(1, k * dt);
    this.vy += ((dy / d) * s - this.vy) * Math.min(1, k * dt);
    if (Math.abs(this.vx) > 3) this.facing = Math.atan2(this.vy, this.vx);
    void w;
  }
  brake(dt: number, k = 12) { this.vx -= this.vx * Math.min(1, k * dt); this.vy -= this.vy * Math.min(1, k * dt); }

  abstract think(w: World, dt: number): void;

  update(w: World, dt: number) {
    this.world = w;
    const ms = dt * 1000 * (this.state === 'windup' || this.state === 'active' || this.state === 'recover' ? this.statuses.speedMult : 1);
    this.stateMs += ms; this.animT += ms;
    this.statuses.update(dt, this);
    if (this.dead) { this.deathMs += dt * 1000; this.vx = this.vy = 0; this.physics(w, dt); if (this.deathMs > 1600) this.remove = true; return; }
    if (this.cooldown > 0 && this.state !== 'windup' && this.state !== 'active') this.cooldown -= dt * 1000;
    if (this.statuses.stunned) { this.brake(dt); this.physics(w, dt); return; }
    const a = this.atk;
    switch (this.state) {
      case 'spawn': this.brake(dt); if (this.stateMs > 350) this.setState('idle'); break;
      case 'flinch': this.brake(dt, 6); if (this.stateMs > 260) this.setState('idle'); break;
      case 'stagger': this.brake(dt, 6); if (this.stateMs > (this.heavy ? 1200 : 700)) { this.staggered = false; this.setState('idle'); } break;
      case 'windup':
        this.brake(dt);
        if (a!.trackUntil !== undefined && this.stateMs < a!.windup - a!.trackUntil) {
          const p = w.player!; this.aimA = this.angleToPlayer(w); this.ax = p.x; this.ay = p.y; this.facing = this.aimA;
          const t = a!.tele?.(this); if (t) (Array.isArray(t) ? t : [t]).forEach((d, i) => { if (this.teles[i]) Object.assign(this.teles[i], { x: d.x, y: d.y, angle: d.angle, r: d.r }); });
        }
        if (this.stateMs >= a!.windup) { this.setState('active'); this.teles = []; a!.onActive?.(this, w); }
        break;
      case 'active':
        a!.onActiveStep?.(this, w, this.stateMs);
        if (this.stateMs >= a!.active) this.setState('recover');
        break;
      case 'recover':
        this.brake(dt, 8);
        if (this.stateMs >= a!.recovery) { w.releaseToken(this); this.cooldown = a!.cooldown / this.aggro; this.atk = null; this.setState('idle'); }
        break;
      default: this.think(w, dt);
    }
    this.physics(w, dt);
  }

  animKeys(): string[] {
    const a = this.atk;
    switch (this.state) {
      case 'windup': return [a?.anim?.windup ?? 'windup', 'windup', 'idle'];
      case 'active': return [a?.anim?.attack ?? 'attack', 'attack', 'idle'];
      case 'recover': return ['recover', 'idle'];
      case 'flinch': case 'stagger': return ['hit', 'idle'];
      case 'dead': return ['death', 'hit'];
      case 'move': return ['move', 'idle'];
      default: return Math.hypot(this.vx, this.vy) > 8 ? ['move', 'idle'] : ['idle'];
    }
  }

  draw(w: World, alpha: number) {
    const sheet = getCharacterSheet(this.def.id);
    const r = resolveAnim(sheet, this.animKeys(), this.facing);
    if (!r) return;
    const an = r.anim;
    let t = this.animT;
    // stretch windup/attack anims over the actual phase length so the pose peaks at the right time
    if ((this.state === 'windup' || this.state === 'active') && this.atk) { const ph = this.state === 'windup' ? this.atk.windup : this.atk.active; t = (this.stateMs / ph) * animLength(an); }
    if (this.state === 'idle' || this.state === 'move') t = w.time * 1000 + this.id * 137;
    const fi = frameAt(an, t);
    const x = this.ix(alpha), y = this.iy(alpha);
    let alphaV = 1;
    if (this.dead) alphaV = Math.max(0, 1 - Math.max(0, this.deathMs - 900) / 700);
    let dy = 0;
    if (this.falling > 0) { alphaV = this.falling / 0.45; dy = (1 - alphaV) * 12; }
    const shake = this.state === 'stagger' ? (Math.floor(w.time * 30) % 2 ? 1 : -1) : 0;
    w.renderer.drawSprite(an.frames[fi] as HTMLCanvasElement, (an.emissive?.[fi] ?? null) as HTMLCanvasElement | null, x - an.ox + shake, y - an.oy + dy, { flip: r.flip, flash: this.flash > 0 ? (this.heavy ? 0.45 : 0.85) : 0, alpha: alphaV, sortY: y, tint: this.heavy && this.id % 2 ? 0xe4e8f0 : 0xffffff, selfLit: this.def.id === 'training_dummy' ? 0.4 : 0.22 });
    if (this.state === 'windup' && !this.dead) w.renderer.light(x, y - this.hurtY, 30, this.atk?.windupLight ?? 0xe5484d, 0.4 + 0.5 * (this.stateMs / (this.atk?.windup ?? 1)));
    // cool rim light so dark enemy sprites separate from the dark floor (G-009)
    if (!this.dead) w.renderer.light(x - 4, y - this.hurtY - 6, Math.max(24, this.hurtR * 3), 0x97abc6, 0.7);
    this.drawStatus(w, x, y);
  }

  drawStatus(w: World, x: number, y: number) {
    if (this.dead) return;
    const R = w.renderer, top = y - this.hurtY * 2 - 8;
    let ox = x - 6;
    const s = this.statuses;
    if (s.burnStacks) { for (let i = 0; i < s.burnStacks; i++) R.drawRect(ox + i * 3, top - ((w.time * 8 + i) % 3), 2, 2, 0xf5822a, { layer: 2, glow: true }); ox += s.burnStacks * 3 + 2; }
    if (s.has('shock')) { R.drawRect(ox, top, 3, 1, 0xa6f0f7, { layer: 2, glow: true }); R.drawRect(ox + 1, top + 1, 1, 2, 0xa6f0f7, { layer: 2, glow: true }); ox += 5; }
    if (s.rend) { R.drawRect(ox, top + 2, 1, 1, 0xe5484d, { layer: 2, glow: true }); R.drawRect(ox + 1, top + 1, 1, 1, 0xe5484d, { layer: 2, glow: true }); R.drawRect(ox + 2, top, 1, 1, 0xe5484d, { layer: 2, glow: true }); ox += 5; }
    if (s.slowT > 0) { R.drawRect(ox, top, 1, 1, 0x9a6ad0, { layer: 2, glow: true }); R.drawRect(ox + 1, top + 1, 1, 1, 0x9a6ad0, { layer: 2, glow: true }); R.drawRect(ox + 2, top, 1, 1, 0x9a6ad0, { layer: 2, glow: true }); }
    // health pip bar when damaged
    // HP bar (V-013): only while recently damaged (2 s, dithered fade over the last 0.6 s) or the player's aim target;
    // bars take free slots so crowded bars step up instead of stacking over each other.
    const since = w.time - this.lastHitT;
    const p = w.player!;
    const aimed = Math.abs(Math.atan2(this.y - p.y, this.x - p.x) - p.aim) < 0.25 && Math.hypot(this.x - p.x, this.y - p.y) < 90;
    if (this.hp < this.maxHp && this.def.id !== 'training_dummy' && (since < 2 || aimed)) {
      const a = aimed ? 1 : since < 1.4 ? 1 : Math.max(0, 1 - (since - 1.4) / 0.6);
      const bw = Math.max(10, Math.round(this.r * 2.2)), f = this.hp / this.maxHp;
      let by = Math.round(top + 4);
      for (let k = 0; k < 6 && w.barSlots.some(([sx, sy]) => Math.abs(sx - x) < bw && Math.abs(sy - by) < 4); k++) by -= 4;
      w.barSlots.push([x, by]);
      R.drawRect(x - bw / 2 - 1, by, bw + 2, 3, 0x04060b, { layer: 2, alpha: a });
      R.drawRect(x - bw / 2, by + 1, Math.max(1, Math.round(bw * f)), 1, this.staggered ? 0xffe1a0 : 0xb7243a, { layer: 2, glow: true, alpha: a });
    }
  }
}
