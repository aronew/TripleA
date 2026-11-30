/**
 * The hooded hunter. States: free · attack · charge · dash · hurt · dead.
 * Movement: exponential approach (k=42 accel → 95% top speed in ~0.07 s; k=55 stop → <5% in ~0.055 s).
 * Dash: 2 charges, 200 ms, i-frames 30–170 ms, perfect-dodge window 30–130 ms (0.25 s slow-mo + ember + sfx).
 * Attack execution is generic over WeaponDef/MoveDef (src/game/weapons).
 */
import { Actor } from './entity';
import type { World } from './world';
import type { Input } from '../engine/input';
import type { StatBlock } from '../shared/types';
import { defaultStats } from './stats';
import { placeShape } from '../engine/shapes';
import { expK } from '../engine/math';
import { getCharacterSheet } from '../art/characters';
import { resolveAnim, frameAt, warpFrame } from './anim';
import { arcSmear, thrustSmear, angIndex, type Baked } from './vfx';
import { getSmearAnim } from '../art/vfx';
import type { BakedAnim } from '../shared/types';
import { Layer } from '../engine/render/renderer';
import { totalMs, type MoveDef, type WeaponDef } from './weapons/types';
import { BLADE } from './weapons/blade';
import { GunRuntime } from './guns/gun';
import { GUNS } from './guns/defs';
import { gunSprite } from './vfx';
import { getGunSheet, gunDirIndex, GUN_MUZZLE } from '../art/characters/hunter/guns';
import { ROOK_HAND_ANCHOR } from '../art/characters/hunter';
import { TILE, Cell } from '../shared/types';

export const DASH_MS = 200, IFRAME_START = 30, IFRAME_END = 170, PERFECT_END = 130, DASH_DIST = 78;
export const HURT_STUN = 0.25, HURT_IFRAMES = 0.8;
// margins (G-003): 95% top speed in 4 frames (67 ms), <5% in 2 frames (33 ms) after the input is seen by the sim
const ACCEL_K = 55, STOP_K = 90;

type PState = 'free' | 'attack' | 'charge' | 'dash' | 'hurt' | 'dead';

export class Player extends Actor {
  stats: StatBlock = defaultStats();
  /** melee Breaker moveset (F) */
  weapon: WeaponDef = BLADE;
  /** equipped gun + per-gun runtime (heat persists per gun) */
  guns: Record<string, GunRuntime> = {};
  gun: GunRuntime = this.gunFor('carbine');
  /** armour tier (0..2) selects the 'rook@a<tier>' sheet; gun tier selects the gun sheet tier */
  armorTier = 0;
  gunTier = 0;
  handX = 0; handY = 0;
  gunFor(id: string) { const g = (this.guns[id] ??= new GunRuntime(GUNS[id])); g.bindStats(this.stats); return g; }
  /** apply a systems Build (computeBuild): stats + augment/item triggers */
  applyBuild(w: World, b: { stats: StatBlock; triggers: import('../shared/types').TriggerEffect[] }) { this.setStats(b.stats); w.triggers.set([...b.triggers]); }
  /** apply a StatBlock from systems (computeStats / playerStats) — rebinds every gun runtime */
  setStats(s: StatBlock) { this.stats = s; this.maxHp = s.maxHp; this.hp = Math.min(this.hp, s.maxHp); for (const g of Object.values(this.guns)) g.bindStats(s); }
  setGun(id: string) {
    if (!GUNS[id]) return;
    this.gun = this.gunFor(id); this.log.push({ t: 0, ev: 'gun:' + id });
    // pre-bake all 16 aim angles so first shots never hitch on sprite baking / atlas upload
    if (this.worldRef) for (let i = 0; i < 16; i++) { const g = gunSprite(id, i); this.worldRef.renderer.atlas.add(g.canvas); this.worldRef.renderer.atlas.add(g.emissive); }
  }
  state: PState = 'free';
  stateMs = 0;
  aim = 0;
  aimX = 0; aimY = 0;
  input: Input | null = null;
  move: MoveDef | null = null;
  moveMs = 0;
  moveAim = 0;
  private spawned = new Set<string>();
  private comboNext: string | null = null;
  private comboUntil = 0;
  chargeMs = 0;
  chargeLevel = 0;
  dashCharges = 2;
  dashRecharge = 0;
  dashDirX = 1; dashDirY = 0;
  private perfectUsed = false;
  private wasInv = false;
  private mvWant = false; private mvT = 0; private mvLogged = true; private mvFrom = 0;
  ember = 0;
  iframeUntil = 0;
  lastSafeX = 0; lastSafeY = 0;
  godmode = false;
  buffs: Array<{ id: string; v: number; t: number }> = [];
  deadMs = 0;
  /** probe log for measurements */
  log: Array<{ t: number; ev: string; v?: number }> = [];

