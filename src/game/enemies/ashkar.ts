/**
 * Lab + Ashkar tier-1 enemies. Difficulty comes from combinations: rusher pressure + lobber area denial +
 * brute zoning + mite packs. Timings per ROSTER (windups ≥300 ms, heavy ≥500 ms).
 */
import { Enemy, type EnemyAttack, type EnemyDef } from './base';
import type { World } from '../world';
import { placeShape } from '../../engine/shapes';
import { BULLET_SPEED, fanAngles, ringAngles, laneTeles, volley, angDiff } from './patterns';

const SLAM_RING_MAX = 92, SLAM_RING_T = 0.3, SLAM_DASH_LEAD = 0.4;

export const enemyHit = (w: World, e: Enemy, shape: () => ReturnType<typeof placeShape>, dmg: number, kb: number, life: number, kick = 1.5) =>
  w.addHitbox({ team: 1, shape, life, info: { amount: e.dmg(dmg), team: 1, weight: 'heavy', kb, poise: 100, source: e, kick, kind: 'enemy' } });

/** true when the actor stands inside the player's firing cone (used by rushers to flank out of it) */
export const inPlayerAim = (w: World, x: number, y: number, cone = 0.55) => { const p = w.player!; return Math.abs(angDiff(Math.atan2(y - p.y, x - p.x), p.aim)) < cone; };

// ------------------------------------------------------------ training dummy (neutral target)
export class TrainingDummy extends Enemy {
  readonly def: EnemyDef = { id: 'training_dummy', hp: 600, speed: 0, r: 7, poise: 40, kbResist: 1, mass: 50, material: 'stone' };
  log: Array<{ t: number; d: number }> = [];
  total = 0; first = -1;
  constructor(x: number, y: number) { super(x, y); this.team = 2; this.init(); }
  onDamageLog(d: number, t: number) { this.log.push({ t, d }); this.total += d; if (this.first < 0) this.first = t; }
  dps(now: number) { const L = this.log.filter((l) => now - l.t < 3); if (!L.length) return 0; const span = Math.max(1, now - L[0].t); return L.reduce((s, l) => s + l.d, 0) / Math.max(span, 1); }
  think(w: World, dt: number) { this.brake(dt); void w; }
  override update(w: World, dt: number) {
    super.update(w, dt);
    this.kbx = this.kby = 0;
    if (this.dead && this.deathMs > 1400) { // rebuild
      this.dead = false; this.remove = false; this.hp = this.maxHp; this.deathMs = 0; this.setState('spawn'); this.log = []; this.total = 0; this.first = -1;
    }
    if (w.time - (this.log[this.log.length - 1]?.t ?? -99) > 4) { this.total = 0; this.first = -1; }
  }
  override animKeys() { return this.state === 'spawn' ? ['rebuild', 'idle'] : super.animKeys(); }
}

// ------------------------------------------------------------ cinder husk: flanking rusher + lunge
// Twin-stick role: closes distance OUT of the player's firing line (curves around the aim cone), then a 380 ms crouch
// lunge. Forces the player to turn, back-pedal or dash rather than hold one firing direction.
export class CinderHusk extends Enemy {
  readonly def: EnemyDef = { id: 'cinder_husk', hp: 42, speed: 60, r: 6, poise: 10 };
  orbit = Math.random() < 0.5 ? 1 : -1;
  readonly lunge: EnemyAttack = {
    id: 'lunge', windup: 380, active: 170, recovery: 520, cooldown: 1000, range: 62, tokenCost: 1, trackUntil: 160,
    tele: (e) => ({ kind: 'lane', x: e.x, y: e.y, angle: e.aimA, r: 64, r0: 7 }),
    onActive: (e, w) => { e.impulse(Math.cos(e.aimA), Math.sin(e.aimA), 380); w.sfx('enemy_swing', e.x, e.y);
      enemyHit(w, e, () => placeShape({ k: 'circle', fwd: 7, r: 9 }, e.x, e.y, e.aimA), 12, 200, 0.17); },
  };
  constructor(x: number, y: number) { super(x, y); this.init(); }
  think(w: World, dt: number) {
    const p = w.player!, d = this.distToPlayer(w);
    if (this.tryAttack(w, this.lunge)) return;
    const ah = Math.atan2(this.y - p.y, this.x - p.x); // angle player -> husk
    // without a token, hold at a readable distance and circle instead of piling in
    if (d < 95 && (this.cooldown > 0 || !w.requestTokenPeek(this, 1))) {
      const a = ah + this.orbit * 0.9;
      this.steer(w, p.x + Math.cos(a) * 80, p.y + Math.sin(a) * 80, this.def.speed * 0.7, dt);
      return;
    }
    if (d > 50 && inPlayerAim(w, this.x, this.y)) {
      // flank: swing round the side the aim is already turning away from, closing ~25 px per step of arc
      const side = Math.sign(angDiff(ah, p.aim)) || this.orbit;
      const a = ah + side * 0.7, r = Math.max(40, d - 30);
      this.steer(w, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, this.def.speed * 1.15, dt);
    } else this.steer(w, p.x, p.y, this.def.speed * (d > 110 ? 1.2 : 1), dt);
  }
}

