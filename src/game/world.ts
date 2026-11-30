/**
 * World: entities, map collision, hitboxes, projectiles, ground areas, telegraphs, FX, damage pipeline,
 * attack tokens, triggers, camera/hit-stop/audio hooks. See docs/agents/engine.md for the public API.
 */
import { TILE, type LogicalMap, type StatusId, type DamageType } from '../shared/types';
import { CollisionGrid } from '../engine/collision';
import { Camera } from '../engine/camera';
import type { GameLoop } from '../engine/loop';
import { Layer, type Renderer, type DecalOpts } from '../engine/render/renderer';
import { shapeHitsCircle, shapeBounds, type Shape } from '../engine/shapes';
import { Rng } from '../engine/rng';
import { Actor, type Team } from './entity';
import { computeDamage, applyPoise, hitstopFrames, type HitWeight } from './combat/damage';
import { TriggerSystem } from './combat/triggers';
import { projSprite, angIndex, type Baked } from './vfx';
import { c } from '../art/core/palette';
import { audio } from '../audio';
import { getVfxSheet } from '../art/vfx';
import { getCharacterSheet } from '../art/characters';
import { resolveAnim, frameAt } from './anim';
import { settings } from '../ui';
import type { Player } from './player';
import { Atmosphere } from './atmosphere';

export interface DamageInfo {
  amount: number;
  team: Team;
  weight: HitWeight;
  type?: DamageType;
  source?: Actor | null;
  poise?: number;
  kb?: number;
  dirX?: number; dirY?: number;
  canCrit?: boolean; forceCrit?: boolean;
  critBonus?: number;
  hitstop?: number;
  kick?: number; shake?: number;
  status?: { id: StatusId; chance: number; stacks?: number };
  noTrigger?: boolean;
  /** world time the attack became active (perfect-dodge fairness) */
  activeAt?: number;
  kind?: string;
  sfx?: string;
}
export interface DamageResult { dealt: number; crit: boolean; killed: boolean; stagger: boolean; flinch: boolean; dodged: boolean; blocked?: boolean }

export interface Hitbox {
  team: Team;
  shape: () => Shape;
  info: DamageInfo;
  life: number; // s remaining
  hit: Map<number, number>; // target id -> time hit (s)
  rehit?: number;
  onHit?: (t: Actor, r: DamageResult) => void;
  dodgeable?: boolean;
  /** a player whose dash STARTED at or after this world time is immune to this hitbox (dash protects from dash start
   *  until the hitbox expires, e.g. until a travelling ring front has passed) */
  dashProtectFrom?: number;
}

export interface Telegraph extends DecalOpts { t: number; dur: number; done: boolean; linger: number }

export interface Projectile {
  team: Team; x: number; y: number; px: number; py: number; vx: number; vy: number;
  r: number; life: number; kind: string; info: DamageInfo; pierce: number; hit: Set<number>;
  lob?: { sx: number; sy: number; tx: number; ty: number; dur: number; t: number; h: number; tele: Telegraph };
  onLand?: (w: World, p: Projectile) => void;
  light?: [number, number, number];
  dead?: boolean; t: number; source?: Actor | null; returnTo?: Actor | null;
  /** player bullet visuals: tracer length px, colour, width, height above ground */
  tracer?: number; color?: number; width?: number; z?: number; vfx?: string;
}

export interface Area { x: number; y: number; r: number; team: Team; life: number; max: number; tick: number; tickT: number; dmg: number; status?: StatusId; scheme: 'hazard' | 'void' | 'player'; pull?: number; hit?: Set<number> }

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: number; size: number; drag: number; glow: boolean; streak: boolean }
interface SpriteFx { b: Baked[]; x: number; y: number; t: number; frameMs: number; layer: Layer; glow: boolean; sortY: number }
interface DmgNum { key: number; sum: number; x: number; y: number; text: string; t: number; crit: boolean; player: boolean; color: string }

const hex = (s: string) => parseInt(s.slice(1), 16);

export class World {
  grid: CollisionGrid;
  camera = new Camera();
  rng = new Rng(77);
  actors: Actor[] = [];
  player: Player | null = null;
  hitboxes: Hitbox[] = [];
  projectiles: Projectile[] = [];
  areas: Area[] = [];
  telegraphs: Telegraph[] = [];
  particles: Particle[] = [];
  fx: SpriteFx[] = [];
  numbers: DmgNum[] = [];
  triggers = new TriggerSystem();
  tokens = { cap: 3, used: new Map<number, number>() };
  time = 0; // game seconds
  realTime = 0;
  debugHitboxes = false;
  stats = { dealt: 0, taken: 0, kills: 0, perfectDodges: 0, log: [] as Array<{ t: number; d: number }> };
  onKill: ((a: Actor) => void) | null = null;

  constructor(public map: LogicalMap, public renderer: Renderer, public loop: GameLoop) {
    this.grid = new CollisionGrid(map.w, map.h, map.cells);
    this.camera.bounds = { x0: 0, y0: -72, x1: map.w * TILE, y1: map.h * TILE };
  }

  // ------------------------------------------------------------ hooks
  sfx(id: string, x?: number, y?: number, opts: { pitch?: number; volume?: number } = {}) {
    try { audio.play(id, { x, y, ...opts }); } catch { /* audio optional */ }
  }
  sfxStop(id: string, fadeMs = 80) { try { (audio as any).stop?.(id, fadeMs); } catch { /* optional */ } }
  hitstop(frames: number) { this.loop.hitstop(frames); }
  kick(dx: number, dy: number, px: number) { this.camera.kick(dx, dy, px); }
  shake(a: number) { this.camera.shake(a); }

  add<T extends Actor>(a: T): T { this.actors.push(a); return a; }
  enemies(): Actor[] { return this.actors.filter((a) => a.team === 1 && !a.dead); }