  constructor(x: number, y: number) {
    super(x, y);
    this.team = 0; this.r = 5; this.hurtR = 6; this.hurtY = 10;
    this.hp = this.maxHp = this.stats.maxHp; this.mass = 1.2;
    this.lastSafeX = x; this.lastSafeY = y;
    this.dashCharges = this.stats.dashCharges;
  }
  get dashing() { return this.state === 'dash'; }
  get speed() { return Math.hypot(this.vx, this.vy); }

  override invulnerable(w: World): boolean {
    if (this.dead || this.godmode) return true;
    if (this.state === 'dash' && this.stateMs >= IFRAME_START && this.stateMs <= IFRAME_END) return true;
    if (this.move?.iframes && this.state === 'attack' && this.moveMs >= this.move.iframes[0] && this.moveMs <= this.move.iframes[1]) return true;
    return w.time < this.iframeUntil;
  }
  override armored(): boolean {
    const m = this.move;
    return this.state === 'attack' && !!m?.armor && this.moveMs >= m.armor[0] && this.moveMs <= m.armor[1];
  }
  dashStartT = -1;
  dashEndT = -99;
  /**
   * Perfect dodge: the hit lands during the first i-frames (30–130 ms) AND the attack became active no earlier than
   * 1 frame before the dash started (G-005: a late dash into an already-active hitbox is a normal dodge, not perfect).
   */
  onDodge(w: World, i: { activeAt?: number }) {
    if (this.state !== 'dash' || this.perfectUsed) return;
    const activeAt = i.activeAt ?? w.time;
    if (activeAt < this.dashStartT - 0.017) { this.log.push({ t: w.time, ev: 'dodge_late', v: Math.round((this.dashStartT - activeAt) * 1000) }); return; }
    if (this.stateMs >= IFRAME_START && this.stateMs <= PERFECT_END) {
      this.perfectUsed = true;
      w.loop.slowmo(0.3, 0.25);
      this.gainEmber(20, true);
      w.sfx('perfect_dodge', this.x, this.y);
      w.stats.perfectDodges++;
      w.ring(this.x, this.y, 26, 'player');
      this.log.push({ t: w.time, ev: 'perfect', v: this.stateMs });
      w.triggers.fire('perfectDodge', w, { x: this.x, y: this.y }, w.time);
    }
  }
  gainEmber(v: number, raw = false) {
    const was = this.ember;
    this.ember = Math.min(this.stats.emberMax, this.ember + v * (raw ? 1 : this.stats.emberGain));
    if (was < this.stats.emberMax && this.ember >= this.stats.emberMax) this.worldRef?.sfx('ember_full');
  }
  heal(v: number) { this.hp = Math.min(this.maxHp, this.hp + v); this.worldRef?.sfx('heal'); }
  addBuff(id: string, v: number, t: number) { this.buffs.push({ id, v, t }); }
  damageBuffMult() { return this.buffs.filter((b) => b.id === 'damage').reduce((m, b) => m * b.v, 1); }
  absorb(amount: number) {
    for (const b of this.buffs) if (b.id === 'shield' && b.v > 0) { const a = Math.min(b.v, amount); b.v -= a; amount -= a; }
    return amount;
  }
  private worldRef: World | null = null;

  override onFlinch(w: World) {
    // player hit reaction: brief stun + i-frames (armour moves keep going)
    if (this.dead) return;
    this.endMove(w);
    this.state = 'hurt'; this.stateMs = 0;
    this.iframeUntil = w.time + HURT_IFRAMES;
    w.sfx('player_hurt', this.x, this.y);
    w.renderer.flash = w.settingsFlash ? 0 : 0.12;
  }
  override onDeath(w: World) { this.state = 'dead'; this.deadMs = 0; this.endMove(w); w.sfx('player_death'); w.loop.slowmo(0.35, 0.8); }
  override onFall(w: World) {
    const p = w.grid.nearestFree(this.lastSafeX, this.lastSafeY, this.r, 'walk');
    this.x = this.px = p.x; this.y = this.py = p.y;
    this.iframeUntil = w.time + 0.6;
    w.damage(this, { amount: 8, team: 2, weight: 'tick', kind: 'fall', canCrit: false });
    this.flash = 6;
  }

