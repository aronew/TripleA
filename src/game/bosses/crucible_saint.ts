/**
 * BOSS — crucible_saint, warden of the Ashkar Circuit gate core.
 *
 * Learnable fixed cycles (one attack at a time, 0.9–1.3 s gaps):
 *  P1  slam → volley → pour → slam → summon → volley
 *  P2  rain → slam×2 → spiral → vents → cross-pour → summon        (≤ 50 % hp)
 * Every attack is telegraphed for ≥ 650 ms. Weak point: the crucible core in the chest is EXPOSED (bright, +75 % damage)
 * during the recovery after slams, summon and rain — the reward window for reading the pattern. Phase change: 1.8 s
 * invulnerable cinematic beat (boss_phase, shake, flash, enemy bullets cleared, `cinematic` focus for the camera).
 * Arena: 6 vents in a ring (r 120) around the spawn point; vents erupt in alternating halves (telegraph 900 ms).
 */
import { Enemy, type EnemyAttack, type EnemyDef } from '../enemies/base';
import type { World } from '../world';
import { placeShape } from '../../engine/shapes';
import { BULLET_SPEED, fanAngles, ringAngles, laneTeles, volley } from '../enemies/patterns';
import { PortalQueue } from '../enemies/director';
import type { BossBarView } from '../../ui/types';

export const SAINT = {
  hp: 2600, phase2At: 0.5, introMs: 2400, transitionMs: 1800, weakMult: 1.75,
  slamRing: 128, slamRingT: 0.42, slamDashLead: 0.4,
  volleyN: 7, volleyStep: (14 * Math.PI) / 180, volleyWaves: 3, volleyGapMs: 600,
  spiralN: 20, spiralGap: 4, rainSpacing: 32, rainR: 14, rainCols: 7, rainRows: 5, rainWaveMs: 700,
  pourLen: 170, pourHalfW: 9, ventR: 22, ventRing: 120, maxAdds: 4,
};
/** chest crucible height above the feet (matches the baked sheet's chest core) */
export const CORE_Y = 72;
const P1 = ['slam', 'volley', 'pour', 'slam', 'summon', 'volley'];
const P2 = ['rain', 'slam2', 'spiral', 'vents', 'pour2', 'summon'];

type Phase = 'intro' | 'p1' | 'transition' | 'p2';

export class CrucibleSaint extends Enemy {
  readonly def: EnemyDef = { id: 'crucible_saint', hp: SAINT.hp, speed: 24, r: 20, armor: 0, poise: 99999, heavy: true, kbResist: 1, mass: 40, material: 'metal' };
  readonly name = 'The Crucible Saint';
  readonly title = 'Warden of the Ashkar Gate';
  phase: Phase = 'intro'; phaseMs = 0; seq = 0; combo = 0;
  exposedMs = 0; bonusDealt = 0; lastHp = SAINT.hp; spawnT = -1;
  homeX: number; homeY: number;
  vents: Array<{ x: number; y: number }> = [];
  ventHalf = 0;
  portals: PortalQueue | null = null;
  adds: Enemy[] = [];
  /** camera focus request during intro/transition (lab/run scene may honour it) */
  cinematic: { x: number; y: number; until: number } | null = null;
  log: Array<{ t: number; ev: string }> = [];
  pourA: number[] = [];

