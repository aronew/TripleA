/**
 * COMBAT LABORATORY (?scene=lab, default). Hand-authored 40×24 arena with pillars, low cover and a pit.
 * Dev panel: F1 / backtick. Hitbox overlay: F2. Debug handle: window.__game.
 */
import { Cell, TILE, LOGICAL_W, LOGICAL_H, type LogicalMap } from '../../shared/types';
import type { EngineContext, Scene } from '../../engine/scene';
import { World } from '../world';
import { Player } from '../player';
import { createEnemy, ENEMIES } from '../enemies/registry';
import { TrainingDummy } from '../enemies/ashkar';
import { renderMapLayers, getPropSprite } from '../../art/env';
import { dressMap } from '../../art/env/dress';
import { drawText, drawHUD, settings } from '../../ui';
import { audio } from '../../audio';
import { hexRgb } from '../../engine/math';
import { totalMs } from '../weapons/types';
import { BLADE } from '../weapons/blade';
import { GUN_ORDER } from '../guns/defs';
import { computeBuild } from '../../systems';
import { getBossBar, getBossCinematic } from '../bosses';

export function labMap(): LogicalMap {
  const w = 40, h = 24;
  const cells = new Uint8Array(w * h).fill(Cell.Floor);
  const set = (x: number, y: number, v: Cell) => { if (x >= 0 && y >= 0 && x < w && y < h) cells[y * w + x] = v; };
  for (let x = 0; x < w; x++) { set(x, 0, Cell.Wall); set(x, 1, Cell.Wall); set(x, 2, Cell.Wall); set(x, h - 1, Cell.Wall); } // 3-row north wall (room for the observation window)
  for (let y = 0; y < h; y++) { set(0, y, Cell.Wall); set(w - 1, y, Cell.Wall); }
  for (const [px, py] of [[9, 6], [29, 6], [9, 16], [29, 16]]) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) set(px + i, py + j, Cell.Wall);
  for (let x = 17; x <= 22; x++) set(x, 5, Cell.Low);
  for (let y = 10; y <= 13; y++) set(4, y, Cell.Low);
  for (let y = 17; y <= 19; y++) for (let x = 18; x <= 21; x++) set(x, y, Cell.Pit);
  return { w, h, cells, biome: 'lab', seed: 1, floorIndex: 0, rooms: [], doors: [], props: [], playerStart: { x: 12, y: 12 }, bossRoomId: null, exitRoomId: null };
}

const DUMMY_POS = [[26, 11]];

export class LabScene implements Scene {
  readonly id = 'lab';
  ctx!: EngineContext;
  world!: World;
  player!: Player;
  uppers: Array<{ x: number; y: number; sortY: number; canvas: HTMLCanvasElement; emissive?: HTMLCanvasElement | null }> = [];
  mapLights: Array<{ x: number; y: number; radius: number; color: number; intensity: number; flicker?: number }> = [];
  panel: HTMLDivElement | null = null;
  panelOpen = false;
  lagHp = 100;
  uiTick = 0;