  setWeapon(w: WeaponDef) { this.weapon = w; this.move = null; this.state = 'free'; this.comboNext = null; }

  // ------------------------------------------------------------ update
  update(w: World, dt: number) {
    this.worldRef = w;
    const inp = this.input!;
    const now = w.loop.gameMs;
    const ms = dt * 1000;
    this.stateMs += ms;
    for (const b of this.buffs) b.t -= dt;
    this.buffs = this.buffs.filter((b) => b.t > 0 && !(b.id === 'shield' && b.v <= 0));
    // dash recharge (one charge at a time)
    if (this.dashCharges < this.stats.dashCharges) {
      this.dashRecharge += dt / this.stats.dashCooldown;
      if (this.dashRecharge >= 1) { this.dashRecharge = 0; this.dashCharges++; w.sfx('dash_recharge', undefined, undefined, { volume: 0.4 }); }
    }
    this.statuses.update(dt, this);
    // aim
    const stick = inp.stickAim();
    const mv = inp.move();
    if (stick && inp.device === 'pad') this.aim = Math.atan2(stick.y, stick.x);
    else if (inp.device === 'kbm') this.aim = Math.atan2(this.aimY - (this.y - 8), this.aimX - this.x);
    else if (mv.x || mv.y) this.aim = Math.atan2(mv.y, mv.x);

    if (this.state === 'dead') { this.deadMs += ms; this.vx = this.vy = 0; return; }
    const spd = this.stats.moveSpeed * this.statuses.speedMult * this.buffs.filter((b) => b.id === 'haste').reduce((m, b) => m * b.v, 1);
    const B = inp.buffer;

    switch (this.state) {
      case 'free': {
        const tx = mv.x * spd, ty = mv.y * spd;
        const k = mv.x || mv.y ? ACCEL_K : STOP_K;
        this.vx += (tx - this.vx) * expK(k, dt); this.vy += (ty - this.vy) * expK(k, dt);
        if (!mv.x && !mv.y && this.speed < 3) this.vx = this.vy = 0;
        // engine-side input→motion probe (game ms from the step the input was seen)
        const want = !!(mv.x || mv.y);
        if (want !== this.mvWant) { this.mvWant = want; this.mvT = w.time; this.mvLogged = false; this.mvFrom = this.speed; }
        if (!this.mvLogged) {
          if (want && this.speed >= 0.95 * spd) { this.log.push({ t: w.time, ev: 'speed95', v: Math.round((w.time - this.mvT) * 1000 + 16.7) }); this.mvLogged = true; }
          if (!want && this.speed <= 0.05 * this.mvFrom) { this.log.push({ t: w.time, ev: 'stop', v: Math.round((w.time - this.mvT) * 1000 + 16.7) }); this.mvLogged = true; }
        }
        if (mv.x || mv.y) this.facing = Math.atan2(mv.y, mv.x);
        this.tryActions(w, now, true);
        break;
      }
      case 'attack': this.updateMove(w, dt, now); break;
      case 'charge': {
        this.chargeMs += ms;
        const H = this.weapon.heavy;
        let lvl = 0;
        H.levels.forEach((L, i) => { if (this.chargeMs >= L.ms) lvl = i; });
        if (lvl > this.chargeLevel) { this.chargeLevel = lvl; const s = H.levels[lvl].sfx; if (s) w.sfx(s, this.x, this.y); this.flash = 3; w.ring(this.x, this.y, 18 + lvl * 8, 'player'); }
        this.vx += (mv.x * spd * H.moveMult - this.vx) * expK(ACCEL_K, dt); this.vy += (mv.y * spd * H.moveMult - this.vy) * expK(ACCEL_K, dt);
        this.facing = this.aim;
        if (B.consume('dash', now) && this.dashCharges >= 1) { this.startDash(w, mv); break; }
        if ((!inp.held('heavy') && !inp.held('melee')) || this.chargeMs >= H.maxMs) { B.clear('heavy'); this.startMove(w, H.levels[this.chargeLevel].move); }
        break;
      }
      case 'dash': {
        { const inv = this.stateMs >= IFRAME_START && this.stateMs <= IFRAME_END; if (inv !== this.wasInv) { this.log.push({ t: w.time, ev: inv ? 'iframe_on' : 'iframe_off', v: Math.round(this.stateMs) }); this.wasInv = inv; } }
        const T = DASH_MS, t = Math.min(T, this.stateMs);
        const vmax = (3 * DASH_DIST) / (2 * T / 1000);
        const v = vmax * (1 - (t / T) ** 2);
        this.vx = this.dashDirX * v; this.vy = this.dashDirY * v;
        if (Math.floor(this.stateMs / 34) !== Math.floor((this.stateMs - ms) / 34)) w.afterimage(this);
        if (this.stateMs >= T - 0.5) {
          this.log.push({ t: w.time, ev: 'dash_end', v: Math.round(this.stateMs) }); this.wasInv = false; this.dashEndT = w.time;
          this.state = 'free'; this.stateMs = 0; this.walkMode = 'walk';
          this.vx = this.dashDirX * spd * (mv.x || mv.y ? 1 : 0.3); this.vy = this.dashDirY * spd * (mv.x || mv.y ? 1 : 0.3);
          w.triggers.fire('dashEnd', w, { x: this.x, y: this.y }, w.time);
          this.tryActions(w, now, true);
        }
        break;
      }
      case 'hurt': {
        this.vx *= 0.8; this.vy *= 0.8;
        if (this.stateMs >= HURT_STUN * 1000) { this.state = 'free'; this.stateMs = 0; }
        break;
      }
    }
    // gun: fires only from free movement; Rook faces the aim while firing
    this.gun.update(w, this, inp, dt, this.state === 'free');
    if (this.gun.firingRecently && this.state === 'free') {
      this.facing = this.aim;
      const mm = this.gun.def.primary.moveMult ?? 0.85, sp = Math.hypot(this.vx, this.vy), cap = spd * mm;
      if (sp > cap) { this.vx *= cap / sp; this.vy *= cap / sp; }
    }
    this.physics(w, dt);
    // last safe ground (for pit respawn)
    if (this.state !== 'dash' && !w.grid.overlaps(this.x, this.y, this.r + 2, 'walk')) { this.lastSafeX = this.x; this.lastSafeY = this.y; }
    if (this.state === 'dash' && this.stateMs >= DASH_MS - 17) this.walkMode = 'walk';
    if (this.ember < this.stats.emberMax) void 0;
  }

