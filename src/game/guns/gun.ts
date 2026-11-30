/**
 * GunRuntime: executes a GunDef for Rook — fire modes, heat / overheat / active vent (perfect vent buff), bloom,
 * recoil (sprite + camera), muzzle flash, tracers, shells, impact sparks/decals (via World), grenades, remote charges,
 * chain beam, arc mines. One instance per equipped gun.
 */
import type { World, Projectile } from '../world';
import type { Player } from '../player';
import type { Input } from '../../engine/input';
import type { FireDef, GunDef } from './types';
import { shapeHitsCircle } from '../../engine/shapes';
import { Layer } from '../../engine/render/renderer';

const DEG = Math.PI / 180;

interface Placed { x: number; y: number; t: number; armed: boolean; kind: 'remote' | 'mine'; landT: number; sx: number; sy: number }

export class GunRuntime {
  heat = 0;
  overheated = false;
  vent: { t: number; dur: number; forced: boolean; tried: boolean } | null = null;
  lastVentResult: { t: number; perfect: boolean } | null = null;
  private cd = 0;
  private sinceShot = 99;
  bloom = 0; // current extra spread (deg)
  recoil = 0; // sprite recoil px (decays)
  private burstLeft = 0; private burstT = 0; private burstDef: FireDef | null = null;
  chargeMs = -1;
  private steamT = 0;
  private beamT = 0;
  beamTarget: { x: number; y: number } | null = null;
  beamVisual = 0;
  placed: Placed[] = [];
  shots = 0;

  constructor(public def: GunDef) {}
  /** build stats (systems computeStats/computeBuild) scale the gun's base values; defaults keep the base */
  private st: { heatCapacity?: number; coolRate?: number; fireRate?: number; spread?: number; projectileSpeed?: number; pierce?: number } = {};
  bindStats(s: { heatCapacity?: number; coolRate?: number; fireRate?: number; spread?: number; projectileSpeed?: number; pierce?: number }) { this.st = s; }
  get heatMax() { return this.def.heatMax * ((this.st.heatCapacity ?? 100) / 100); }
  private get coolRateEff() { return this.def.coolRate * ((this.st.coolRate ?? 35) / 35); }
  private rate(f: FireDef) { return f.rate * (this.st.fireRate ?? 1); }

  get ventFrac() { return this.vent ? Math.min(1, this.vent.t / this.vent.dur) : 0; }
  /** 0..1 alt cooldown remaining (shared fire cooldown while the last shot was an alt) */
  get altCooldownFrac() { return this.cd > 0 ? Math.min(1, this.cd * this.rate(this.def.alt)) : 0; }
  get msSinceShot() { return this.sinceShot * 1000; }
  get firingRecently() { return this.sinceShot < 0.45 || this.chargeMs >= 0; }

  /** muzzle = Rook's hand anchor (art contract) + aim dir × muzzle length */
  muzzle(p: Player): { x: number; y: number } {
    const a = p.aim;
    const hx = p.handX || p.x, hy = p.handY || p.y - 12;
    const dx = p.handX ? hx - p.x : 0, dy = p.handY ? hy - p.y : -12;
    return { x: p.x + dx + Math.cos(a) * this.def.muzzleDist, y: p.y + dy + Math.sin(a) * this.def.muzzleDist };
  }