// ------------------------------------------------------------ slag spitter: lobber + 3-shot slag spray
// Twin-stick role: area denial (lob + burning puddle forces repositioning) alternating with a slow 3-bullet fan whose
// gaps (18°) are ≥ 30 px wide at 120 px. Keeps 120–190 px away and strafes.
export const SPRAY_N = 3, SPRAY_STEP = (18 * Math.PI) / 180;
export class SlagSpitter extends Enemy {
  readonly def: EnemyDef = { id: 'slag_spitter', hp: 34, speed: 44, r: 6, poise: 8 };
  nextSpray = Math.random() < 0.5;
  readonly spit: EnemyAttack = {
    id: 'spit', windup: 600, active: 120, recovery: 420, cooldown: 1500, range: 210, tokenCost: 1,
    sfxWindup: 'enemy_windup', windupLight: 0xf5822a, trackUntil: 200,
    // aim line to the target + muzzle glow during the windup (G-006)
    tele: (e) => { const flip = Math.cos(e.aimA) < 0 ? -1 : 1; const d = Math.hypot(e.ax - e.x, e.ay - e.y); return [{ kind: 'lane', x: e.x, y: e.y, angle: e.aimA, r: d, r0: 1.5 }, { kind: 'disc', x: e.x + 7 * flip, y: e.y - 14, r: 7 }]; },
    onActive: (e, w) => {
      const p = w.player!;
      const dist = Math.hypot(p.x - e.x, p.y - e.y);
      w.sfx('enemy_lob', e.x, e.y);
      const flip = Math.cos(e.aimA) < 0 ? -1 : 1;
      w.lob(1, e.x + 7 * flip, e.y - 14, p.x, p.y, 0.55 + dist / 500, { amount: e.dmg(10), team: 1, weight: 'heavy', kb: 120, poise: 100, kick: 1.5, kind: 'enemy' }, 18,
        (ww, pr) => ww.addArea({ x: pr.x, y: pr.y, r: 18, team: 1, life: 3, tick: 0.5, dmg: 2, status: 'burn', scheme: 'hazard' }), e);
    },
  };
  readonly spray: EnemyAttack = {
    id: 'spray', windup: 450, active: 100, recovery: 380, cooldown: 1500, range: 230, tokenCost: 1,
    sfxWindup: 'enemy_windup', windupLight: 0xf5822a, trackUntil: 220,
    tele: (e) => laneTeles(e.x, e.y - 8, fanAngles(e.aimA, SPRAY_N, SPRAY_STEP), 40),
    onActive: (e, w) => volley(w, e, e.x, e.y - 8, fanAngles(e.aimA, SPRAY_N, SPRAY_STEP), BULLET_SPEED.mid, e.dmg(8)),
  };
  constructor(x: number, y: number) { super(x, y); this.init(); }
  think(w: World, dt: number) {
    const p = w.player!, d = this.distToPlayer(w);
    if (d > 100 && w.grid.lineOfSight(this.x, this.y - 8, p.x, p.y - 8)) {
      const atk = this.nextSpray ? this.spray : this.spit;
      if (this.tryAttack(w, atk)) { this.nextSpray = !this.nextSpray; return; }
    }
    const a = this.angleToPlayer(w);
    if (d < 120) this.steer(w, this.x - Math.cos(a) * 40, this.y - Math.sin(a) * 40, this.def.speed, dt);
    else if (d > 190) this.steer(w, p.x, p.y, this.def.speed, dt);
    else this.steer(w, this.x - Math.sin(a) * 30, this.y + Math.cos(a) * 30, this.def.speed * 0.5, dt);
  }
}