  /** Priority: dash > special > heavy > light. allowCombo: light continues the combo within grace. */
  private tryActions(w: World, now: number, _allow: boolean) {
    const B = this.input!.buffer;
    const mv = this.input!.move();
    if (B.has('dash', now) && this.dashCharges >= 1) { B.consume('dash', now); this.startDash(w, mv); return; }
    const sp = this.weapon.moves[this.weapon.special];
    if (B.has('core', now) && this.ember >= (sp.emberCost ?? 0)) { B.consume('core', now); this.startMove(w, this.weapon.special); return; }
    if (B.has('heavy', now)) {
      B.consume('heavy', now);
      if (this.input!.held('heavy')) { this.state = 'charge'; this.stateMs = 0; this.chargeMs = 0; this.chargeLevel = 0; this.move = null; return; }
      this.startMove(w, this.weapon.heavy.levels[0].move); return;
    }
    if (B.has('melee', now) || (this.input!.held('melee') && this.weapon.moves[this.comboNext ?? this.weapon.light]?.autoRepeat)) {
      B.consume('melee', now);
      const id = this.comboNext && w.time <= this.comboUntil ? this.comboNext : this.weapon.light;
      this.startMove(w, id);
    }
  }

  startDash(w: World, mv: { x: number; y: number }) {
    this.endMove(w);
    let dx = mv.x, dy = mv.y;
    if (!dx && !dy) { dx = Math.cos(this.aim); dy = Math.sin(this.aim); }
    const l = Math.hypot(dx, dy); this.dashDirX = dx / l; this.dashDirY = dy / l;
    this.facing = Math.atan2(dy, dx);
    this.state = 'dash'; this.stateMs = 0; this.perfectUsed = false; this.dashStartT = w.time;
    this.dashCharges--; this.walkMode = 'fly';
    this.comboNext = null;
    w.sfx('dash', this.x, this.y);
    w.triggers.fire('dash', w, { x: this.x, y: this.y }, w.time);
    this.log.push({ t: w.time, ev: 'dash' });
  }