  /** Called every sim step. canFire = Rook is in a state that allows shooting. */
  update(w: World, p: Player, inp: Input, dt: number, canFire: boolean) {
    const d = this.def;
    const now = w.loop.gameMs;
    this.cd -= dt; this.sinceShot += dt;
    this.recoil *= Math.exp(-18 * dt);
    this.beamVisual = Math.max(0, this.beamVisual - dt);
    const bl = d.primary.bloom;
    if (bl) this.bloom = Math.max(0, this.bloom - bl.recover * dt);
    // cooling
    if (!this.vent && this.sinceShot > d.coolDelay) this.heat = Math.max(0, this.heat - this.coolRateEff * dt);
    // vent (active reload)
    if (this.vent) {
      this.vent.t += dt * 1000;
      if (inp.buffer.consume('vent', now) && !this.vent.tried) {
        const f = this.ventFrac;
        this.vent.tried = true;
        if (f >= d.sweet[0] && f <= d.sweet[1]) {
          this.vent = null; this.heat = 0; this.overheated = false;
          p.addBuff('damage', d.perfect.dmgMult, d.perfect.seconds);
          this.lastVentResult = { t: w.time, perfect: true };
          w.sfx('vent_perfect', p.x, p.y); w.ring(p.x, p.y, 22, 'player');
          p.log.push({ t: w.time, ev: 'vent_perfect' });
          w.triggers.fire('perfectVent', w, { x: p.x, y: p.y, source: p }, w.time);
        } else {
          this.vent.dur *= 1.35; // fumbled: longer vent
          this.lastVentResult = { t: w.time, perfect: false };
          w.sfx('ui_error', p.x, p.y);
        }
      }
      if (this.vent && this.vent.t >= this.vent.dur) { this.vent = null; this.heat = 0; this.overheated = false; }
      this.chargeMs = -1; this.burstLeft = 0;
      // vent_steam VFX (hunter-vfx, origin at the gun) every ~0.3 s while venting; particle fallback
      this.steamT -= dt;
      if (this.steamT <= 0) { this.steamT = 0.3; const st = w.vfx('vent_steam'); const m = this.muzzle(p); if (st) w.addFx(st, p.handX || m.x, p.handY || m.y, 60, Layer.Over); }
      if (Math.floor(w.time * 30) % 2 === 0) w.particle(this.muzzle(p).x, this.muzzle(p).y, w.rng.range(-20, 20), -w.rng.range(20, 50), 0.4, 0x97abc6, 1, { glow: false, drag: 2 });
      return;
    }
    if (inp.buffer.consume('vent', now) && this.heat > 12) { this.startVent(w, p, false); return; }
    // burst continuation
    if (this.burstLeft > 0 && this.burstDef) {
      this.burstT -= dt * 1000;
      if (this.burstT <= 0 && canFire) { this.shoot(w, p, this.burstDef); this.burstLeft--; this.burstT = this.burstDef.burst!.gapMs; }
      return;
    }
    // remote charges / mines tick
    this.tickPlaced(w);
    if (!canFire) { this.chargeMs = -1; return; }
    // alt first (charge/hold modes), then primary
    const alt = d.alt, pri = d.primary;
    if (this.handle(w, p, inp, alt, 'alt', now, dt)) return;
    this.handle(w, p, inp, pri, 'fire', now, dt);
  }

  private handle(w: World, p: Player, inp: Input, f: FireDef, act: 'fire' | 'alt', now: number, dt: number): boolean {
    const held = inp.held(act);
    switch (f.mode) {
      case 'auto':
        if (held && this.cd <= 0) { this.shoot(w, p, f); this.cd = 1 / this.rate(f); return true; }
        return held;
      case 'semi':
        if (this.cd <= 0 && inp.buffer.consume(act, now)) { this.shoot(w, p, f); this.cd = 1 / this.rate(f); return true; }
        return false;
      case 'burst':
        if (this.cd <= 0 && inp.buffer.consume(act, now)) {
          this.burstDef = f; this.burstLeft = f.burst!.count - 1; this.burstT = f.burst!.gapMs; this.shoot(w, p, f); this.cd = 1 / this.rate(f); return true;
        }
        return false;
      case 'charge': {
        if (held && this.cd <= 0) {
          if (this.chargeMs < 0) { this.chargeMs = 0; w.sfx('rail_charge', p.x, p.y); }
          this.chargeMs += dt * 1000;
          if (Math.random() < 0.6) { const m = this.muzzle(p); const a = Math.random() * 6.28; w.particle(m.x + Math.cos(a) * 8, m.y + Math.sin(a) * 8, -Math.cos(a) * 60, -Math.sin(a) * 60, 0.12, 0xa6f0f7, 1); }
          return true;
        }
        if (!held && this.chargeMs >= 0) {
          const ms = this.chargeMs; this.chargeMs = -1;
          w.sfxStop('rail_charge');
          if (ms >= f.charge!.minMs) { this.fireBeam(w, p, f, Math.min(1, ms / f.charge!.ms)); this.cd = 1 / this.rate(f); }
          return true;
        }
        return false;
      }
      case 'beam':
        if (held) {
          this.beamT -= dt * 1000;
          if (this.beamT <= 0) { this.beamTick(w, p, f); this.beamT = f.beam!.tickMs; }
          return true;
        }
        this.beamTarget = null;
        return false;
      case 'lob':
        if (this.cd <= 0 && inp.buffer.consume(act, now)) { this.throwGrenade(w, p, f, false); this.cd = 1 / this.rate(f); return true; }
        return false;
      case 'remote':
        if (this.cd <= 0 && inp.buffer.consume(act, now)) {
          const live = this.placed.filter((q) => q.kind === 'remote' && q.armed);
          if (live.length) { for (const q of live) this.detonate(w, q, f); this.placed = this.placed.filter((q) => !live.includes(q)); w.sfx('launcher_detonate', p.x, p.y); }
          else this.throwGrenade(w, p, f, true);
          this.cd = 1 / this.rate(f); return true;
        }
        return false;
      case 'mine':
        if (this.cd <= 0 && inp.buffer.consume(act, now)) {
          const t = this.target(p, f.mine!.maxRange);
          this.placed.push({ x: t.x, y: t.y, t: 0, armed: false, kind: 'mine', landT: 0.2, sx: p.x, sy: p.y - 10 });
          this.addHeat(w, p, f.heat); this.cd = 1 / this.rate(f); this.sinceShot = 0;
          w.sfx(f.sfx, p.x, p.y); this.recoil = f.recoil; return true;
        }
        return false;
    }
  }