// ------------------------------------------------------------ forge brute: armoured slam + sweep + furnace burst
// Twin-stick role: zones space. Close: slam ring / sweep. Mid range (a kiting player): a 750 ms furnace burst, a slow ring
// of 12 embers with a 3-slot gap placed off the player's line, so the player must move into the gap or dash a bullet.
export const BURST_N = 12, BURST_GAP = 3;
export class ForgeBrute extends Enemy {
  readonly def: EnemyDef = { id: 'forge_brute', hp: 240, speed: 32, r: 14, armor: 0.3, poise: 110, heavy: true, kbResist: 0.85, mass: 6, material: 'metal' };
  gapA = 0;
  readonly slam: EnemyAttack = {
    id: 'slam', windup: 700, active: 320, recovery: 650, cooldown: 1300, range: 70, tokenCost: 2,
    anim: { windup: 'windup_slam', attack: 'attack_slam' }, sfxWindup: 'enemy_windup_heavy',
    // impact circle + the full shockwave travel (outer ring at max radius) so the whole threat is shown up front
    tele: (e) => { const cx = e.x + Math.cos(e.aimA) * 18, cy = e.y + Math.sin(e.aimA) * 18; return [{ kind: 'ring', x: cx, y: cy, r: SLAM_RING_MAX, r0: SLAM_RING_MAX - 5 }, { kind: 'circle', x: cx, y: cy, r: 30 }]; },
    windupLight: 0xf5822a,
    onActive: (e, w) => {
      const cx = e.x + Math.cos(e.aimA) * 18, cy = e.y + Math.sin(e.aimA) * 18;
      w.sfx('shockwave', cx, cy); w.shake(0.3);
      // G-012: any dash started within SLAM_DASH_LEAD before impact protects from the slam AND its ring until the ring has passed
      const protectFrom = w.time - SLAM_DASH_LEAD;
      const hc = enemyHit(w, e, () => ({ k: 'circle', x: cx, y: cy, r: 30 }), 22, 260, 0.1, 3); hc.dashProtectFrom = protectFrom;
      const t0 = w.time;
      // thin expanding band (5 px): dash i-frames can pass through it; overlap per point lasts ~1-2 frames
      const ring = () => { const r = 30 + Math.min(1, (w.time - t0) / SLAM_RING_T) * (SLAM_RING_MAX - 30); return { k: 'ring' as const, x: cx, y: cy, r0: r - 5, r1: r }; };
      w.addHitbox({ team: 1, shape: ring, life: SLAM_RING_T, dashProtectFrom: protectFrom, info: { amount: e.dmg(14), team: 1, weight: 'heavy', kb: 200, poise: 100, source: e, kick: 2, kind: 'enemy' } });
      w.telegraphs.push({ kind: 'ring', x: cx, y: cy, r: 30, r0: 25, progress: 1, t: 0, dur: SLAM_RING_T, done: false, linger: 0, scheme: 'enemy', grow: [30, SLAM_RING_MAX, t0] } as any);
    },
  };
  readonly sweep: EnemyAttack = {
    id: 'sweep', windup: 550, active: 150, recovery: 500, cooldown: 1000, range: 48, tokenCost: 2,
    anim: { windup: 'windup_sweep', attack: 'attack_sweep' }, sfxWindup: 'enemy_windup_heavy',
    tele: (e) => ({ kind: 'sector', x: e.x, y: e.y, angle: e.aimA, r: 48, half: Math.PI / 2, scheme: 'enemyHC' }),
    trackUntil: 250,
    onActive: (e, w) => { w.sfx('enemy_swing', e.x, e.y); enemyHit(w, e, () => placeShape({ k: 'sector', r: 48, arc: 180 }, e.x, e.y, e.aimA), 18, 280, 0.15, 2.5); },
  };
  readonly burst: EnemyAttack = {
    id: 'burst', windup: 750, active: 120, recovery: 700, cooldown: 2600, range: 210, tokenCost: 2,
    anim: { windup: 'windup_slam', attack: 'attack_slam' }, sfxWindup: 'enemy_windup_heavy', windupLight: 0xf5822a,
    tele: (e) => {
      const b = e as ForgeBrute;
      // gap centred 60–100° off the player's line: never a free "stand still" gap
      b.gapA = e.aimA + (Math.random() < 0.5 ? -1 : 1) * (1.05 + Math.random() * 0.7);
      return [{ kind: 'circle', x: e.x, y: e.y - 10, r: 16 }, ...laneTeles(e.x, e.y - 10, ringAngles(BURST_N, b.gapA, BURST_GAP), 64)];
    },
    onActive: (e, w) => { w.shake(0.15); volley(w, e, e.x, e.y - 10, ringAngles(BURST_N, (e as ForgeBrute).gapA, BURST_GAP), BULLET_SPEED.slow, e.dmg(10), 3.4); },
  };
  override armored() { return this.state === 'windup' || this.state === 'active'; }
  constructor(x: number, y: number) { super(x, y); this.init(); }
  think(w: World, dt: number) {
    const p = w.player!, d = this.distToPlayer(w);
    if (d < 44 ? this.tryAttack(w, this.sweep) : d < 72 ? this.tryAttack(w, this.slam) : d > 90 && w.grid.lineOfSight(this.x, this.y - 10, p.x, p.y - 8) && this.tryAttack(w, this.burst)) return;
    this.steer(w, p.x, p.y, this.def.speed * (d < 50 ? 0.3 : 1), dt, 4);
  }
}