  /** Attack tokens: at most `cap` cost units of enemies commit to attacks at once. */
  requestToken(a: Actor, cost = 1): boolean {
    if (this.tokens.used.has(a.id)) return true;
    let u = 0; for (const v of this.tokens.used.values()) u += v;
    if (u + cost > this.tokens.cap) return false;
    this.tokens.used.set(a.id, cost); return true;
  }
  /** Remove all enemies and everything they left behind (lobs, puddles, hitboxes, telegraphs, tokens). */
  clearEnemies() {
    for (const a of this.actors) if (a.team === 1) a.remove = true;
    this.projectiles = this.projectiles.filter((p) => p.team === 0);
    this.areas = this.areas.filter((a) => a.team === 0);
    this.hitboxes = this.hitboxes.filter((h) => h.team === 0);
    this.telegraphs = [];
    this.tokens.used.clear();
    if (this.player) for (const id of ['burn', 'shock', 'rend', 'slow'] as StatusId[]) this.player.statuses.clear(id);
  }
  requestTokenPeek(a: Actor, cost = 1): boolean { if (this.tokens.used.has(a.id)) return true; let u = 0; for (const v of this.tokens.used.values()) u += v; return u + cost <= this.tokens.cap; }
  releaseToken(a: Actor) { this.tokens.used.delete(a.id); }

  telegraph(d: DecalOpts & { dur: number }): Telegraph {
    const hc = settings.get().highContrastTelegraphs;
    const t: Telegraph = { ...d, scheme: d.scheme ?? (hc ? 'enemyHC' : 'enemy'), t: 0, done: false, linger: 0.09 };
    this.telegraphs.push(t); return t;
  }

  addHitbox(h: Omit<Hitbox, 'hit'>): Hitbox { const hb = { ...h, info: { ...h.info, activeAt: h.info.activeAt ?? this.time }, hit: new Map() }; this.hitboxes.push(hb); return hb; }