  startMove(w: World, id: string) {
    const m = this.weapon.moves[id];
    if (!m) return;
    if (m.emberCost) { if (this.ember < m.emberCost) return; this.ember -= m.emberCost; w.triggers.fire('special', w, { x: this.x, y: this.y }, w.time); }
    this.endMove(w);
    this.move = m; this.moveMs = 0; this.state = 'attack'; this.stateMs = 0;
    this.moveAim = this.aim; this.facing = this.aim;
    this.spawned.clear();
    this.comboNext = m.next ?? null;
    this.log.push({ t: w.time, ev: 'move:' + id });
  }
  private endMove(w: World) {
    if (this.move) { w.hitboxes = w.hitboxes.filter((h) => (h as any).owner !== this); }
    this.move = null;
  }

  private updateMove(w: World, dt: number, now: number) {
    const m = this.move!;
    const as = this.stats.attackSpeed * this.statuses.speedMult;
    const prev = this.moveMs;
    this.moveMs += dt * 1000 * as;
    const t = this.moveMs;
    if (m.aimLock === 'startup' && t < m.startup) this.moveAim = this.aim;
    this.facing = this.moveAim;
    const ca = Math.cos(this.moveAim), sa = Math.sin(this.moveAim);
    // movement: brake, plus step-forward impulse (stops at enemy contact)
    const mm = m.moveMult ?? 0, mv = this.input!.move(), spd = this.stats.moveSpeed;
    this.vx += (mv.x * spd * mm - this.vx) * expK(30, dt); this.vy += (mv.y * spd * mm - this.vy) * expK(30, dt);
    if (m.step && t > m.step.t0 && prev < m.step.t1) {
      const span = m.step.t1 - m.step.t0;
      const seg = (Math.min(t, m.step.t1) - Math.max(prev, m.step.t0)) / span;
      let d = m.step.dist * seg;
      if (!m.step.ignoreEnemies) for (const e of w.actors) {
        if (e === this || e.dead || e.team === 0) continue;
        const ex = e.x - this.x, ey = e.y - this.y, fd = ex * ca + ey * sa;
        if (fd > 0 && Math.abs(-ex * sa + ey * ca) < e.r + this.r && fd - e.r - this.r - 2 < d) d = Math.max(0, fd - e.r - this.r - 2);
      }
      const r = w.grid.move(this.x, this.y, this.r, ca * d, sa * d, m.step.mode ?? 'walk');
      this.x = r.x; this.y = r.y;
    }
    // active-start: swing sfx, smear, camera kick
    if (prev < m.startup && t >= m.startup) {
      w.sfx(m.sfx, this.x, this.y, { pitch: 0.95 + w.rng.next() * 0.1 });
      if (m.kind === 'special') { const cb = w.vfx('core_burst'); if (cb) w.addFx(cb, this.x, this.y - 12, 55, Layer.Over); }
      if (m.camKick) w.kick(ca, sa, m.camKick);
    }
    for (const s of m.smear ?? []) if (prev < s.t && t >= s.t) this.spawnSmear(w, m, s);
    for (const sa2 of m.sfxAt ?? []) if (prev < sa2.t && t >= sa2.t) w.sfx(sa2.id, this.x, this.y);
    // hitboxes
    m.hits.forEach((h, i) => {
      const key = 'h' + i;
      if (t >= h.t0 && !this.spawned.has(key)) {
        this.spawned.add(key);
        const ax = this.x, ay = this.y, aim = this.moveAim;
        const hb = w.addHitbox({
          team: 0, life: (h.t1 - h.t0) / 1000 / as, rehit: h.rehitMs ? h.rehitMs / 1000 : undefined,
          shape: () => placeShape(h.shape, h.anchored ? ax : this.x, h.anchored ? ay : this.y, aim),
          info: { amount: h.dmg, team: 0, weight: h.weight, poise: h.poise, kb: h.kb, hitstop: h.hitstop, kick: h.kick, shake: h.shake, status: h.status, source: this, kind: m.kind, critBonus: h.critBonus,
            dirX: h.kbDir === 'fwd' ? ca : undefined, dirY: h.kbDir === 'fwd' ? sa : undefined },
          onHit: (tg, r) => { if (r.dealt > 0) this.gainEmber(h.emberGain ?? 5); if (h.kbDir === 'in') { tg.kbx = -tg.kbx; tg.kby = -tg.kby; } this.log.push({ t: w.time, ev: 'hit:' + m.id, v: r.dealt }); },
        });
        (hb as any).owner = this;
      }
    });
    for (const [i, p] of (m.proj ?? []).entries()) {
      const key = 'p' + i;
      if (t >= p.t && !this.spawned.has(key)) {
        this.spawned.add(key);
        const n = p.count ?? 1;
        for (let k = 0; k < n; k++) {
          const a = this.moveAim + (n > 1 ? ((k / (n - 1)) - 0.5) * ((p.spreadDeg ?? 0) * Math.PI / 180) : 0);
          w.spawnProjectile({ team: 0, x: this.x + Math.cos(a) * 8, y: this.y - 6 + Math.sin(a) * 8, vx: Math.cos(a) * p.speed, vy: Math.sin(a) * p.speed, r: p.r, life: p.life, kind: p.kind,
            info: { amount: p.dmg, team: 0, weight: 'special', kb: p.kb, poise: p.poise, status: p.status, kind: m.kind, kick: 1.5 }, pierce: p.pierce ?? 0, light: [40, 0xf5822a, 1.1], source: this });
        }
      }
    }
    // cancels (buffered inputs fire the moment the window opens)
    const B = this.input!.buffer;
    if (t >= m.dashCancelFrom && B.has('dash', now) && this.dashCharges >= 1) { B.consume('dash', now); this.startDash(w, this.input!.move()); return; }
    if (t >= m.comboCancelFrom) {
      if (B.has('melee', now) && m.next) { B.consume('melee', now); this.startMove(w, m.next); return; }
      if (B.has('heavy', now) || B.has('core', now)) { this.state = 'free'; this.endMove(w); this.tryActions(w, now, true); if (this.state !== 'free') return; }
    }
    // Breaker: holding melee through light1 rolls into the charged heavy (no extra binding needed)
    if (t >= totalMs(m) && m.id === 'light1' && this.input!.held('melee') && !B.has('melee', now)) {
      this.endMove(w); this.state = 'charge'; this.stateMs = 0; this.chargeMs = 0; this.chargeLevel = 0; return;
    }
    if (t >= totalMs(m)) {
      this.comboUntil = w.time + this.weapon.comboGraceMs / 1000;
      this.endMove(w);
      this.state = 'free'; this.stateMs = 0;
      this.tryActions(w, now, true);
    }
  }