  private target(p: Player, maxRange: number) {
    const dx = p.aimX - p.x, dy = p.aimY - p.y, d = Math.hypot(dx, dy) || 1, r = Math.min(maxRange, d);
    return { x: p.x + (dx / d) * r, y: p.y + (dy / d) * r };
  }

  private addHeat(w: World, p: Player, h: number) {
    this.heat += h;
    if (this.heat >= this.heatMax) { this.heat = this.heatMax; this.overheated = true; w.sfx('overheat', p.x, p.y); this.startVent(w, p, true); w.triggers.fire('overheat', w, { x: p.x, y: p.y, source: p }, w.time); }
  }
  startVent(w: World, p: Player, forced: boolean) {
    this.vent = { t: 0, dur: this.def.ventMs * (forced ? 1.25 : 1), forced, tried: false };
    this.steamT = 0;
    w.sfx('vent', p.x, p.y);
    p.log.push({ t: w.time, ev: forced ? 'overheat' : 'vent' });
  }

  private feel(w: World, p: Player, f: FireDef) {
    const m = this.muzzle(p);
    this.recoil = Math.min(8, this.recoil + f.recoil);
    w.kick(-Math.cos(p.aim), -Math.sin(p.aim), f.kick);
    if (f.shake) w.shake(f.shake);
    w.muzzleFlash(m.x, m.y, p.aim, f.muzzle ?? 'small', this.def.core, this.def.id);
    for (let i = 0; i < (f.shells ?? 0); i++) w.ejectShell(p.x, p.y - 9, p.aim);
    w.sfx(f.sfx, undefined, undefined, { pitch: 0.96 + w.rng.next() * 0.08 }); // player-centric: non-spatial
    this.sinceShot = 0; this.shots++;
  }

  shoot(w: World, p: Player, f: FireDef) {
    const m = this.muzzle(p);
    const n = f.pellets ?? 1;
    const spread = (f.bloom ? f.bloom.base + this.bloom : 0) * DEG * (this.st.spread ?? 1);
    for (let i = 0; i < n; i++) {
      const fan = n > 1 ? ((i / (n - 1)) - 0.5) * (f.fanDeg ?? 0) * DEG + (w.rng.next() - 0.5) * 4 * DEG : 0;
      const a = p.aim + fan + (w.rng.next() - 0.5) * 2 * spread;
      const sp = f.speed * (this.st.projectileSpeed ?? 1) * (n > 1 ? w.rng.range(0.85, 1.1) : 1);
      const q = w.spawnProjectile({
        team: 0, x: m.x, y: m.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: f.r, life: f.life * (n > 1 ? w.rng.range(0.8, 1.1) : 1), kind: 'bullet',
        info: { amount: f.dmg, team: 0, weight: f.hitstop ? 'heavy' : 'light', kb: f.kb, poise: f.poise, hitstop: f.hitstop ?? 0, kick: f.hitstop ? 1.5 : 0.35, status: f.status, kind: f === this.def.alt ? 'alt' : 'primary', source: p, shake: f.hitstop ? f.shake : 0 },
        pierce: (f.pierce ?? 0) + (this.st.pierce ?? 0), light: n > 1 && i % 3 ? undefined : [14, 0x4fd2e6, 0.5], source: p,
      });
      q.tracer = f.tracer.len; q.color = f.tracer.color; q.width = f.tracer.width ?? 1; q.z = 10;
      q.vfx = n > 1 ? 'proj_pellet' : f === this.def.alt && this.def.id === 'scatter' ? 'proj_slug' : 'proj_bullet';
    }
    if (f.bloom) this.bloom = Math.min(f.bloom.max - f.bloom.base, this.bloom + f.bloom.per);
    this.addHeat(w, p, f.heat);
    this.feel(w, p, f);
  }