  /** Pooled: dead projectiles are recycled (high bullet counts without GC churn). */
  spawnProjectile(p: Omit<Projectile, 'px' | 'py' | 'hit' | 't'>): Projectile {
    const q = this.projPool.pop() ?? ({ hit: new Set<number>() } as Projectile);
    const hit = q.hit; hit.clear();
    for (const k of Object.keys(q)) (q as any)[k] = undefined;
    Object.assign(q, p, { px: p.x, py: p.y, hit, t: 0, dead: false });
    this.projectiles.push(q); return q;
  }
  private projPool: Projectile[] = [];
  /** ground marks (scorch / bullet decals), pooled ring buffer */
  marks: Array<{ x: number; y: number; t: number; s: number }> = [];
  shells: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; rest: boolean; rot: number }> = [];
  scorch(x: number, y: number, s = 1) { if (this.marks.length > 90) this.marks.shift(); this.marks.push({ x, y, t: 0, s }); }
  ejectShell(x: number, y: number, aim: number) {
    if (this.shells.length > 80) this.shells.shift();
    const side = Math.cos(aim) >= 0 ? -1 : 1; // eject to the right of the gun, backwards
    const a = aim + Math.PI * 0.6 * side;
    const sp = this.rng.range(50, 80);
    this.shells.push({ x, y, z: 8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, vz: this.rng.range(50, 80), t: 0, rest: false, rot: 0 });
  }
  muzzleFlash(x: number, y: number, aim: number, size: 'small' | 'big' | 'arc', core: number, arch?: string) {
    // hunter-vfx muzzle sheet (16 dirs a<i>, origin = muzzle) when available
    if (arch) {
      const sh = getVfxSheet(`muzzle_${arch}`);
      const gi = ((Math.round(aim / (Math.PI / 8)) % 16) + 16) % 16;
      const an = sh.name.startsWith('TEMP:') ? null : sh.anims[`a${gi}`]?.side;
      if (an) { this.fx.push({ b: an.frames.map((f) => ({ canvas: f as HTMLCanvasElement, ox: an.ox, oy: an.oy })), x, y, t: 0, frameMs: 35, layer: Layer.Over, glow: true, sortY: y }); this.flashes.push({ x, y, t: 0.05, r: size === 'big' ? 60 : 40, c: size === 'arc' ? core : 0xffd08a }); return; }
    }
    const L = size === 'big' ? 9 : 6;
    const ca = Math.cos(aim), sa = Math.sin(aim);
    for (let i = 0; i < L; i++) this.particle(x + ca * i, y + sa * i, ca * 30, sa * 30, 0.05, i < 2 ? 0xffffff : size === 'arc' ? 0xa6f0f7 : 0xffe1a0, i < L / 2 ? 2 : 1, { drag: 0 });
    if (size !== 'small') for (const s of [-1, 1]) for (let i = 1; i < 4; i++) this.particle(x + ca * 2 - sa * i * s, y + sa * 2 + ca * i * s, 0, 0, 0.04, 0xffe1a0, 1, { drag: 0 });
    this.flashes.push({ x, y, t: 0.05, r: size === 'big' ? 60 : 40, c: size === 'arc' ? core : 0xffd08a });
    // bright 2-frame star at the muzzle so every shot reads in stills
    const st = size === 'big' ? [projSprite('spark', 0, 0), projSprite('spark', 0, 1)] : [projSprite('spark', 0, 1), projSprite('spark', 0, 2)];
    this.fx.push({ b: st, x: x + ca * 2, y: y + sa * 2, t: 0, frameMs: 28, layer: Layer.Over, glow: true, sortY: y });
  }
  flashes: Array<{ x: number; y: number; t: number; r: number; c: number }> = [];
  /** bullet impact: spark streaks back along the shot + a small ground decal */
  impact(x: number, y: number, ang: number, big = false) {
    for (let k = 0; k < (big ? 8 : 4); k++) { const a = ang + Math.PI + this.rng.range(-0.9, 0.9), s = this.rng.range(80, big ? 260 : 180); this.particle(x, y, Math.cos(a) * s, Math.sin(a) * s, this.rng.range(0.08, 0.18), k % 2 ? 0xa6f0f7 : 0xfff7de, 1, { streak: true, drag: 10 }); }
    this.scorch(x, y + 4, big ? 2 : 1);
  }
  beams: Array<{ x0: number; y0: number; x1: number; y1: number; w: number; t: number; max: number }> = [];
  beamFx(x0: number, y0: number, x1: number, y1: number, w: number, life: number) { this.beams.push({ x0, y0, x1, y1, w, t: life, max: life }); this.renderer.light((x0 + x1) / 2, (y0 + y1) / 2, 90, 0x4fd2e6, 1.2); }
  arcFx(x0: number, y0: number, x1: number, y1: number) {
    const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6));
    let px = x0, py = y0;
    for (let k = 1; k <= n; k++) {
      const t = k / n, j = k === n ? 0 : 3;
      const nx = x0 + (x1 - x0) * t + this.rng.range(-j, j), ny = y0 + (y1 - y0) * t + this.rng.range(-j, j);
      this.beams.push({ x0: px, y0: py, x1: nx, y1: ny, w: 2, t: 0.11, max: 0.11 });
      px = nx; py = ny;
    }
  }
  /** Lobbed enemy projectile with a landing telegraph that fills during flight. */
  lob(team: Team, sx: number, sy: number, tx: number, ty: number, dur: number, info: DamageInfo, splashR: number, onLand?: (w: World, p: Projectile) => void, source?: Actor) {
    const tele = this.telegraph({ kind: 'circle', x: tx, y: ty, r: splashR, dur });
    return this.spawnProjectile({ team, x: sx, y: sy, vx: 0, vy: 0, r: splashR, life: dur + 0.1, kind: 'enemy_glob', info, pierce: 0, lob: { sx, sy, tx, ty, dur, t: 0, h: 46, tele }, onLand, light: [28, 0xf5822a, 0.8], source });
  }
  playerBolt(x: number, y: number, a: number, speed: number, dmg: number) {
    this.spawnProjectile({ team: 0, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: 3, life: 0.8, kind: 'coil_bolt', info: { amount: dmg, team: 0, weight: 'light', kb: 60, poise: 4, noTrigger: true }, pierce: 0, light: [16, 0x4fd2e6, 0.7], source: this.player });
  }
  addArea(a: Omit<Area, 'tickT' | 'max'>) { this.areas.push({ ...a, max: a.life, tickT: 0 }); }

  applyStatus(t: Actor, id: StatusId, stacks = 1) {
    if (t.dead) return;
    const ok = t.statuses.apply(id, stacks, t.team === 1 ? (this.player?.stats.statusPower ?? 1) : 1);
    if (ok) { this.sfx(`${id}_apply`, t.x, t.y); if (t.team === 1) this.triggers.fire('statusApplied', this, { x: t.x, y: t.y, target: t }, this.time); }
  }

  explode(x: number, y: number, r: number, dmg: number, kb: number, status?: StatusId, team: Team = 0) {
    { const ex = this.vfx(r > 36 ? 'explosion_large' : 'explosion_small'); if (ex) this.addFx(ex, x, y, 55, Layer.Over); this.renderer.light(x, y, r * 2.5, 0xf5822a, 1.5); this.flashes.push({ x, y, t: 0.12, r: r * 3, c: 0xffb45c }); }
    this.sfx(r > 50 ? 'explosion_large' : 'explosion_small', x, y);
    this.ring(x, y, r, team === 0 ? 'player' : 'enemy');
    this.burst(x, y, 14, team === 0 ? 0xffb45c : 0xf5822a, 140);
    for (const a of this.actors) {
      if (a.dead || a.team === team || a.team === 2) continue;
      if (Math.hypot(a.x - x, a.y - y) <= r + a.hurtR) this.damage(a, { amount: dmg, team, weight: 'heavy', kb, dirX: a.x - x, dirY: a.y - y, poise: dmg, noTrigger: true, status: status ? { id: status, chance: 1 } : undefined, shake: 0.2 });
    }
  }
  chain(from: Actor | null, x: number, y: number, count: number, range: number, dmg: number, status: StatusId = 'shock') {
    const seen = new Set<number>(from ? [from.id] : []);
    let cx = x, cy = y;
    for (let i = 0; i < count; i++) {
      let best: Actor | null = null, bd = range;
      for (const a of this.enemies()) { if (seen.has(a.id)) continue; const d = Math.hypot(a.x - cx, a.y - cy); if (d < bd) { bd = d; best = a; } }
      if (!best) break;
      seen.add(best.id);
      this.streak(cx, cy - 6, best.x, best.y - 6, 0xa6f0f7);
      this.damage(best, { amount: dmg, team: 0, weight: 'light', noTrigger: true, status: { id: status, chance: 1 }, canCrit: false });
      cx = best.x; cy = best.y;
    }
    this.sfx('shock_chain', x, y);
  }

  // ------------------------------------------------------------ damage pipeline
  damage(t: Actor, i: DamageInfo): DamageResult {
    const res: DamageResult = { dealt: 0, crit: false, killed: false, stagger: false, flinch: false, dodged: false };
    if (t.dead) return res;
    // invulnerability applies to EVERY damage path (hits, ticks, areas, explosions); godmode also ignores pit falls.
    // Only real hits (not DoT ticks) can count as a dodge / perfect dodge.
    const isPlayer = t === (this.player as unknown as Actor);
    if ((i.kind !== 'fall' && t.invulnerable(this)) || (isPlayer && this.player!.godmode)) {
      res.dodged = true;
      if (isPlayer && i.weight !== 'tick' && i.kind !== 'fall') this.player!.onDodge(this, i);
      return res;
    }
    // shield hook (Actor.blocks): blocked hits deal nothing; projectiles treat a block as a hit (they stop unless piercing)
    if (t.blocks && i.weight !== 'tick' && i.kind !== 'fall') {
      let bx = i.dirX ?? 0, by = i.dirY ?? 0;
      if (!bx && !by && i.source) { bx = t.x - i.source.x; by = t.y - i.source.y; }
      if (t.blocks(this, { ...i, dirX: bx, dirY: by })) {
        res.blocked = true;
        this.sfx('shield_block', t.x, t.y);
        this.spark(t.x - Math.sign(bx) * 4, t.y - t.hurtY, -bx, -by, 0, false);
        if (i.team === 0) this.hitstop(1);
        return res;
      }
    }
    const fromPlayer = i.team === 0 && this.player !== null;
    const st = this.player?.stats;
    const roll = this.rng.next();
    const staggered = (t as any).staggered === true;
    let mult = 1;
    // systems semantics (Direction v2): lightMult = gun primary, heavyMult = alt-fire, specialMult = Ash Core ability,
    // meleeMult = Breaker strike (light/heavy melee moves)
    if (fromPlayer && st && i.weight !== 'tick') mult = st.damageMult * this.player!.damageBuffMult() * (
      i.kind === 'primary' ? st.lightMult : i.kind === 'alt' ? st.heavyMult : i.kind === 'special' ? st.specialMult :
      i.kind === 'light' || i.kind === 'heavy' ? (st.meleeMult ?? 1) : 1);
    const out = computeDamage({ base: i.amount, mult, critChance: fromPlayer && st ? st.critChance + (i.critBonus ?? 0) : 0, critMult: st?.critMult ?? 1.5, armor: t.team === 0 ? (st?.armor ?? 0) : t.armor, rend: t.statuses.rend, staggered, roll, forceCrit: i.forceCrit, canCrit: fromPlayer && i.canCrit !== false && i.weight !== 'tick' });
    let amount = out.amount;
    if (t === (this.player as unknown as Actor)) amount = this.player!.absorb(amount);
    if (i.kind === 'fall') amount = t.team === 0 ? 8 : t.hp;
    t.hp -= amount;
    res.dealt = amount; res.crit = out.crit; t.lastHitT = this.time;
    if (t.statuses.rend && i.weight === 'heavy' && fromPlayer) { t.hp -= 8; res.dealt += 8; }
    if (fromPlayer) { this.stats.dealt += res.dealt; this.stats.log.push({ t: this.time, d: res.dealt }); (t as any).onDamageLog?.(res.dealt, this.time); }
    if (t.team === 0) this.stats.taken += res.dealt;
    if (i.weight !== 'tick' || amount > 0) t.flash = 1; // 1-frame flash (hit-stop holds it visually); smears draw above it
    // direction
    let dx = i.dirX ?? 0, dy = i.dirY ?? 0;
    if (!dx && !dy && i.source) { dx = t.x - i.source.x; dy = t.y - i.source.y; }
    if (!dx && !dy) dy = 1;
    const dl = Math.hypot(dx, dy); dx /= dl; dy /= dl;
    if (i.weight !== 'tick') {
      const armored = t.armored(this);
      const p = applyPoise(t, armored ? 0 : (i.poise ?? 0));
      res.flinch = p.flinch && !armored; res.stagger = p.stagger;
      if (i.kb && (res.flinch || !t.heavy)) t.impulse(dx, dy, i.kb);
      else if (i.kb && t.heavy) t.impulse(dx, dy, i.kb * 0.25);
      if (res.flinch || res.stagger) t.onFlinch(this, res.stagger);
      if (res.stagger && t.team === 1) this.sfx('enemy_stagger', t.x, t.y);
    }
    if (i.status && this.rng.next() < i.status.chance) this.applyStatus(t, i.status.id, i.status.stacks ?? 1);
    if (fromPlayer && st && t.team === 1 && i.weight !== 'tick') for (const sid of ['burn', 'shock', 'rend', 'slow'] as StatusId[]) if (st.statusChance[sid] > 0 && this.rng.next() < st.statusChance[sid]) this.applyStatus(t, sid);
    // feel: hit-stop, kick, shake, sfx, sparks, numbers
    const involvesPlayer = fromPlayer || t.team === 0;
    if (i.weight !== 'tick' && involvesPlayer) {
      if (i.hitstop !== 0) this.hitstop(i.hitstop !== undefined ? i.hitstop + (out.crit ? 2 : 0) : hitstopFrames(i.weight, out.crit, t.team === 0 ? 2 : 0));
      if (i.kick) this.kick(dx, dy, i.kick);
      if (i.shake) this.shake(i.shake);
      if (fromPlayer) {
        this.sfx(i.sfx ?? (t.material === 'metal' ? 'hit_metal' : t.material === 'stone' ? 'hit_stone' : 'hit_flesh'), t.x, t.y);
        if (i.weight === 'heavy' || i.weight === 'finisher') this.sfx('hit_heavy', t.x, t.y);
        if (out.crit) this.sfx('crit', t.x, t.y);
      }
      this.spark(t.x - dx * 2, t.y - t.hurtY, dx, dy, out.crit || i.weight === 'finisher' ? 1 : 0, t.team === 0);
    }
    if (settings.get().damageNumbers && res.dealt > 0) this.number(t.x, t.y - t.hurtY * 2 - 4, res.dealt, out.crit, t.team === 0, i.weight === 'tick' ? c('ember', 4) : undefined, i.weight === 'tick' ? t.id + 1e6 : t.id);
    if (fromPlayer && !i.noTrigger && i.weight !== 'tick') {
      this.triggers.fire('hit', this, { x: t.x, y: t.y, target: t, amount: res.dealt }, this.time);
      if (out.crit) this.triggers.fire('crit', this, { x: t.x, y: t.y, target: t }, this.time);
      if (i.kind === 'heavy' || i.kind === 'light') this.triggers.fire(i.kind, this, { x: t.x, y: t.y, target: t }, this.time);
    }
    if (t.team === 0 && res.dealt > 0) this.triggers.fire('damaged', this, { x: t.x, y: t.y, source: i.source ?? null }, this.time);
    if (t.hp <= 0) {
      t.hp = 0; t.dead = true; res.killed = true;
      t.onDeath(this);
      if (t.team === 1) {
        this.stats.kills++;
        this.sfx('kill', t.x, t.y); this.sfx('enemy_death', t.x, t.y);
        this.deathBurst(t);
        if (fromPlayer) { this.triggers.fire('kill', this, { x: t.x, y: t.y, target: t }, this.time); if (st?.lifeOnKill) this.player!.heal(st.lifeOnKill); }
        this.releaseToken(t);
        this.onKill?.(t);
      }
    }
    return res;
  }

  // ------------------------------------------------------------ fx
  /** Damage numbers: hits on the same target within 300 ms merge into one popping total (no overlapping stacks). */
  number(x: number, y: number, v: number, crit: boolean, player: boolean, color?: string, key = -1) {
    const m = key >= 0 ? this.numbers.find((n) => n.key === key && n.t < 0.3 && n.player === player) : undefined;
    if (!m && key >= 0) for (const n of this.numbers) if (n.key === key) n.y -= 9; // older totals step up, never overlap
    if (m) { m.sum += v; m.text = String(m.sum); m.t = 0; m.crit ||= crit; m.x = x; m.y = y; if (crit) m.color = c('ember', 6); return; }
    this.numbers.push({ key, sum: v, x, y, text: String(v), t: 0, crit, player, color: color ?? (player ? c('crimson', 5) : crit ? c('ember', 6) : c('bone', 5)) });
    if (this.numbers.length > 40) this.numbers.shift();
  }
  particle(x: number, y: number, vx: number, vy: number, life: number, color: number, size = 1, o: { drag?: number; glow?: boolean; streak?: boolean } = {}) {
    if (this.particles.length > 600) return;
    this.particles.push({ x, y, vx, vy, life, max: life, color, size, drag: o.drag ?? 6, glow: o.glow ?? true, streak: o.streak ?? false });
  }
  burst(x: number, y: number, n: number, color: number, speed: number) {
    for (let k = 0; k < n; k++) { const a = this.rng.range(0, Math.PI * 2), s = this.rng.range(0.3, 1) * speed; this.particle(x, y, Math.cos(a) * s, Math.sin(a) * s, this.rng.range(0.2, 0.45), color, this.rng.chance(0.3) ? 2 : 1, { streak: true }); }
  }
  /** Impact spark: star + directional streaks along the hit direction. */
  spark(x: number, y: number, dx: number, dy: number, big: number, onPlayer: boolean) {
    const vs = this.vfx(big ? 'spark_crit' : 'spark_normal');
    this.fx.push({ b: vs ?? [projSprite('spark', 0, 0), projSprite('spark', 0, 1), projSprite('spark', 0, 2)], x, y, t: 0, frameMs: big ? 40 : 30, layer: Layer.Over, glow: true, sortY: y });
    const col = onPlayer ? 0xe5484d : 0xffe1a0;
    for (let k = 0; k < (big ? 9 : 5); k++) {
      const a = Math.atan2(dy, dx) + this.rng.range(-0.7, 0.7), s = this.rng.range(120, big ? 320 : 220);
      this.particle(x, y, Math.cos(a) * s, Math.sin(a) * s, this.rng.range(0.1, 0.22), k % 2 ? col : 0xfff7de, 1, { streak: true, drag: 9 });
    }
  }
  streak(x0: number, y0: number, x1: number, y1: number, color: number) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4);
    for (let k = 0; k <= n; k++) this.particle(x0 + ((x1 - x0) * k) / n + this.rng.range(-1.5, 1.5), y0 + ((y1 - y0) * k) / n + this.rng.range(-1.5, 1.5), 0, 0, 0.14, color, 1, { drag: 0 });
  }
  ring(x: number, y: number, r: number, scheme: 'player' | 'enemy' | 'hazard') {
    this.telegraphs.push({ kind: 'ring', x, y, r: 4, r0: 0, scheme, progress: 1, t: 0, dur: 0.001, done: false, linger: 0.22, growTo: r } as Telegraph & { growTo: number });
  }
  /** VFX sheet frames (anim 'play' facing 'side') as Baked[], or null if TEMP/missing. */
  vfx(name: string): Baked[] | null {
    const sh = getVfxSheet(name);
    if (sh.name.startsWith('TEMP:')) return null;
    const a = sh.anims.play?.side ?? Object.values(sh.anims)[0]?.side;
    return a ? a.frames.map((f) => ({ canvas: f as HTMLCanvasElement, ox: a.ox, oy: a.oy })) : null;
  }
  get settingsFlash() { return settings.get().reduceFlashes; }
  /** Dash afterimage: cyan silhouette of the current hunter frame, fading. */
  afterimage(p: Actor) {
    const r = resolveAnim(getCharacterSheet('hunter'), ['dash', 'run'], p.facing);
    if (!r) return;
    const f = r.anim.frames[frameAt(r.anim, 0)] as HTMLCanvasElement;
    this.ghosts.push({ c: f, x: p.x - r.anim.ox, y: p.y - r.anim.oy, flip: r.flip, t: 0, sortY: p.y - 0.5 });
  }
  /** per-frame overhead bar slots (x, y) used to offset HP bars so they never stack (V-013) */
  barSlots: Array<[number, number]> = [];
  ghosts: Array<{ c: HTMLCanvasElement; x: number; y: number; flip: boolean; t: number; sortY: number }> = [];
  deathBurst(a: Actor) {
    const db = this.vfx('death_burst');
    if (db) this.addFx(db, a.x, a.y - a.hurtY, 60);
    this.burst(a.x, a.y - a.hurtY, 18, 0xffb45c, 160);
    this.burst(a.x, a.y - a.hurtY, 8, 0xe3d7bd, 90);
    this.ring(a.x, a.y, 22 + a.r * 1.5, 'hazard');
  }
  addFx(b: Baked[], x: number, y: number, frameMs: number, layer = Layer.Over, glow = true, sortY = y) { this.fx.push({ b, x, y, t: 0, frameMs, layer, glow, sortY }); }

  // ------------------------------------------------------------ step
  step(dt: number) {
    this.time += dt;
    // boss framing (V-019): any living actor exposing bossBar() is a framing subject for the camera
    const boss = this.actors.find((a) => !a.dead && typeof (a as any).bossBar === 'function') as Actor | undefined;
    if (boss && this.bossTopOff === undefined) {
      try { const a = getCharacterSheet((boss as any).def?.id ?? '').anims.idle; const an = a?.down ?? a?.side; this.bossTopOff = an ? an.oy : Math.max(56, boss.hurtY * 3.4); } catch { this.bossTopOff = 80; }
    }
    this.camera.subject = boss ? { top: boss.y - (this.bossTopOff ?? 80), bottom: boss.y } : null;
    for (const a of this.actors) { a.px = a.x; a.py = a.y; }
    for (const p of this.projectiles) { p.px = p.x; p.py = p.y; }
    for (const a of this.actors) {
      if (a.falling > 0) {
        a.falling -= dt;
        if (a.falling <= 0) a.onFall(this);
        continue;
      }
      a.update(this, dt);
      if (a.flash > 0) a.flash--;
    }
    this.separate();
    this.stepHitboxes(dt);
    this.stepProjectiles(dt);
    this.stepAreas(dt);
    for (const t of this.telegraphs) { t.t += dt; t.progress = Math.min(1, t.t / t.dur); if (t.t >= t.dur + t.linger) t.done = true; const g = (t as any).growTo; if (g) { t.r = 4 + (g - 4) * Math.min(1, t.t / t.linger); t.r0 = Math.max(0, t.r - 3); t.alpha = 1 - Math.min(1, t.t / t.linger) * 0.6; } const gr = (t as any).grow; if (gr) { t.r = gr[0] + (gr[1] - gr[0]) * Math.min(1, t.t / t.dur); t.r0 = t.r - 7; } }
    this.telegraphs = this.telegraphs.filter((t) => !t.done);
    this.actors = this.actors.filter((a) => !a.remove);
    for (const n of this.numbers) n.t += dt;
    this.numbers = this.numbers.filter((n) => n.t < (n.crit ? 0.8 : 0.6));
    const cut = this.time - 5; while (this.stats.log.length && this.stats.log[0].t < cut) this.stats.log.shift();
  }
  /** Real-time effects (run during hit-stop too). */
  stepReal(dt: number) {
    this.realTime += dt;
    for (const p of this.particles) { p.life -= dt; const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; p.x += p.vx * dt; p.y += p.vy * dt; }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const f of this.fx) f.t += dt * 1000;
    this.fx = this.fx.filter((f) => f.t < f.b.length * f.frameMs);
    for (const sh of this.shells) {
      sh.t += dt;
      if (sh.rest) continue;
      sh.vz -= 420 * dt; sh.z += sh.vz * dt; sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.rot += dt * 20;
      if (sh.z <= 0) { sh.z = 0; if (Math.abs(sh.vz) > 40) { sh.vz = -sh.vz * 0.35; sh.vx *= 0.5; sh.vy *= 0.5; if (sh.t < 0.6) this.sfx('shell_casing', sh.x, sh.y, { volume: 0.25 }); } else { sh.rest = true; } }
    }
    this.shells = this.shells.filter((s2) => s2.t < 4);
    for (const f of this.flashes) f.t -= dt;
    this.flashes = this.flashes.filter((f) => f.t > 0);
    for (const b of this.beams) b.t -= dt;
    this.beams = this.beams.filter((b) => b.t > 0);
    for (const m of this.marks) m.t += dt;
    this.marks = this.marks.filter((m) => m.t < 6);
    for (const g of this.ghosts) g.t += dt;
    this.ghosts = this.ghosts.filter((g) => g.t < 0.2);
  }

  private separate() {
    const as = this.actors.filter((a) => !a.dead && a.solidBody && a.falling <= 0);
    const pl = this.player as unknown as Actor | null;
    for (let i = 0; i < as.length; i++)
      for (let j = i + 1; j < as.length; j++) {
        const a = as[i], b = as[j];
        if ((a === pl && (this.player!.dashing || a.team === b.team)) || (b === pl && this.player!.dashing)) continue;
        // heavies keep a visible gap (≥ smaller body radius) so big sprites never fuse into one mass (V-007)
        const gap = a.team === 1 && b.team === 1 && (a.heavy || b.heavy) ? Math.min(a.r, b.r) : 0;
        const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r + gap;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), pen = (rr - d) * 0.5;
        const wa = b.mass / (a.mass + b.mass), wb = 1 - wa;
        const nx = dx / d, ny = dy / d;
        const pa = this.grid.move(a.x, a.y, a.r, -nx * pen * wa, -ny * pen * wa, a.walkMode); a.x = pa.x; a.y = pa.y;
        const pb = this.grid.move(b.x, b.y, b.r, nx * pen * wb, ny * pen * wb, b.walkMode); b.x = pb.x; b.y = pb.y;
      }
  }

  private stepHitboxes(dt: number) {
    for (const h of this.hitboxes) {
      const s = h.shape();
      for (const a of this.actors) {
        if (a.dead || a.team === h.team || a.team === 2 && h.team !== 0 || a.falling > 0) continue;
        if (a.team === 2) continue;
        const last = h.hit.get(a.id);
        if (last !== undefined && (!h.rehit || this.time - last < h.rehit)) continue;
        if (!shapeHitsCircle(s, a.x, a.y, a.hurtR)) continue;
        if (h.dashProtectFrom !== undefined && a === (this.player as unknown as Actor) && this.player!.dashStartT >= h.dashProtectFrom && !this.player!.invulnerable(this)) { h.hit.set(a.id, this.time); continue; }
        h.hit.set(a.id, this.time);
        const r = this.damage(a, { ...h.info, dirX: h.info.dirX ?? a.x - (h.info.source?.x ?? a.x), dirY: h.info.dirY ?? a.y - (h.info.source?.y ?? a.y) });
        if (!r.dodged) h.onHit?.(a, r);
      }
      // neutral targets (training dummy) are team 2 but hittable by the player
      if (h.team === 0) for (const a of this.actors) {
        if (a.team !== 2 || a.dead) continue;
        const last = h.hit.get(a.id);
        if (last !== undefined && (!h.rehit || this.time - last < h.rehit)) continue;
        if (!shapeHitsCircle(s, a.x, a.y, a.hurtR)) continue;
        if (h.dashProtectFrom !== undefined && a === (this.player as unknown as Actor) && this.player!.dashStartT >= h.dashProtectFrom && !this.player!.invulnerable(this)) { h.hit.set(a.id, this.time); continue; }
        h.hit.set(a.id, this.time);
        const r = this.damage(a, h.info);
        h.onHit?.(a, r);
      }
      h.life -= dt;
    }
    this.hitboxes = this.hitboxes.filter((h) => h.life > 0);
  }

  private stepProjectiles(dt: number) {
    for (const p of this.projectiles) {
      p.t += dt; p.life -= dt;
      if (p.lob) {
        const L = p.lob; L.t += dt;
        const k = Math.min(1, L.t / L.dur);
        p.x = L.sx + (L.tx - L.sx) * k; p.y = L.sy + (L.ty - L.sy) * k;
        if (k >= 1) {
          p.dead = true;
          this.sfx('projectile_impact', p.x, p.y);
          this.burst(p.x, p.y, 10, 0xf5822a, 110);
          if (p.info.amount > 0) for (const a of this.actors) if (!a.dead && a.team !== p.team && a.team !== 2 && Math.hypot(a.x - p.x, a.y - p.y) <= p.r + a.hurtR) this.damage(a, { ...p.info, dirX: a.x - p.x, dirY: a.y - p.y });
          p.onLand?.(this, p);
        }
        continue;
      }
      if (p.returnTo && p.t > 0.32) {
        const dx = p.returnTo.x - p.x, dy = p.returnTo.y - 8 - p.y, d = Math.hypot(dx, dy);
        const sp = Math.max(260, Math.hypot(p.vx, p.vy));
        p.vx += ((dx / d) * sp - p.vx) * Math.min(1, dt * 8); p.vy += ((dy / d) * sp - p.vy) * Math.min(1, dt * 8);
        if (d < 10) p.dead = true;
      }
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      const hitT = this.grid.segment(p.x, p.y, nx, ny, 'shot');
      if (hitT >= 0 && !p.returnTo) {
        p.x += (nx - p.x) * hitT; p.y += (ny - p.y) * hitT; p.dead = true;
        if (p.kind === 'bullet') this.impact(p.x, p.y + (p.z ?? 0), Math.atan2(p.vy, p.vx));
        else this.burst(p.x, p.y, 6, p.team === 0 ? 0xa6f0f7 : 0xf5822a, 90);
        this.sfx('projectile_impact', p.x, p.y, { volume: 0.5 });
        continue;
      }
      p.x = nx; p.y = ny;
      for (const a of this.actors) {
        if (a.dead || p.dead || a.falling > 0) continue;
        const hostile = p.team === 0 ? a.team !== 0 : a.team === 0;
        if (!hostile || p.hit.has(a.id)) continue;
        if (Math.hypot(a.x - p.x, a.y - 6 - p.y) > p.r + a.hurtR) continue;
        p.hit.add(a.id);
        const r = this.damage(a, { ...p.info, dirX: p.vx, dirY: p.vy, source: p.source ?? null, activeAt: this.time });
        if (r.dodged) continue;
        if (p.kind === 'bullet') { this.impact(p.x, p.y, Math.atan2(p.vy, p.vx), (p.info.hitstop ?? 0) > 0); const sp = this.vfx('spark_normal'); if (sp) this.addFx(sp, p.x, p.y - (p.z ?? 0) + 4, 30, Layer.Over); }
        if (p.pierce-- <= 0) p.dead = true;
      }
      if (p.life <= 0) p.dead = true;
    }
    for (const p of this.projectiles) if (p.dead) this.projPool.push(p);
    this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  private stepAreas(dt: number) {
    for (const ar of this.areas) {
      ar.life -= dt; ar.tickT -= dt;
      if (this.rng.chance(dt * 18)) { const a = this.rng.range(0, 6.28), rr = this.rng.range(0, ar.r); this.particle(ar.x + Math.cos(a) * rr, ar.y + Math.sin(a) * rr * 0.8, 0, -this.rng.range(15, 35), 0.5, ar.scheme === 'void' ? 0x9a6ad0 : 0xf5822a, 1, { drag: 1 }); }
      for (const a of this.actors) {
        if (a.dead || a.team === ar.team || a.team === 2) continue;
        const d = Math.hypot(a.x - ar.x, a.y - ar.y);
        if (d > ar.r + a.r) continue;
        if (ar.pull) { const m = this.grid.move(a.x, a.y, a.r, ((ar.x - a.x) / (d || 1)) * ar.pull * dt, ((ar.y - a.y) / (d || 1)) * ar.pull * dt, a.walkMode); a.x = m.x; a.y = m.y; }
      }
      if (ar.tickT <= 0) {
        ar.tickT = ar.tick;
        for (const a of this.actors) {
          if (a.dead || a.team === ar.team || a.team === 2) continue;
          if (Math.hypot(a.x - ar.x, a.y - ar.y) > ar.r + a.hurtR * 0.5) continue;
          if (ar.status) this.applyStatus(a, ar.status);
          if (ar.dmg) this.damage(a, { amount: ar.dmg, team: ar.team, weight: 'tick', canCrit: false, noTrigger: true });
        }
      }
    }
    this.areas = this.areas.filter((a) => a.life > 0);
  }

  // ------------------------------------------------------------ render
  atmo: Atmosphere | null = null;
  private bossTopOff: number | undefined;
  render(alpha: number) {
    const R = this.renderer;
    if (!this.atmo) this.atmo = new Atmosphere(R.mapLights);
    { const v = this.camera.view(); this.atmo.update(1 / 60, v.x, v.y); this.atmo.draw(R, settings.get().reduceFlashes); }
    this.barSlots.length = 0;
    for (const ar of this.areas) R.decal({ kind: 'circle', x: ar.x, y: ar.y, r: ar.r, scheme: ar.scheme, progress: 0, alpha: Math.min(1, ar.life * 3) * 0.9 });
    for (const t of this.telegraphs) R.decal(t);
    for (const m of this.marks) { const a = Math.min(1, (6 - m.t) / 1.5) * 0.8; R.drawRect(m.x - m.s, m.y - Math.max(1, m.s / 2), m.s * 2, Math.max(1, m.s), 0x080c16, { layer: Layer.Ground, alpha: a, noOcclude: true }); }
    for (const sh of this.shells) { R.drawRect(sh.x, sh.y - sh.z, 2, 1, sh.rest ? 0x8c7f6c : 0xb9aa8f, { sortY: sh.y, rot: sh.rest ? 0 : sh.rot, alpha: Math.min(1, (4 - sh.t) / 0.8) }); }
    for (const f of this.flashes) R.light(f.x, f.y, f.r, f.c, 1.4);
    for (const b of this.beams) {
      const a = b.t / b.max, L = Math.hypot(b.x1 - b.x0, b.y1 - b.y0), ang = Math.atan2(b.y1 - b.y0, b.x1 - b.x0);
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      R.drawRect(cx - L / 2, cy - b.w / 2, L, b.w, 0xe8feff, { rot: ang, layer: Layer.Over, additive: true, alpha: a });
      if (b.w > 1) R.drawRect(cx - L / 2, cy - b.w, L, b.w * 2, 0x1fa3c2, { rot: ang, layer: Layer.Over, additive: true, alpha: a * 0.6 });
    }
    for (const a of this.actors) if (!a.remove) a.draw(this, alpha);
    for (const p of this.projectiles) {
      const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha;
      let z = 0;
      if (p.lob) { const k = Math.min(1, p.lob.t / p.lob.dur); z = 4 * p.lob.h * k * (1 - k) + 6; R.decal({ kind: 'shadow', x, y, r: 4, r0: 2 }); }
      else z = p.kind === 'ember_wave' || p.kind === 'glaive' ? 6 : 6;
      if (p.kind === 'bullet') {
        // tracer: bright head + coloured tail, length scales with speed (rasterised in the low-res target)
        const ang = Math.atan2(p.vy, p.vx), L = Math.min(p.tracer ?? 8, 2 + p.t * 900), zz = p.z ?? 0;
        const cx = x - Math.cos(ang) * L / 2, cy = y - zz - Math.sin(ang) * L / 2;
        // ONE quad per bullet (perf: 200+ bullets). hunter-vfx proj_* sprite (faces +x, rotated in the low-res target)
        // when available, else a bright coloured tracer rect; glow-only so it reads full-bright
        const pv = p.vfx ? this.vfx(p.vfx) : null;
        if (pv) { const f = pv[Math.floor(p.t * 16) % pv.length]; R.drawSprite(f.canvas, f.canvas, x - f.canvas.width / 2 - Math.cos(ang) * f.canvas.width / 2, y - zz - f.canvas.height / 2 - Math.sin(ang) * f.canvas.width / 2, { rot: ang, layer: Layer.Over, glow: true }); if (p.light) R.light(x, y - zz, p.light[0], p.light[1], p.light[2]); continue; }
        const wd = (p.width ?? 1) + 1;
        R.drawRect(cx - L / 2, cy - wd / 2, L, wd, p.color ?? 0xa6f0f7, { rot: ang, layer: Layer.Over, glow: true });
        if (p.light) R.light(x, y - zz, p.light[0], p.light[1], p.light[2]);
        continue;
      }
      const ai = angIndex(Math.atan2(p.vy, p.vx));
      const b = projSprite(p.kind, ai, Math.floor(p.t * 20) % 2);
      R.drawSprite(b.canvas, b.canvas, x - b.ox, y - z - b.oy, { sortY: y, glow: p.team === 0 }); // enemy shots: albedo + full-bright emissive core (1 quad)
      if (p.light) R.light(x, y - z, p.light[0], p.light[1], p.light[2]);
    }
    for (const g of this.ghosts) R.drawSprite(g.c, g.c, g.x, g.y, { flip: g.flip, tint: 0x4fd2e6, glow: true, alpha: 0.7 * (1 - g.t / 0.2), additive: true, sortY: g.sortY });
    for (const f of this.fx) {
      const b = f.b[Math.min(f.b.length - 1, Math.floor(f.t / f.frameMs))];
      R.drawSprite(b.canvas, b.canvas, f.x - b.ox, f.y - b.oy, { layer: f.layer, glow: f.glow, sortY: f.sortY });
    }
    for (const p of this.particles) {
      const a = p.life / p.max;
      if (p.streak) {
        const sp = Math.hypot(p.vx, p.vy), l = Math.min(7, 1 + sp * 0.025);
        R.drawRect(p.x - l / 2, p.y - 0.5, l, p.size, p.color, { rot: Math.atan2(p.vy, p.vx), layer: Layer.Over, additive: true, alpha: Math.min(1, a * 1.6) });
      } else R.drawRect(p.x, p.y, p.size, p.size, p.color, { layer: Layer.Over, additive: p.glow, alpha: Math.min(1, a * 1.6) });
    }
  }

  /** Overlay drawn on the 640x360 UI canvas (damage numbers + debug hitboxes). */
  drawOverlay(ctx: CanvasRenderingContext2D, vx: number, vy: number, drawText: (ctx: CanvasRenderingContext2D, t: string, x: number, y: number, o?: any) => void) {
    for (const n of this.numbers) {
      const k = n.t / (n.crit ? 0.8 : 0.6);
      const y = n.y - 10 * Math.min(1, k * 2.2) - vy, x = n.x - vx;
      if (k > 0.75 && Math.floor(n.t * 30) % 2) continue;
      drawText(ctx, n.crit ? n.text + '!' : n.text, Math.round(x), Math.round(y), { color: n.color, align: 'center', outline: true, font: 'num', scale: 1 });
    }
    if (!this.debugHitboxes) return;
    ctx.lineWidth = 1;
    const circ = (x: number, y: number, r: number, col: string) => { ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(x - vx, y - vy, r, 0, Math.PI * 2); ctx.stroke(); };
    for (const a of this.actors) if (!a.dead) { circ(a.x, a.y, a.hurtR, a.invulnerable(this) ? '#4f9e8f80' : '#78bfa9'); circ(a.x, a.y, a.r, '#c7d4e640'); }
    for (const h of this.hitboxes) {
      const s = h.shape(); const col = h.team === 0 ? '#4fd2e6' : '#ff8a7d';
      ctx.strokeStyle = col; ctx.beginPath();
      if (s.k === 'circle') ctx.arc(s.x - vx, s.y - vy, s.r, 0, 7);
      else if (s.k === 'ring') { ctx.arc(s.x - vx, s.y - vy, s.r1, 0, 7); ctx.moveTo(s.x - vx + s.r0, s.y - vy); ctx.arc(s.x - vx, s.y - vy, s.r0, 0, 7); }
      else if (s.k === 'sector') { ctx.moveTo(s.x - vx, s.y - vy); ctx.arc(s.x - vx, s.y - vy, s.r, s.a - s.half, s.a + s.half); ctx.closePath(); }
      else if (s.k === 'capsule') { ctx.lineWidth = s.r * 2; ctx.globalAlpha = 0.4; ctx.moveTo(s.x1 - vx, s.y1 - vy); ctx.lineTo(s.x2 - vx, s.y2 - vy); }
      else if (s.k === 'rect') { const ca = Math.cos(s.a), sa = Math.sin(s.a); const p = [[0, -s.hw], [s.len, -s.hw], [s.len, s.hw], [0, s.hw]].map(([u, v]) => [s.x + u * ca - v * sa - vx, s.y + u * sa + v * ca - vy]); ctx.moveTo(p[0][0], p[0][1]); for (const q of p) ctx.lineTo(q[0], q[1]); ctx.closePath(); }
      ctx.stroke(); ctx.lineWidth = 1; ctx.globalAlpha = 1;
      void shapeBounds;
    }
    for (const p of this.projectiles) circ(p.x, p.y, p.r, p.team === 0 ? '#4fd2e6' : '#ff8a7d');
  }

  hex = hex;
}