  private spawnSmear(w: World, _m: MoveDef, s: NonNullable<MoveDef['smear']>[number]) {
    const fm = s.frameMs ?? 40;
    let frames: Baked[] | null = null;
    let oy = 7;
    if (s.vfx) {
      const a: BakedAnim | null = getSmearAnim(s.vfx, this.moveAim, Math.cos(this.moveAim) < -0.01);
      if (a && a.frames.length) { frames = a.frames.map((f) => ({ canvas: f as HTMLCanvasElement, ox: a.ox, oy: a.oy })); oy = 0; }
    }
    if (!frames) {
      const ai = angIndex(this.moveAim), pal = s.pal ?? this.weapon.smearPal;
      frames = [0, 1, 2].map((f) => (s.type === 'thrust' ? thrustSmear(s.fwd0 ?? 0, s.fwd1 ?? 40, s.w ?? 6, ai, f, pal) : arcSmear(s.r, s.r0 ?? s.r * 0.4, s.type === 'ring' ? 360 : s.arc ?? 150, s.dir ?? 1, ai, f, pal)));
    }
    w.fx.push({ b: frames, x: this.x, y: this.y - oy, t: 0, frameMs: fm, layer: Layer.Over, glow: true, sortY: this.y + 2 } as any); // above actors so a target's hit flash never hides the arc
  }