// ------------------------------------------------------------ ember mite: pack exploder
// Twin-stick role: punishes static kiting. Each mite in a pack takes its own approach angle (spread by id) so a pack
// arrives from several sides; 520 ms fuse; not interrupted by flinch once lit; kill it to stop it.
export class EmberMite extends Enemy {
  readonly def: EnemyDef = { id: 'ember_mite', hp: 12, speed: 92, r: 4, poise: 4, mass: 0.5 };
  zig = Math.random() * 6;
  readonly boom: EnemyAttack = {
    id: 'boom', windup: 520, active: 60, recovery: 0, cooldown: 0, range: 34, tokenCost: 1, sfxWindup: 'mite_fuse',
    anim: { windup: 'windup', attack: 'attack' },
    tele: (e) => ({ kind: 'circle', x: e.x, y: e.y, r: 30 }),
    onActive: (e, w) => {
      w.sfx('explosion_small', e.x, e.y); w.shake(0.15);
      w.addHitbox({ team: 1, shape: () => ({ k: 'circle', x: e.x, y: e.y, r: 30 }), life: 0.06, info: { amount: e.dmg(14), team: 1, weight: 'heavy', kb: 260, poise: 100, source: e, kick: 2, kind: 'enemy' } });
      w.burst(e.x, e.y - 4, 22, 0xffb45c, 180);
      w.ring(e.x, e.y, 30, 'hazard');
      // also hurts other enemies a little (combination play)
      for (const o of w.enemies()) if (o !== e && Math.hypot(o.x - e.x, o.y - e.y) < 30 + o.hurtR) w.damage(o, { amount: 10, team: 0, weight: 'light', kb: 200, dirX: o.x - e.x, dirY: o.y - e.y, noTrigger: true, canCrit: false });
      e.hp = 0; e.dead = true; e.setState('dead'); e.deathMs = 900; w.releaseToken(e);
    },
  };
  constructor(x: number, y: number) { super(x, y); this.init(); }
  // a mite's fuse is not interrupted by flinching once lit — kill it to stop it
  override onFlinch(w: World, s: boolean) { if (this.state !== 'windup') super.onFlinch(w, s); }
  think(w: World, dt: number) {
    const p = w.player!, d = this.distToPlayer(w);
    if (this.tryAttack(w, this.boom)) return;
    this.zig += dt * 7;
    // far: converge on a personal flank point around the player; near: dive straight in with a zig-zag
    let tx = p.x, ty = p.y;
    if (d > 70) { const fa = Math.atan2(this.y - p.y, this.x - p.x) + Math.sin(this.id * 2.4) * 1.1; tx = p.x + Math.cos(fa) * 45; ty = p.y + Math.sin(fa) * 45; }
    const a = Math.atan2(ty - this.y, tx - this.x) + Math.sin(this.zig) * 0.6;
    this.steer(w, this.x + Math.cos(a) * 30, this.y + Math.sin(a) * 30, this.def.speed, dt, 14);
  }
}