  private fireBeam(w: World, p: Player, f: FireDef, k: number) {
    const m = this.muzzle(p);
    const ca = Math.cos(p.aim), sa = Math.sin(p.aim);
    const L = 320;
    const hitT = w.grid.segment(m.x, m.y, m.x + ca * L, m.y + sa * L, 'shot');
    const len = hitT >= 0 ? hitT * L : L;
    const dmg = f.dmg + (f.charge!.dmgMax - f.dmg) * k;
    const x0 = m.x, y0 = m.y + 10, x1 = x0 + ca * len, y1 = y0 + sa * len; // hit on the ground plane
    w.addHitbox({ team: 0, life: 0.06, shape: () => ({ k: 'capsule', x1: x0, y1: y0, x2: x1, y2: y1, r: f.r + 2 * k }),
      info: { amount: dmg, team: 0, weight: 'heavy', kb: f.kb, poise: f.poise, hitstop: f.hitstop, kick: f.kick, shake: f.shake, kind: 'alt', source: p, dirX: ca, dirY: sa } });
    w.beamFx(m.x, m.y, m.x + ca * len, m.y + sa * len, 2 + Math.round(2 * k), 0.16);
    w.impact(m.x + ca * len, m.y + sa * len + 10, p.aim, true);
    this.addHeat(w, p, f.heat + (f.charge!.heatMax - f.heat) * k);
    this.feel(w, p, { ...f, kick: f.kick * (0.5 + k), recoil: f.recoil * (0.5 + k) });
  }

