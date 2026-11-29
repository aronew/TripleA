/**
 * censer_knight — Ashkar elite. Front slab shield (±65°) stops player bullets; it turns slowly (1.5 rad/s) so the player
 * can flank it, and close hits (melee/point-blank, ≤ 44 px) from the front chip the shield's guard; at 0 guard the
 * shield breaks for 4 s (stagger + exposed back reactor). Attacks: flaming chain swing (600 ms, 240° sector r 58) and a
 * lane charge (650 ms lane telegraph, 260 px/s for 0.5 s).
 */
import { Enemy, type EnemyAttack, type EnemyDef } from './base';
import type { World } from '../world';
import { placeShape } from '../../engine/shapes';
import { enemyHit } from './ashkar';
import { angDiff } from './patterns';

export const SHIELD_HALF = (65 * Math.PI) / 180, KNIGHT_TURN = 1.5, GUARD_MAX = 60, BREAK_MS = 4000;

export class CenserKnight extends Enemy {
  readonly def: EnemyDef = { id: 'censer_knight', hp: 320, speed: 34, r: 12, armor: 0.15, poise: 140, heavy: true, kbResist: 0.8, mass: 5, material: 'metal' };
  guard = GUARD_MAX; brokenMs = 0; blockFx = 0; lastHp = 0; blocked = 0; next = 0;
  readonly swing: EnemyAttack = {
    id: 'swing', windup: 600, active: 180, recovery: 600, cooldown: 1200, range: 58, tokenCost: 2, trackUntil: 280,
    anim: { windup: 'windup', attack: 'attack' }, sfxWindup: 'enemy_windup_heavy', windupLight: 0xf5822a,
    tele: (e) => ({ kind: 'sector', x: e.x, y: e.y, angle: e.aimA, r: 58, half: (120 * Math.PI) / 180, scheme: 'enemyHC' }),
    onActive: (e, w) => { w.sfx('enemy_swing', e.x, e.y); w.burst(e.x + Math.cos(e.aimA) * 30, e.y + Math.sin(e.aimA) * 30, 14, 0xf5822a, 120);
      enemyHit(w, e, () => placeShape({ k: 'sector', r: 58, arc: 240 }, e.x, e.y, e.aimA), 18, 260, 0.18, 2.5); },
  };
  readonly charge: EnemyAttack = {
    id: 'charge', windup: 650, active: 500, recovery: 700, cooldown: 1800, range: 170, tokenCost: 2, trackUntil: 300,
    anim: { windup: 'windup_charge', attack: 'attack_charge' }, sfxWindup: 'enemy_windup_heavy',
    tele: (e) => ({ kind: 'lane', x: e.x, y: e.y, angle: e.aimA, r: 140, r0: 12 }),
    onActive: (e, w) => { w.sfx('enemy_swing', e.x, e.y);
      enemyHit(w, e, () => placeShape({ k: 'circle', fwd: 10, r: 14 }, e.x, e.y, e.aimA), 16, 300, 0.5, 2.5); },
    onActiveStep: (e) => { e.vx = Math.cos(e.aimA) * 260; e.vy = Math.sin(e.aimA) * 260; },
  };
  constructor(x: number, y: number) { super(x, y); this.init(); this.lastHp = this.hp; }
  get shieldUp() { return this.brokenMs <= 0 && !this.dead && this.state !== 'recover'; }
  /** does a shot travelling (vx,vy) arriving at this knight hit the shield face? */
  blocksFrom(vx: number, vy: number) { return this.shieldUp && Math.abs(angDiff(Math.atan2(-vy, -vx), this.facing)) < SHIELD_HALF; }
  override armored() { return this.state === 'windup' || this.state === 'active' || this.shieldUp; }
  override update(w: World, dt: number) {
    // block incoming player bullets on the shield face (before world.stepProjectiles moves them into the hurtbox)
    if (this.shieldUp) for (const p of w.projectiles) {
      if (p.team !== 0 || p.dead || p.lob) continue;
      const d = Math.hypot(p.x - this.x, p.y - 6 - (this.y - this.hurtY));
      if (d > this.hurtR + p.r + 10 + Math.hypot(p.vx, p.vy) * dt) continue;
      if (!this.blocksFrom(p.vx, p.vy)) continue;
      p.dead = true; this.blocked++; this.blockFx = 120;
      w.sfx('shield_block', p.x, p.y, { volume: 0.6 });
      w.spark(p.x, p.y, -p.vx, -p.vy, 0, false);
    }
    if (this.blockFx > 0) this.blockFx -= dt * 1000;
    if (this.brokenMs > 0) this.brokenMs -= dt * 1000;
    // close frontal hits (melee / point blank) erode the guard; at 0 the shield breaks
    if (this.hp < this.lastHp && this.shieldUp) {
      const p = w.player!, fa = Math.atan2(p.y - this.y, p.x - this.x);
      if (Math.hypot(p.x - this.x, p.y - this.y) < 44 && Math.abs(angDiff(fa, this.facing)) < SHIELD_HALF) {
        this.guard -= this.lastHp - this.hp;
        if (this.guard <= 0) { this.guard = GUARD_MAX; this.brokenMs = BREAK_MS; w.sfx('enemy_stagger', this.x, this.y); w.burst(this.x, this.y - 14, 18, 0xffe1a0, 140); if (this.state === 'windup') this.cancelAttack(w); this.setState('stagger'); this.staggered = true; }
      }
    }
    this.lastHp = this.hp;
    super.update(w, dt);
  }
  think(w: World, dt: number) {
    const p = w.player!, d = this.distToPlayer(w);
    // slow turn: flanking works
    const want = this.angleToPlayer(w), da = angDiff(want, this.facing), mx = KNIGHT_TURN * dt;
    this.facing += Math.max(-mx, Math.min(mx, da));
    const facingOk = Math.abs(da) < 0.5;
    if (facingOk) {
      if (d < 58 && this.tryAttack(w, this.swing)) return;
      if (d > 80 && d < 170 && w.grid.lineOfSight(this.x, this.y - 8, p.x, p.y - 8) && this.tryAttack(w, this.charge)) return;
    }
    const s = this.def.speed * (d < 50 ? 0.3 : 1);
    this.vx += (Math.cos(this.facing) * s - this.vx) * Math.min(1, 6 * dt);
    this.vy += (Math.sin(this.facing) * s - this.vy) * Math.min(1, 6 * dt);
  }
  override tryAttack(w: World, a: EnemyAttack) { const f = this.facing; const ok = super.tryAttack(w, a); if (!ok) this.facing = f; return ok; }
  override animKeys() { return this.blockFx > 0 && (this.state === 'idle' || this.state === 'move') ? ['block', 'idle'] : super.animKeys(); }
  override draw(w: World, alpha: number) {
    super.draw(w, alpha);
    if (this.dead) return;
    // shield face marker (bone rim arc) so its coverage reads; dims while broken
    const x = this.ix(alpha), y = this.iy(alpha) - 10, R = w.renderer;
    for (let i = -3; i <= 3; i++) { const a = this.facing + (i / 3) * SHIELD_HALF; R.drawRect(Math.round(x + Math.cos(a) * 17), Math.round(y + Math.sin(a) * 13), 2, 2, this.shieldUp ? (this.blockFx > 0 ? 0xffe1a0 : 0xc9b99a) : 0x3a2a22, { layer: 2, glow: this.blockFx > 0 }); }
  }
}