  enter(ctx: EngineContext) {
    this.ctx = ctx;
    const map = labMap();
    map.props = dressMap(map); // env set dressing; solid props get colliders below
    this.world = new World(map, ctx.renderer, ctx.loop);
    for (const pr of map.props) {
      if (!pr.solid) continue;
      const fp = getPropSprite(pr.kind, pr.variant, map.biome)?.footprint ?? { w: 1, h: 1 };
      for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) this.world.grid.propSolid.add((Math.floor(pr.y) + j) * map.w + Math.floor(pr.x) + i);
    }
    const layers = renderMapLayers(map);
    ctx.renderer.setGround(layers.ground, layers.groundEmissive);
    this.uppers = layers.uppers as any;
    (this.world as any).occluders = this.uppers.filter((u) => u.canvas.height > 20);
    this.mapLights = layers.lights.length ? layers.lights : [
      { x: 6 * TILE, y: 4 * TILE, radius: 150, color: 0xf5822a, intensity: 0.6, flicker: 0.15 },
      { x: 34 * TILE, y: 4 * TILE, radius: 150, color: 0xf5822a, intensity: 0.6, flicker: 0.15 },
      { x: 20 * TILE, y: 12 * TILE, radius: 220, color: 0x4f9e8f, intensity: 0.35 },
      { x: 20 * TILE, y: 18 * TILE, radius: 90, color: 0x9a6ad0, intensity: 0.35 },
    ];
    // exposure: the env ambient is a hue; normalise so the brightest channel is ~0.78 (lit areas go >1 via lights)
    // static (non-flickering) map lights are baked once; flickering ones stay per-frame
    ctx.renderer.setStaticLights(this.mapLights.filter((l) => (l.flicker ?? 0) < 0.06), map.w * TILE, map.h * TILE);
    this.mapLights = this.mapLights.filter((l) => (l.flicker ?? 0) >= 0.06);
    const amb = hexRgb(layers.ambient);
    // mood (V-002): ambient sits low (max channel 0.5) so authored map lights + the lantern form real pools
    const mx = Math.max(...amb, 0.01), k = 0.5 / mx;
    ctx.renderer.ambient = amb.map((v) => Math.min(1, v * k)) as [number, number, number];
    this.player = new Player(map.playerStart.x * TILE + 8, map.playerStart.y * TILE + 8);
    this.player.input = ctx.input;
    this.world.player = this.player;
    // stats from systems (computeBuild with an empty lab loadout); engine default if systems is unavailable
    try { this.player.applyBuild(this.world, computeBuild({ weapon: null, armor: null, charm: null })); this.player.hp = this.player.maxHp; } catch (e) { console.warn('[lab] computeBuild failed, using engine defaults', e); }
    this.world.add(this.player);
    for (const [x, y] of DUMMY_POS) this.world.add(new TrainingDummy(x * TILE + 8, y * TILE + 8));
    this.world.camera.snap(this.player.x, this.player.y);
    this.applySettings();
    settings.onChange(() => this.applySettings());
    try { audio.music('lab'); audio.ambience('lab'); } catch { /* optional */ }
    this.buildPanel();
    this.exposeDebug();
  }

  applySettings() {
    const s = settings.get();
    this.world.camera.shakeScale = s.screenShake;
    const km: Record<string, string[]> = {};
    // UI BindAction names -> engine actions (Direction v2: light=fire, heavy=alt, special=core)
    const map: Record<string, string> = { moveUp: 'up', moveDown: 'down', moveLeft: 'left', moveRight: 'right', light: 'fire', heavy: 'alt', special: 'core' };
    for (const [k, v] of Object.entries(s.keymap)) km[map[k] ?? k] = v;
    this.ctx.input.applyKeymap(km);
  }

  spawn(id: string, x?: number, y?: number) {
    const p = this.player;
    let sx = x, sy = y;
    if (sx === undefined || sy === undefined) {
      for (let k = 0; k < 30; k++) {
        const a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 90;
        sx = p.x + Math.cos(a) * d; sy = p.y + Math.sin(a) * d;
        if (!this.world.grid.overlaps(sx, sy, 14, 'walk') && this.world.camera.inView(sx, sy, 20)) break;
      }
    }
    const f = this.world.grid.nearestFree(sx!, sy!, 12, 'walk');
    const e = createEnemy(id, f.x, f.y);
    if (!e) return null;
    this.world.add(e);
    this.world.sfx('enemy_spawn', f.x, f.y);
    this.world.ring(f.x, f.y, 16, 'enemy');
    return e;
  }
  wave(n = 1) {
    const mix = [['cinder_husk', 'cinder_husk', 'slag_spitter'], ['forge_brute', 'cinder_husk', 'ember_mite', 'ember_mite', 'ember_mite'], ['slag_spitter', 'slag_spitter', 'cinder_husk', 'ember_mite', 'ember_mite', 'ember_mite', 'ember_mite']][(n - 1) % 3];
    for (const id of mix) this.spawn(id);
  }

  step(dt: number, frozen: boolean) {
    const inp = this.ctx.input;
    inp.beginStep(this.ctx.loop.gameMs);
    if (inp.pressed('devPanel')) this.togglePanel();
    if (inp.pressed('devHitbox')) this.world.debugHitboxes = !this.world.debugHitboxes;
    (['w1', 'w2', 'w3', 'w4', 'w5'] as const).forEach((k, i) => { if (inp.pressed(k)) this.player.setGun(GUN_ORDER[i]); });
    if (frozen) return;
    // aim at mouse world pos
    const l = this.ctx.renderer.screenToLogical(inp.mouseX, inp.mouseY);
    const v = this.world.camera.view();
    this.player.aimX = v.x + l.x; this.player.aimY = v.y + l.y;
    this.world.step(dt);
    if (this.player.dead && this.player.deadMs > 2200) this.respawn();
    const cine = getBossCinematic(this.world);
    if (cine) this.world.camera.follow(cine.x, cine.y);
    else this.world.camera.follow(this.player.x + Math.cos(this.player.aim) * 18, this.player.y - 8 + Math.sin(this.player.aim) * 12);
  }

  respawn() {
    const p = this.player;
    p.dead = false; p.hp = p.maxHp; p.state = 'free'; p.stateMs = 0; p.iframeUntil = this.world.time + 1.5;
    const s = this.world.map.playerStart; p.x = p.px = s.x * TILE + 8; p.y = p.py = s.y * TILE + 8;
  }

  render(alpha: number, realDt: number) {
    const R = this.ctx.renderer, w = this.world;
    w.stepReal(realDt * this.ctx.loop.effectiveScale);
    w.camera.update(realDt);
    R.time += realDt;
    const v = w.camera.view();
    for (const u of this.uppers) if (u.x < v.x + LOGICAL_W + 32 && u.x + u.canvas.width > v.x - 32 && u.y < v.y + LOGICAL_H + 64 && u.y + u.canvas.height > v.y - 32) R.drawSprite(u.canvas, u.emissive ?? null, u.x, u.y, { sortY: u.sortY, noOcclude: !u.emissive });
    for (const L of this.mapLights) R.light(L.x, L.y, L.radius, L.color, L.intensity * (1 - (L.flicker ?? 0) * (0.5 + 0.5 * Math.sin(R.time * 9 + L.x))));
    w.render(alpha);
    const p = this.player;
    R.lowHp = p.hp / p.maxHp < 0.3 && !p.dead ? 1 : 0;
    R.slow = this.ctx.loop.slowActive ? 1 : 0;
    R.flash *= 0.8;
    try { audio.setListener(p.x, p.y); } catch { /* */ }
    // UI canvas redraw + upload at 30 Hz (halves the per-frame texture upload on software GL)
    if ((this.uiTick = (this.uiTick + 1) % 2) === 0 || this.panelOpen) { this.drawUi(v.x, v.y); R.uiDirty = true; }
    R.render(v.x, v.y);
    if (this.panelOpen) this.updatePanel();
  }

  drawUi(vx: number, vy: number) {
    const ctx = this.ctx.renderer.uiCtx, w = this.world, p = this.player;
    ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
    w.drawOverlay(ctx, vx, vy, drawText as any);
    if (this.panelOpen) for (const a of w.actors) if (a instanceof TrainingDummy && !a.dead) {
      drawText(ctx, `DPS ${a.dps(w.time).toFixed(0)}`, Math.round(a.x - vx), Math.round(a.y - vy - 44), { align: 'center', outline: true, color: '#6c84a6' });
    }
    // diegetic heat / vent bar under Rook (TEMP until the UI agent's HUD has a heat widget)
    {
      const g = p.gun, bx = Math.round(p.x - vx - 10), by = Math.round(p.y - vy + 5);
      if (g.heat > 1 || g.vent) {
        ctx.fillStyle = '#04060b'; ctx.fillRect(bx - 1, by - 1, 22, 4);
        if (g.vent) {
          const s0 = g.def.sweet[0] * 20, s1 = g.def.sweet[1] * 20;
          ctx.fillStyle = '#126c8c'; ctx.fillRect(bx + s0, by, s1 - s0, 2);
          ctx.fillStyle = g.vent.tried ? '#5f554b' : '#e8feff'; ctx.fillRect(bx + Math.round(g.ventFrac * 20), by - 1, 1, 4);
        } else {
          const f = g.heat / g.heatMax;
          ctx.fillStyle = f > 0.8 ? '#f5822a' : '#4f9e8f'; ctx.fillRect(bx, by, Math.max(1, Math.round(f * 20)), 2);
        }
      }
      const lv = g.lastVentResult;
      if (lv && w.time - lv.t < 0.6) drawText(ctx, lv.perfect ? 'PERFECT VENT' : 'JAM', bx + 10, by + 4, { align: 'center', outline: true, color: lv.perfect ? '#a6f0f7' : '#8c7f6c' });
    }
    this.lagHp += (p.hp - this.lagHp) * 0.05;
    try {
      drawHUD(ctx, { hp: p.hp, maxHp: p.maxHp, lagHp: this.lagHp, ember: p.ember, emberMax: p.stats.emberMax, specialCost: 50, emberSegments: 2,
        dashCharges: p.dashCharges, dashMax: p.stats.dashCharges, dashRecharge: p.dashRecharge, statuses: p.statuses.list().map((s) => ({ ...s, kind: 'debuff' as const })),
        scrap: 0, ash: 0, weapon: p.gun.def.id as any, boss: getBossBar(w), device: this.ctx.input.device, time: w.time });
    } catch (e) {
      ctx.fillStyle = '#b7243a'; ctx.fillRect(8, 8, Math.round(100 * p.hp / p.maxHp), 4);
      ctx.fillStyle = '#f5822a'; ctx.fillRect(8, 14, Math.round(100 * p.ember / p.stats.emberMax), 2);
    }
  }

  // ------------------------------------------------------------ dev panel (DOM, dev-only)
  buildPanel() {
    const d = document.createElement('div');
    d.id = 'devpanel';
    d.style.cssText = 'position:fixed;top:8px;right:8px;width:250px;background:#0d1322ee;color:#e3d7bd;font:11px monospace;padding:8px;border:1px solid #256462;display:none;z-index:10;max-height:95vh;overflow:auto';
    const btn = (label: string, fn: () => void) => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'margin:2px;background:#141d33;color:#e3d7bd;border:1px solid #357f78;font:11px monospace;cursor:pointer'; b.onclick = (e) => { fn(); (e.target as HTMLElement).blur(); }; d.appendChild(b); };
    const hdr = (t: string) => { const h = document.createElement('div'); h.textContent = t; h.style.cssText = 'color:#4fd2e6;margin-top:6px'; d.appendChild(h); };
    hdr('SPAWN'); for (const id of ENEMIES.keys()) btn(id, () => this.spawn(id));
    btn('wave 1', () => this.wave(1)); btn('wave 2', () => this.wave(2)); btn('wave 3', () => this.wave(3));
    btn('clear', () => this.world.clearEnemies());
    hdr('PLAYER'); btn('godmode', () => { this.player.godmode = !this.player.godmode; }); btn('full ember', () => { this.player.ember = 100; });
    for (const g of GUN_ORDER) btn(g, () => this.player.setGun(g));
    hdr('TIME'); for (const s of [0.25, 0.5, 1]) btn('x' + s, () => { this.ctx.loop.timeScale = s; });
    hdr('VIEW'); btn('hitboxes (F2)', () => { this.world.debugHitboxes = !this.world.debugHitboxes; });
    const info = document.createElement('pre'); info.id = 'devinfo'; info.style.cssText = 'white-space:pre-wrap;margin:6px 0 0'; d.appendChild(info);
    document.body.appendChild(d);
    this.panel = d;
  }
  togglePanel() { this.panelOpen = !this.panelOpen; if (this.panel) this.panel.style.display = this.panelOpen ? 'block' : 'none'; }
  updatePanel() {
    const p = this.player, w = this.world, L = this.ctx.loop, m = p.move;
    const dps = w.stats.log.reduce((s, l) => s + l.d, 0) / 5;
    const el = document.getElementById('devinfo');
    if (el) el.textContent = `fps ${L.fps.toFixed(0)} frame ${L.frameMs.toFixed(1)}ms sim ${L.stepMs.toFixed(1)} render ${L.renderMs.toFixed(1)}
sprites ${this.ctx.renderer.stats.sprites} lights ${this.ctx.renderer.stats.lights}
enemies ${w.enemies().length} tokens ${[...w.tokens.used.values()].reduce((a, b) => a + b, 0)}/${w.tokens.cap}
player DPS(5s) ${dps.toFixed(1)}  god ${p.godmode}
dummy DPS(3s) ${w.actors.filter((a) => a instanceof TrainingDummy).map((a) => (a as TrainingDummy).dps(w.time).toFixed(0)).join(',')}
state ${p.state} ${p.stateMs.toFixed(0)}ms
move ${m ? `${m.id} t=${p.moveMs.toFixed(0)} S${m.startup}/A${m.active}/R${m.recovery} total ${totalMs(m)}
 combo≥${m.comboCancelFrom} dash≥${m.dashCancelFrom}` : '-'}
charge ${p.state === 'charge' ? p.chargeMs.toFixed(0) + 'ms L' + p.chargeLevel : '-'}
dash ${p.dashCharges}/${p.stats.dashCharges} ember ${p.ember.toFixed(0)}
hitstop ${L.hitstopFrames} scale ${L.effectiveScale.toFixed(2)}`;
  }

  exposeDebug() {
    const self = this;
    (window as any).__game = {
      get scene() { return self.id; },
      get player() { const p = self.player; return { x: p.x, y: p.y, vx: p.vx, vy: p.vy, speed: p.speed, state: p.state, stateMs: p.stateMs, move: p.move?.id ?? null, moveMs: p.moveMs, hp: p.hp, ember: p.ember, dash: p.dashCharges, inv: p.invulnerable(self.world), aim: p.aim }; },
      get counts() { const w = self.world; return { actors: w.actors.length, enemies: w.enemies().length, projectiles: w.projectiles.length, particles: w.particles.length, hitboxes: w.hitboxes.length, telegraphs: w.telegraphs.length }; },
      get fps() { return self.ctx.loop.fps; },
      get timing() { const L = self.ctx.loop; return { frameMs: L.frameMs, stepMs: L.stepMs, renderMs: L.renderMs, gameMs: L.gameMs, ...self.ctx.renderer.stats }; },
      get stats() { return self.world.stats; },
      get log() { return self.player.log; },
      enemies: () => self.world.enemies().map((e: any) => ({ id: e.def?.id, x: e.x, y: e.y, hp: e.hp, state: e.state })),
      spawn: (id: string, x?: number, y?: number) => !!self.spawn(id, x, y),
      wave: (n: number) => self.wave(n),
      clear: () => self.world.clearEnemies(),
      godmode: (v = true) => { self.player.godmode = v; },
      setWeapon: (id: string) => (id === 'blade' ? self.player.setWeapon(BLADE) : self.player.setGun(id)),
      get gun() { const g = self.player.gun; return { id: g.def.id, heat: g.heat, overheated: g.overheated, vent: g.vent ? g.ventFrac : null, shots: g.shots, bloom: g.bloom }; },
      timeScale: (s: number) => { self.ctx.loop.timeScale = s; },
      hitboxes: (v = true) => { self.world.debugHitboxes = v; },
      teleport: (x: number, y: number) => { self.player.x = self.player.px = x; self.player.y = self.player.py = y; },
      key: (code: string, down: boolean) => { if (down) self.ctx.input.virtual.add(code); else self.ctx.input.virtual.delete(code); },
      world: () => self.world,
      panel: () => self.togglePanel(),
    };
  }
}