  /** True when an actor or wall sprite drawn in front (larger feet y) overlaps the hunter's body. */
  isOccluded(w: World): boolean {
    for (const e of w.actors) {
      // drawn in front = larger feet y, or equal y (ties draw later-spawned actors on top) — G-013: the old +1 margin
      // missed a brute walking INTO the hunter
      if (e === this || e.dead || e.y < this.y) continue;
      const hw = Math.max(8, e.hurtR * 1.7), top = e.y - Math.max(16, e.hurtY * 2.8);
      if (Math.abs(e.x - this.x) < hw + 3 && this.y > top + 4) return true;
    }
    const uppers = (w as any).occluders as Array<{ x: number; y: number; sortY: number; canvas: HTMLCanvasElement }> | undefined;
    if (uppers) for (const u of uppers) if (u.sortY > this.y && this.x > u.x + 2 && this.x < u.x + u.canvas.width - 2 && this.y - 6 > u.y && this.y - 20 < u.y + u.canvas.height) return true;
    return false;
  }

  override statusTick(id: 'burn' | 'shock' | 'rend' | 'slow', dmg: number) { this.worldRef?.damage(this, { amount: dmg, team: 1, weight: 'tick', canCrit: false }); void id; }
  statusProc() {}

  // ------------------------------------------------------------ draw
  draw(w: World, alpha: number) {
    const R = w.renderer;
    const x = this.ix(alpha), y = this.iy(alpha);
    // Rook body+armour sheet ('rook' = tier 0, 'rook@a1/2' bake the armour layer in; identical keys/timings)
    const sheet = getCharacterSheet(this.armorTier ? `rook@a${this.armorTier}` : 'rook');
    const wp = this.weapon.id;
    let keys: string[], t = this.stateMs;
    let warp: MoveDef | null = null;
    switch (this.state) {
      case 'attack': keys = this.move!.kind === 'special' ? ['ability', `${wp}.special`, 'idle'] : [`${wp}.${this.move!.anim}`, `${wp}.light1`, 'idle']; warp = this.move; break;
      case 'charge': keys = [`${wp}.heavyCharge`, `${wp}.idle`, 'idle']; break;
      case 'dash': keys = [`${wp}.dash`, 'dash', 'run']; break;
      case 'hurt': keys = [`${wp}.hit`, 'hit', 'idle']; break;
      case 'dead': keys = ['death', 'hit']; t = this.deadMs; break;
      default: {
        t = w.time * 1000;
        if (this.gun.vent) { keys = ['vent', 'aim', 'idle']; t = this.gun.vent.t; break; }
        if (this.gun.firingRecently) {
          // aim set: strafe / backpedal relative to the aim so the legs read correctly while shooting
          // standing: the body 'fire' recoil anim restarts on every shot (cycles during held fire); else hold 'aim'
          // body 'fire' (150 ms recoil lean) restarts on every shot; while moving fast the leg cycle wins (aim_run/strafe)
          if (this.speed < 40 && this.gun.msSinceShot < 150) { keys = ['fire', 'aim', 'idle']; t = this.gun.msSinceShot; }
          else if (this.speed < 12) keys = ['aim', 'idle'];
          if (this.speed >= 12 && !(this.speed < 40 && this.gun.msSinceShot < 150)) {
            const rel = Math.atan2(Math.sin(Math.atan2(this.vy, this.vx) - this.aim), Math.cos(Math.atan2(this.vy, this.vx) - this.aim));
            keys = Math.abs(rel) < 0.8 ? ['aim_run', 'run'] : Math.abs(rel) > 2.3 ? ['backpedal', 'run'] : rel > 0 ? ['strafeR', 'run'] : ['strafeL', 'run'];
          }
        } else keys = this.speed > 12 ? [`${wp}.run`, 'run'] : [`${wp}.idle`, 'idle'];
      }
    }
    const res = resolveAnim(sheet, keys, this.facing);
    if (!res) return;
    const a = res.anim;
    const fi = warp ? warpFrame(a, this.moveMs, warp.startup, warp.active, warp.recovery) : frameAt(a, t);
    const blink = w.time < this.iframeUntil && this.state !== 'dash' && Math.floor(w.time * 20) % 2 === 0;
    let fall = 1;
    if (this.falling > 0) fall = this.falling / 0.45;
    R.drawSprite(a.frames[fi] as HTMLCanvasElement, (a.emissive?.[fi] ?? null) as HTMLCanvasElement | null, x - a.ox, y - a.oy + (1 - fall) * 10, {
      flip: res.flip, flash: this.flash > 0 ? 1 : this.state === 'charge' && this.chargeLevel === 2 && Math.floor(w.time * 12) % 2 ? 0.35 : 0, alpha: (blink ? 0.45 : 1) * fall, sortY: y, selfLit: 0.15,
    });
    // gun layer: hunter-vfx gun sheet (16 native angles; hold a<i>, fire recoil f<i>, alt charge c<i>) at the hand anchor,
    // behind the body when aiming up (sin(aim) < -0.35). Falls back to the TEMP procedural gun if the sheet is missing.
    if (!this.dead && this.state !== 'dash' && this.state !== 'attack' && this.state !== 'charge') {
      const arch = this.gun.def.id;
      const gi = gunDirIndex(this.aim);
      const gsh = getGunSheet(arch as any, this.gunTier);
      const sinceShot = this.gun.msSinceShot;
      const key = this.gun.chargeMs >= 0 ? `c${gi}` : sinceShot < 150 ? `f${gi}` : `a${gi}`;
      const ga = (gsh.anims[key] ?? gsh.anims[`a${gi}`])?.side;
      const anc = ROOK_HAND_ANCHOR[res.facing] ?? { x: 0, y: -12 };
      const ax = x + (res.flip ? -anc.x : anc.x), ay = y + anc.y;
      const behind = Math.sin(this.aim) < -0.35;
      if (ga && ga.frames.length) {
        const gf = key.startsWith('f') ? frameAt({ ...ga, loop: false }, sinceShot) : frameAt(ga, w.time * 1000);
        R.drawSprite(ga.frames[gf] as HTMLCanvasElement, (ga.emissive?.[gf] ?? null) as HTMLCanvasElement | null, ax - ga.ox - Math.cos(this.aim) * this.gun.recoil * 0.5, ay - ga.oy - Math.sin(this.aim) * this.gun.recoil * 0.5, { sortY: behind ? y - 0.5 : y + 0.5, selfLit: 0.15 });
      } else {
        const gs = gunSprite(arch, gi);
        R.drawSprite(gs.canvas, gs.emissive, ax - gs.ox, ay - gs.oy, { sortY: behind ? y - 0.5 : y + 0.5, selfLit: 0.15 });
      }
      this.handX = ax; this.handY = ay;
    }
    this.gun.draw(w);
    // occlusion silhouette (V-011): when a taller sprite in front covers the hunter, redraw the hunter on top as a
    // crisp cyan outline + sparse dither fill (player accent), rasterised in the 640x360 target like any sprite.
    if (!this.dead && this.isOccluded(w)) {
      const sil = silhouette(a.frames[fi] as HTMLCanvasElement);
      R.drawSprite(sil, sil, x - a.ox, y - a.oy, { flip: res.flip, layer: Layer.Top, glow: true, sortY: y });
    }
    // lantern light + player light
    R.light(x, y - 8, 96, 0xffb45c, 0.75); // ember lantern: the player's own warm pool
    R.light(x, y - 8, 26, 0x4fd2e6, 0.25);
    if (this.state === 'charge') R.decal({ kind: 'ring', x, y, r: 14 + this.chargeLevel * 6, r0: 12 + this.chargeLevel * 6, scheme: 'player', progress: 1, alpha: 0.7 });

  }
}

const silCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/** Cyan occlusion silhouette of a frame: 1 px outline (cyan[3]) + 1-in-4 dither fill (cyan[1]). Cached per frame. */
function silhouette(src: HTMLCanvasElement): HTMLCanvasElement {
  const hit = silCache.get(src);
  if (hit) return hit;
  const w = src.width, h = src.height;
  const d = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 128 && !isShadow(d, (y * w + x) * 4);
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d')!;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on(x, y)) continue;
    const edge = !on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1);
    if (edge) { g.fillStyle = '#4fd2e6'; g.fillRect(x, y, 1, 1); }
    else if ((x + y * 2) % 4 === 0) { g.fillStyle = '#126c8c'; g.fillRect(x, y, 1, 1); }
  }
  silCache.set(src, out);
  return out;
}
/** baked ground shadow pixels (ink[0] at partial alpha) are not part of the body */
function isShadow(d: Uint8ClampedArray, i: number) { return d[i + 3] < 250 && d[i] < 12 && d[i + 1] < 14 && d[i + 2] < 20; }