  private beamTick(w: World, p: Player, f: FireDef) {
    const b = f.beam!;
    const m = this.muzzle(p);
    let best: any = null, bd = b.range;
    for (const e of w.actors) {
      if (e.dead || e.team === 0) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > bd) continue;
      const da = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - p.aim), Math.cos(Math.atan2(dy, dx) - p.aim)));
      if (da > (b.coneDeg / 2) * DEG) continue;
      if (!w.grid.lineOfSight(m.x, m.y + 10, e.x, e.y)) continue;
      best = e; bd = d;
    }
    this.addHeat(w, p, f.heat);
    this.sinceShot = 0;
    this.recoil = f.recoil;
    if (!best) {
      // fizzle arc into empty space
      const ex = m.x + Math.cos(p.aim) * b.range * 0.55, ey = m.y + Math.sin(p.aim) * b.range * 0.55;
      w.arcFx(m.x, m.y, ex, ey); this.beamTarget = { x: ex, y: ey }; this.beamVisual = 0.1;
      return;
    }
    w.arcFx(m.x, m.y, best.x, best.y - best.hurtY);
    w.damage(best, { amount: f.dmg, team: 0, weight: 'light', kb: f.kb, poise: f.poise, hitstop: 0, kind: 'primary', source: p, status: f.status, kick: 0.2 });
    // chain
    let from = best; const seen = new Set([best.id]);
    for (let i = 0; i < b.chain; i++) {
      let nx: any = null, nd = b.chainRange;
      for (const e of w.actors) { if (e.dead || e.team === 0 || seen.has(e.id)) continue; const d = Math.hypot(e.x - from.x, e.y - from.y); if (d < nd) { nd = d; nx = e; } }
      if (!nx) break;
      seen.add(nx.id);
      w.arcFx(from.x, from.y - from.hurtY, nx.x, nx.y - nx.hurtY);
      w.damage(nx, { amount: f.dmg * 0.6, team: 0, weight: 'tick', kind: 'gun', source: p, status: f.status, canCrit: false });
      from = nx;
    }
    this.beamTarget = { x: best.x, y: best.y - best.hurtY }; this.beamVisual = 0.1;
    this.shots++; w.sfx(f.sfx, undefined, undefined, { volume: 0.6 }); // arc_fire per ~100 ms tick while held
    w.renderer.light(m.x, m.y, 40, 0x4fd2e6, 0.8);
  }

  private throwGrenade(w: World, p: Player, f: FireDef, remote: boolean) {
    const L = f.lob!;
    const m = this.muzzle(p);
    const t = this.target(p, L.maxRange);
    if (remote) {
      this.placed.push({ x: t.x, y: t.y, t: 0, armed: false, kind: 'remote', landT: L.flight, sx: m.x, sy: m.y });
    } else {
      const tele = w.telegraph({ kind: 'circle', x: t.x, y: t.y, r: L.radius, dur: L.flight, scheme: 'player', alpha: 0.55 });
      w.spawnProjectile({ team: 0, x: m.x, y: m.y, vx: 0, vy: 0, r: L.radius, life: L.flight + 0.1, kind: 'grenade', pierce: 0, source: p,
        info: { amount: 0, team: 0, weight: 'light' },
        lob: { sx: m.x, sy: m.y, tx: t.x, ty: t.y, dur: L.flight, t: 0, h: 34, tele },
        onLand: (ww, pr) => this.boom(ww, pr.x, pr.y, f), light: [24, 0xf5822a, 0.9] });
    }
    this.addHeat(w, p, f.heat);
    this.feel(w, p, f);
  }

  private boom(w: World, x: number, y: number, f: FireDef) {
    const r = f.lob?.radius ?? f.r;
    w.explode(x, y, r, f.dmg, f.kb ?? 200, f.lob?.status, 0);
    if (f.lob?.status === 'burn') w.addArea({ x, y, r: r * 0.7, team: 0, life: 2, tick: 0.5, dmg: 2, status: 'burn', scheme: 'hazard' });
    w.scorch(x, y, 3);
  }
  private detonate(w: World, q: Placed, f: FireDef) { this.boom(w, q.x, q.y, f); }

  private tickPlaced(w: World) {
    const dt = 1 / 60;
    for (const q of this.placed) {
      q.t += dt;
      if (!q.armed && q.t >= q.landT + (q.kind === 'mine' ? this.def.alt.mine!.armMs / 1000 : 0.05)) q.armed = true;
      if (q.kind === 'mine' && q.armed) {
        const M = this.def.alt.mine!;
        for (const e of w.actors) {
          if (e.dead || e.team === 0) continue;
          if (shapeHitsCircle({ k: 'circle', x: q.x, y: q.y, r: M.radius * 0.6 }, e.x, e.y, e.hurtR)) {
            q.t = -999; // consumed
            w.explode(q.x, q.y, M.radius, this.def.alt.dmg, this.def.alt.kb ?? 120, 'shock', 0);
            w.chain(null, q.x, q.y, M.chain, 90, this.def.alt.dmg * 0.5, 'shock');
            break;
          }
        }
      }
    }
    this.placed = this.placed.filter((q) => q.t > -100 && q.t < 20);
  }

  /** world-space visuals for placed charges / mines / beam (called from Player.draw) */
  draw(w: World) {
    const R = w.renderer;
    for (const q of this.placed) {
      const k = Math.min(1, q.t / q.landT);
      const x = q.sx + (q.x - q.sx) * k, y = q.sy + (q.y - q.sy) * k - (q.armed ? 0 : Math.sin(k * Math.PI) * 26);
      const blink = q.armed && Math.floor(w.time * (q.kind === 'mine' ? 6 : 3)) % 2 === 0;
      R.drawRect(x - 2, y - 2, 4, 4, 0x33476a, { sortY: q.y });
      R.drawRect(x - 1, y - 1, 2, 2, blink ? (q.kind === 'mine' ? 0xa6f0f7 : 0xffb45c) : 0x126c8c, { glow: true, sortY: q.y + 0.1 });
      if (q.armed) R.decal({ kind: 'ring', x: q.x, y: q.y, r: q.kind === 'mine' ? this.def.alt.mine!.radius * 0.6 : 8, r0: (q.kind === 'mine' ? this.def.alt.mine!.radius * 0.6 : 8) - 1, scheme: q.kind === 'mine' ? 'player' : 'hazard', progress: 1, alpha: 0.5 });
      if (blink) R.light(x, y, 18, q.kind === 'mine' ? 0x4fd2e6 : 0xf5822a, 0.6);
    }
  }
}

export type { Projectile };