  constructor(x: number, y: number) {
    super(x, y); this.init();
    this.hurtR = 26; this.hurtY = 30; this.cooldown = 0;
    this.homeX = x; this.homeY = y;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; this.vents.push({ x: x + Math.cos(a) * SAINT.ventRing, y: y + Math.sin(a) * SAINT.ventRing * 0.75 }); }
  }
  get exposed() { return this.exposedMs > 0; }
  override invulnerable(w: World) { return this.dead || this.phase === 'intro' || this.phase === 'transition' || super.invulnerable(w); }
  override armored() { return true; }
  override onFlinch() { /* bosses never flinch */ }

  // ------------------------------------------------------------ attacks
  private slamAt(e: Enemy) { return [e.x + Math.cos(e.aimA) * 26, e.y + Math.sin(e.aimA) * 18] as const; }
  private mkSlam(id: string, windup: number): EnemyAttack {
    return {
      id, windup, active: 400, recovery: 1100, cooldown: 900, range: 999, tokenCost: 0,
      anim: { windup: 'windup_slam', attack: 'attack_slam' }, sfxWindup: 'enemy_windup_heavy', windupLight: 0xf5822a, trackUntil: 350,
      tele: (e) => { const [cx, cy] = this.slamAt(e); return [{ kind: 'ring', x: cx, y: cy, r: SAINT.slamRing, r0: SAINT.slamRing - 5 }, { kind: 'circle', x: cx, y: cy, r: 40 }]; },
      onActive: (e, w) => {
        const [cx, cy] = this.slamAt(e);
        w.sfx('boss_slam', cx, cy); w.sfx('shockwave', cx, cy); w.shake(0.45);
        const protectFrom = w.time - SAINT.slamDashLead, t0 = w.time;
        w.addHitbox({ team: 1, shape: () => ({ k: 'circle', x: cx, y: cy, r: 40 }), life: 0.1, dashProtectFrom: protectFrom, info: { amount: e.dmg(24), team: 1, weight: 'heavy', kb: 280, poise: 100, source: e, kick: 3, kind: 'enemy' } });
        const ring = () => { const r = 40 + Math.min(1, (w.time - t0) / SAINT.slamRingT) * (SAINT.slamRing - 40); return { k: 'ring' as const, x: cx, y: cy, r0: r - 5, r1: r }; };
        w.addHitbox({ team: 1, shape: ring, life: SAINT.slamRingT, dashProtectFrom: protectFrom, info: { amount: e.dmg(14), team: 1, weight: 'heavy', kb: 200, poise: 100, source: e, kick: 2, kind: 'enemy' } });
        w.telegraphs.push({ kind: 'ring', x: cx, y: cy, r: 40, r0: 35, progress: 1, t: 0, dur: SAINT.slamRingT, done: false, linger: 0, scheme: 'enemy', grow: [40, SAINT.slamRing, t0] } as any);
        w.burst(cx, cy, 26, 0xf5822a, 200);
        this.expose(this.combo2 > 0 ? 0 : 1300);
      },
    };
  }
  readonly slam = this.mkSlam('slam', 850);
  readonly slamFast = { ...this.mkSlam('slam2', 650), recovery: 500, cooldown: 300 };
  readonly volleyA: EnemyAttack = {
    id: 'volley', windup: 700, active: SAINT.volleyGapMs * SAINT.volleyWaves, recovery: 700, cooldown: 900, range: 999, tokenCost: 0,
    sfxWindup: 'enemy_windup', windupLight: 0xf5822a, trackUntil: 250,
    tele: (e) => laneTeles(e.x, e.y - 24, fanAngles(e.aimA, SAINT.volleyN, SAINT.volleyStep), 120, 2),
    onActiveStep: (e, w, t) => {
      const k = Math.floor(t / SAINT.volleyGapMs);
      if (k >= SAINT.volleyWaves || (e as CrucibleSaint).combo === k + 1) return;
      (e as CrucibleSaint).combo = k + 1;
      // critique r1: alternating half-step waves put a dodger back into an un-telegraphed lane. All waves now repeat the
      // telegraphed lanes exactly: stand in a gap, or dash through one wave and settle in a gap.
      volley(w, e, e.x, e.y - 24, fanAngles(e.aimA, SAINT.volleyN, SAINT.volleyStep), BULLET_SPEED.mid, e.dmg(10));
    },
  };
  readonly spiral: EnemyAttack = {
    id: 'spiral', windup: 750, active: 900, recovery: 700, cooldown: 900, range: 999, tokenCost: 0,
    sfxWindup: 'enemy_windup_heavy', windupLight: 0xf5822a,
    tele: (e) => { const s = e as CrucibleSaint; s.pourA = [e.aimA + Math.PI * (0.35 + Math.random() * 0.3) * (Math.random() < 0.5 ? 1 : -1)]; return [{ kind: 'circle', x: e.x, y: e.y - 24, r: 20 }, ...laneTeles(e.x, e.y - 24, ringAngles(SAINT.spiralN, s.pourA[0], SAINT.spiralGap), 110, 2)]; },
    onActiveStep: (e, w, t) => {
      const s = e as CrucibleSaint, k = t < 450 ? 0 : 1;
      if (s.combo === k + 1) return; s.combo = k + 1;
      // two rings; the gap rotates 36° between them (walk with it)
      volley(w, e, e.x, e.y - 24, ringAngles(SAINT.spiralN, s.pourA[0] + k * 0.63, SAINT.spiralGap), BULLET_SPEED.slow, e.dmg(10), 3.6);
    },
  };
  private mkPour(id: string, cross: boolean): EnemyAttack {
    return {
      id, windup: cross ? 900 : 950, active: 120, recovery: 800, cooldown: 900, range: 999, tokenCost: 0,
      anim: { windup: 'windup_pour', attack: 'attack_pour' }, sfxWindup: 'enemy_windup_heavy', windupLight: 0xf5822a,
      tele: (e) => { const s = e as CrucibleSaint; s.pourA = cross ? [0, 1, 2, 3].map((i) => e.aimA + Math.PI / 4 + (i * Math.PI) / 2) : [-0.6, 0, 0.6].map((o) => e.aimA + o); return s.pourA.map((a) => ({ kind: 'lane' as const, x: e.x, y: e.y, angle: a, r: SAINT.pourLen, r0: SAINT.pourHalfW })); },
      onActive: (e, w) => {
        w.sfx('projectile_impact', e.x, e.y); w.shake(0.2);
        for (const a of (e as CrucibleSaint).pourA) {
          w.addHitbox({ team: 1, shape: () => placeShape({ k: 'rect', len: SAINT.pourLen, hw: SAINT.pourHalfW }, e.x, e.y, a), life: 0.12, info: { amount: e.dmg(16), team: 1, weight: 'heavy', kb: 160, poise: 100, source: e, kick: 2, kind: 'enemy' } });
          // molten line stays 3 s as burning ground: denies the lane, readable (hazard scheme), low tick damage
          for (let d = 30; d <= SAINT.pourLen; d += 18) w.addArea({ x: e.x + Math.cos(a) * d, y: e.y + Math.sin(a) * d, r: 9, team: 1, life: 3, tick: 0.5, dmg: 2, status: 'burn', scheme: 'hazard' });
        }
      },
    };
  }
  readonly pour = this.mkPour('pour', false);
  readonly pourX = this.mkPour('pour2', true);
  readonly summon: EnemyAttack = {
    id: 'summon', windup: 900, active: 200, recovery: 1300, cooldown: 900, range: 999, tokenCost: 0,
    anim: { windup: 'windup_summon', attack: 'attack_summon' }, sfxWindup: 'boss_roar',
    tele: (e) => ({ kind: 'circle', x: e.x, y: e.y, r: 30, scheme: 'hazard' }),
    onActive: (e, w) => {
      const s = e as CrucibleSaint, alive = s.adds.filter((a) => !a.dead).length;
      const ids = s.phase === 'p2' ? ['cinder_husk', 'cinder_husk', 'ember_mite', 'ember_mite'] : ['cinder_husk', 'cinder_husk'];
      ids.slice(0, Math.max(0, SAINT.maxAdds - alive)).forEach((id, i) => { const a = (i / ids.length) * Math.PI * 2 + w.time; s.portals!.open(id, s.homeX + Math.cos(a) * 90, s.homeY + Math.sin(a) * 70, 750, (en) => s.adds.push(en)); });
      if (s.phase === 'p1') s.erupt(w, 900);
      s.expose(1500);
    },
  };
  readonly rain: EnemyAttack = {
    id: 'rain', windup: 700, active: SAINT.rainWaveMs * 2 + 200, recovery: 1200, cooldown: 900, range: 999, tokenCost: 0,
    anim: { windup: 'windup_molten_rain', attack: 'attack_molten_rain' }, sfxWindup: 'boss_roar',
    tele: (e) => ({ kind: 'circle', x: e.x, y: e.y - 30, r: 18 }),
    onActive: (e, w) => { (e as CrucibleSaint).rainWave(w, 0); (e as CrucibleSaint).expose(SAINT.rainWaveMs * 2 + 1200); },
    onActiveStep: (e, w, t) => { const s = e as CrucibleSaint; if (t >= SAINT.rainWaveMs && s.combo === 0) { s.combo = 1; s.rainWave(w, 1); } },
  };
  readonly ventsA: EnemyAttack = {
    id: 'vents', windup: 400, active: 1100, recovery: 600, cooldown: 700, range: 999, tokenCost: 0, sfxWindup: 'enemy_windup',
    onActive: (e, w) => { (e as CrucibleSaint).erupt(w, 900); },
    onActiveStep: (e, w, t) => { const s = e as CrucibleSaint; if (t >= 1000 && s.combo === 0) { s.combo = 1; s.erupt(w, 900); } },
  };

  /** checkerboard of molten drops around the player's position; parity alternates per wave. Safe cells: 18 px radius. */
  rainWave(w: World, parity: number) {
    const p = w.player!, S = SAINT.rainSpacing;
    const ox = Math.round(this.rainOX ?? p.x), oy = Math.round(this.rainOY ?? p.y);
    if (parity === 0) { this.rainOX = ox; this.rainOY = oy; }
    for (let j = 0; j < SAINT.rainRows; j++) for (let i = 0; i < SAINT.rainCols; i++) {
      if ((i + j + parity) % 2) continue;
      const x = ox + (i - (SAINT.rainCols - 1) / 2) * S, y = oy + (j - (SAINT.rainRows - 1) / 2) * S;
      if (w.grid.overlaps(x, y, 2, 'shot')) continue;
      w.lob(1, x, y - 120, x, y, 0.9, { amount: this.dmg(14), team: 1, weight: 'heavy', kb: 120, poise: 100, kick: 1.5, kind: 'enemy' }, SAINT.rainR, undefined, this);
    }
    if (parity === 1) { this.rainOX = this.rainOY = undefined; }
    w.sfx('enemy_lob', ox, oy);
  }
  rainOX?: number; rainOY?: number;

  /** vents in alternating halves: telegraph `warn` ms, then a burst + 2 s burning ground */
  erupt(w: World, warn: number) {
    const half = this.ventHalf++ % 2;
    this.vents.forEach((v, i) => {
      if (i % 2 !== half) return;
      w.telegraph({ kind: 'circle', x: v.x, y: v.y, r: SAINT.ventR, dur: warn / 1000, scheme: 'hazard' } as any);
      const t0 = w.time;
      w.addHitbox({ team: 1, life: warn / 1000 + 0.12, shape: () => (w.time - t0 < warn / 1000 ? { k: 'circle', x: -9999, y: -9999, r: 0 } : { k: 'circle', x: v.x, y: v.y, r: SAINT.ventR }), info: { amount: this.dmg(12), team: 1, weight: 'heavy', kb: 160, poise: 100, source: this, kind: 'enemy' } });
      setTimeoutGame(w, warn / 1000, () => { w.sfx('explosion_small', v.x, v.y); w.burst(v.x, v.y - 4, 18, 0xf5822a, 160); w.addArea({ x: v.x, y: v.y, r: SAINT.ventR - 4, team: 1, life: 2, tick: 0.5, dmg: 2, status: 'burn', scheme: 'hazard' }); });
    });
  }

  expose(ms: number) { if (ms > 0) { this.exposedMs = Math.max(this.exposedMs, ms); } }

  // ------------------------------------------------------------ main loop
  override update(w: World, dt: number) {
    if (!this.portals) this.portals = new PortalQueue(w);
    if (this.spawnT < 0) { this.spawnT = w.time; w.sfx('boss_intro', this.x, this.y); this.cinematic = { x: this.x, y: this.y - 30, until: w.time + SAINT.introMs / 1000 }; this.log.push({ t: w.time, ev: 'intro' }); }
    this.portals.update(dt);
    stepTimers(w);
    this.phaseMs += dt * 1000;
    if (this.exposedMs > 0) this.exposedMs -= dt * 1000;
    // weak point bonus (applied on top of whatever the hit dealt)
    if (this.hp < this.lastHp && this.exposed && !this.dead) {
      const extra = Math.round((this.lastHp - this.hp) * (SAINT.weakMult - 1));
      this.hp -= extra; this.bonusDealt += extra;
      if (extra > 0) w.number(this.x, this.y - 70, extra, true, false, '#ffe1a0');
      if (this.hp <= 0) { this.hp = 1; w.damage(this, { amount: 1, team: 0, weight: 'tick', canCrit: false, noTrigger: true }); }
    }
    // phase gate: clamp at the threshold, then the cinematic beat
    if (this.phase === 'p1' && this.hp <= this.maxHp * SAINT.phase2At) {
      this.hp = Math.ceil(this.maxHp * SAINT.phase2At);
      if (this.state === 'windup' || this.state === 'active' || this.state === 'recover') this.cancelAttack(w);
      this.setState('spawn'); this.atk = null; // 'spawn' state: draw() plays animT (the non-loop phase2 transform) from frame 0
      this.phase = 'transition'; this.phaseMs = 0; this.seq = 0; this.exposedMs = 0;
      w.sfx('boss_phase', this.x, this.y); w.shake(0.7); w.hitstop(6);
      w.renderer.flash = 0.8;
      w.projectiles = w.projectiles.filter((p) => p.team === 0 || !!p.lob);
      this.cinematic = { x: this.x, y: this.y - 30, until: w.time + SAINT.transitionMs / 1000 };
      this.log.push({ t: w.time, ev: 'transition' });
    }
    this.lastHp = this.hp;
    if (this.phase === 'intro') { this.brake(dt); this.physics(w, dt); if (this.phaseMs >= SAINT.introMs) { this.phase = 'p1'; this.phaseMs = 0; this.setState('idle'); this.cooldown = 600; w.sfx('boss_roar', this.x, this.y); this.log.push({ t: w.time, ev: 'p1' }); } return; }
    if (this.phase === 'transition') {
      this.brake(dt); this.physics(w, dt); this.animT += dt * 1000;
      if (Math.random() < dt * 40) w.particle(this.x + (Math.random() - 0.5) * 40, this.y - Math.random() * 60, 0, -60, 0.6, 0xf5822a, 2, { glow: true });
      if (this.phaseMs >= SAINT.transitionMs) { this.setState('idle'); this.phase = 'p2'; this.phaseMs = 0; this.cooldown = 500; w.sfx('boss_roar', this.x, this.y); this.log.push({ t: w.time, ev: 'p2' }); }
      return;
    }
    const prev = this.state;
    super.update(w, dt);
    if (prev !== 'windup' && this.state === 'windup') this.log.push({ t: w.time, ev: 'atk:' + this.atk?.id });
    if (this.dead && !this.log.some((l) => l.ev === 'death')) { this.log.push({ t: w.time, ev: 'death' }); w.sfx('boss_death', this.x, this.y); w.shake(0.8); for (const a of this.adds) if (!a.dead) w.damage(a, { amount: 9999, team: 0, weight: 'tick', canCrit: false, noTrigger: true }); }
  }

  attackFor(id: string): EnemyAttack {
    return ({ slam: this.slam, slam2: this.slamFast, volley: this.volleyA, spiral: this.spiral, pour: this.pour, pour2: this.pourX, summon: this.summon, rain: this.rain, vents: this.ventsA } as Record<string, EnemyAttack>)[id];
  }
  think(w: World, dt: number) {
    const p = w.player!, d = this.distToPlayer(w);
    const cyc = this.phase === 'p2' ? P2 : P1;
    let id = cyc[this.seq % cyc.length];
    if (id === 'summon' && this.adds.filter((a) => !a.dead).length >= SAINT.maxAdds) id = this.phase === 'p2' ? 'vents' : 'volley';
    if (this.combo2 > 0) id = 'slam2';
    const a = this.attackFor(id);
    // slams need the player near; otherwise lumber in (never more than ~3 s: then skip the slam)
    const needNear = id === 'slam' || id === 'slam2';
    if (!needNear || d < 96 || this.waitMs > 2600) {
      this.combo = 0;
      if (this.tryAttack(w, a)) {
        this.waitMs = 0;
        if (id === 'slam2') { this.combo2 = this.combo2 > 0 ? 0 : 1; if (this.combo2) this.cooldown = 0; }
        if (!this.combo2) this.seq++;
        if (needNear && d >= 96) { /* reached the time limit: slam where he stands (ring still reaches 128 px) */ }
        return;
      }
    }
    this.waitMs += dt * 1000;
    // drift toward the player but stay near the arena centre
    const hx = this.homeX - this.x, hy = this.homeY - this.y, far = Math.hypot(hx, hy) > 80;
    const tx = far ? this.homeX : p.x, ty = far ? this.homeY : p.y;
    if (d > 50 || far) this.steer(w, tx, ty, this.def.speed * (this.phase === 'p2' ? 1.3 : 1), dt, 3); else this.brake(dt);
  }
  combo2 = 0; waitMs = 0;
  /** V-020: phase2 transform during the beat; in P2 every key resolves `<key>2` first (resolveAnim falls back) */
  override animKeys(): string[] {
    if (this.phase === 'transition') return ['phase2', 'idle2', 'idle'];
    const k = super.animKeys();
    return this.phase === 'p2' ? k.flatMap((x) => [x + '2', x]) : k;
  }
  override tryAttack(w: World, a: EnemyAttack) {
    // boss attacks ignore range/tokens but keep the on-screen + cooldown rules
    if (this.cooldown > 0 || w.player!.dead) return false;
    if (!w.camera.inView(this.x, this.y, -40)) return false;
    return super.tryAttack(w, a);
  }

  override draw(w: World, alpha: number) {
    super.draw(w, alpha);
    if (this.dead) return;
    const x = this.ix(alpha), y = this.iy(alpha) - CORE_Y, R = w.renderer;
    // crucible core: dim ember while shut, white-hot pulsing + light while exposed (weak point)
    const ex = this.exposed, pulse = 0.5 + 0.5 * Math.sin(w.time * 14);
    R.drawRect(Math.round(x - 3), Math.round(y - 3), 6, 6, ex ? 0xfff1d0 : 0x7a2a1a, { layer: 2, glow: ex });
    if (ex) { R.drawRect(Math.round(x - 5), Math.round(y - 5), 10, 1, 0xffe1a0, { layer: 2, glow: true, alpha: pulse }); R.drawRect(Math.round(x - 5), Math.round(y + 4), 10, 1, 0xffe1a0, { layer: 2, glow: true, alpha: pulse }); R.light(x, y, 60, 0xffd27a, 0.8 + 0.4 * pulse); }
    for (const v of this.vents) { R.drawRect(Math.round(v.x - 6), Math.round(v.y - 1), 12, 3, 0x2a1810, { layer: 1 }); R.drawRect(Math.round(v.x - 4), Math.round(v.y), 8, 1, 0xb7462a, { layer: 1, glow: true }); }
  }

  bossBar(w: World): BossBarView {
    return { name: this.name, title: this.title, hp: this.hp, maxHp: this.maxHp, phase: this.phase === 'p2' ? 2 : 1, phases: 2, thresholds: [SAINT.phase2At], introT: this.spawnT < 0 ? 0 : w.time - this.spawnT };
  }
}

// ---------------------------------------------------------------- game-time timers (pause/hitstop safe)
const timers = new WeakMap<World, Array<{ at: number; fn: () => void }>>();
function setTimeoutGame(w: World, s: number, fn: () => void) { let L = timers.get(w); if (!L) timers.set(w, (L = [])); L.push({ at: w.time + s, fn }); }
function stepTimers(w: World) { const L = timers.get(w); if (!L) return; const due = L.filter((t) => t.at <= w.time); if (!due.length) return; timers.set(w, L.filter((t) => t.at > w.time)); for (const t of due) t.fn(); }
