/**
 * PlayBase (integration): shared plumbing for the hub and dungeon scenes — world + env bake, Rook with computed stats,
 * lights/ambient, interactables with [E] prompts, toasts, a UIManager stack fed by DomNavSource, fades, HUD, debug.
 */
import { TILE, LOGICAL_W, LOGICAL_H, type LogicalMap } from '../../shared/types';
import type { EngineContext, Scene } from '../../engine/scene';
import { World } from '../world';
import { Player } from '../player';
import { createEnemy, ENEMIES } from '../enemies/registry';
import { renderMapLayers, getPropSprite } from '../../art/env';
import { drawText, drawHUD, settings, UIManager } from '../../ui';
import { DomNavSource } from '../../ui/domnav';
import { audio } from '../../audio';
import { hexRgb } from '../../engine/math';
import { computeStats } from '../../systems/stats';
import { playerStats } from '../../systems/progression';
import { weaponInfo } from '../../systems/items';
import type { Loadout } from '../../shared/types';
import type { AugmentInstance } from '../../systems/types';
import { RAMPS as R } from '../../art/core/palette';
import { DialogueScreen as UIDialogue } from '../../ui/screens/story';
import { gunRender } from '../../ui/artBridge';
import { session } from './session';

export interface Interactable { id: string; x: number; y: number; r: number; label: string; act: () => void; enabled?: () => boolean; color?: string }

/** merge objects keeping getters live (object spread would snapshot them) */
export function mergeLive<A extends object, B extends object>(a: A, b: B): A & B { return Object.defineProperties(a, Object.getOwnPropertyDescriptors(b)) as A & B; }

export abstract class PlayBase implements Scene {
  abstract readonly id: string;
  ctx!: EngineContext;
  world!: World;
  player!: Player;
  map!: LogicalMap;
  uppers: Array<{ x: number; y: number; sortY: number; canvas: HTMLCanvasElement; emissive?: HTMLCanvasElement | null }> = [];
  mapLights: Array<{ x: number; y: number; radius: number; color: number; intensity: number; flicker?: number }> = [];
  ui = new UIManager();
  nav!: DomNavSource;
  interact: Interactable[] = [];
  focus: Interactable | null = null;
  toasts: Array<{ text: string; t: number; color: string }> = [];
  fade = 1; fadeTarget = 0; fadeText = ''; fadeSub = '';
  lagHp = 100; uiTick = 0;
  bakeMs = 0;
  dlg: { scr: UIDialogue; lines: string[]; i: number; base: any; onDone?: () => void } | null = null;
  gunCache = new Map<string, HTMLCanvasElement | null>();

  /** NPC dialogue through the UI agent's DialogueScreen (portrait busts); one screen per line */
  say(o: { speaker: string; role?: string; portraitId?: string; mood?: 'neutral' | 'happy' | 'angry' | 'sad'; lines: string[]; onDone?: () => void }) {
    const base = { speaker: o.speaker, role: o.role, portraitId: o.portraitId, mood: o.mood ?? 'neutral' };
    const scr = new UIDialogue({ ...base, text: o.lines[0] ?? '' } as any);
    this.ui.push(scr);
    this.dlg = { scr, lines: o.lines, i: 0, base, onDone: o.onDone };
  }
  /** UI action type → one-shot handler (set when a UI-agent screen is pushed) */
  uiHandlers = new Map<string, (a: any) => void>();
  routeActions() {
    for (const a of this.ui.drain()) {
      if (a.type === 'dialogue.advance' || a.type === 'dialogue.choose') { this.advanceDialogue(); continue; }
      const h = this.uiHandlers.get(a.type); if (h) h(a);
    }
  }
  private advanceDialogue() {
    const d = this.dlg; if (!d) return;
    d.i++;
    if (d.i < d.lines.length) { const scr = new UIDialogue({ ...d.base, text: d.lines[d.i] } as any); this.ui.remove(d.scr); this.ui.push(scr); d.scr = scr; return; }
    this.ui.remove(d.scr); this.dlg = null; d.onDone?.();
  }
  busy = false; // scene transition in progress: freeze input

  setupWorld(ctx: EngineContext, map: LogicalMap) {
    this.ctx = ctx; this.map = map;
    const t0 = performance.now();
    this.world = new World(map, ctx.renderer, ctx.loop);
    for (const pr of map.props) {
      if (!pr.solid) continue;
      const fp = getPropSprite(pr.kind, pr.variant, map.biome)?.footprint ?? { w: pr.w ?? 1, h: pr.h ?? 1 };
      for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) this.world.grid.propSolid.add((Math.floor(pr.y) + j) * map.w + Math.floor(pr.x) + i);
    }
    const layers = renderMapLayers(map);
    ctx.renderer.setGround(layers.ground, layers.groundEmissive);
    this.uppers = layers.uppers as any;
    (this.world as any).occluders = this.uppers.filter((u) => u.canvas.height > 20);
    this.mapLights = layers.lights.slice();
    ctx.renderer.setStaticLights(this.mapLights.filter((l) => (l.flicker ?? 0) < 0.06), map.w * TILE, map.h * TILE);
    this.mapLights = this.mapLights.filter((l) => (l.flicker ?? 0) >= 0.06);
    const amb = hexRgb(layers.ambient);
    const mx = Math.max(...amb, 0.01), k = 0.55 / mx;
    ctx.renderer.ambient = amb.map((v) => Math.min(1, v * k)) as [number, number, number];
    this.bakeMs = performance.now() - t0;
    this.player = new Player(map.playerStart.x * TILE + 8, map.playerStart.y * TILE + 8);
    this.player.input = ctx.input;
    this.world.player = this.player;
    this.world.add(this.player);
    this.world.camera.snap(this.player.x, this.player.y);
    this.nav = new DomNavSource(ctx.renderer.canvas);
    this.ui.setSfxHandler((id) => { try { audio.play(id as any); } catch { /* */ } });
    const s = settings.get();
    this.world.camera.shakeScale = s.screenShake;
  }

  /** gear + augments + meta → player stats and gun */
  applyLoadout(loadout: Loadout, augments: AugmentInstance[] = []) {
    const p = this.player;
    try {
      let st; try { st = playerStats(session.save, loadout, augments); } catch { st = computeStats(loadout, augments, session.save.meta); }
      const frac = p.maxHp ? p.hp / p.maxHp : 1;
      p.stats = st; p.maxHp = st.maxHp; p.hp = Math.max(1, Math.round(st.maxHp * frac));
      const arch = weaponInfo(loadout.weapon).archetype;
      if (arch !== 'blade' && (p as any).setGun) (p as any).setGun(arch);
    } catch (e) { console.warn('[integration] stats', e); }
  }

  toast(text: string, color: string = R.bone[4]) { this.toasts.push({ text, t: 0, color }); if (this.toasts.length > 5) this.toasts.shift(); }

  get modal() { return this.ui.stack.length > 0; }

  abstract enter(ctx: EngineContext, params?: Record<string, unknown>): void | Promise<void>;
  /** per-step scene logic (not called while a modal is open) */
  abstract tick(dt: number): void;
  /** world-space draws before render */
  drawWorldExtras(): void {}
  /** extra UI (minimap etc.) */
  drawUiExtras(_ctx: CanvasRenderingContext2D): void {}
  gunImg() {
    const w = (session.run?.loadout ?? session.save.loadout).weapon;
    const arch = ((this.player as any).gun?.def?.id ?? 'carbine'), key = arch + (w?.rarity ?? 'common');
    if (!this.gunCache.has(key)) { let c = null; try { c = gunRender(arch, w?.rarity ?? 'common'); } catch { /* */ } this.gunCache.set(key, c); }
    return this.gunCache.get(key);
  }
  cameraTarget(): { x: number; y: number } | null { return null; }
  hudExtras(): Record<string, unknown> & { scrap: number; ash: number } { return { scrap: 0, ash: session.save.wallet.ash }; }

  step(dt: number, frozen: boolean) {
    const inp = this.ctx.input;
    inp.beginStep(this.ctx.loop.gameMs);
    const nav = this.nav.poll(dt);
    nav.device = inp.device;
    if (this.modal) { this.ui.update(dt, nav); this.routeActions(); return; }
    this.ui.update(dt, nav);
    this.routeActions();
    if (frozen || this.busy) { if (!frozen && this.busy) this.world.step(dt); return; }
    const l = this.ctx.renderer.screenToLogical(inp.mouseX, inp.mouseY);
    const v = this.world.camera.view();
    this.player.aimX = v.x + l.x; this.player.aimY = v.y + l.y;
    if (session.godmode) { this.player.godmode = true; if (!this.player.dead) this.player.hp = this.player.maxHp; }
    this.world.step(dt);
    if (session.godmode && !this.player.dead) this.player.hp = this.player.maxHp;
    // interactables
    const p = this.player; let best: Interactable | null = null, bd = 1e9;
    for (const it of this.interact) {
      if (it.enabled && !it.enabled()) continue;
      const d = Math.hypot(it.x - p.x, it.y - p.y);
      if (d < it.r && d < bd) { bd = d; best = it; }
    }
    this.focus = best;
    if (best && inp.pressed('interact')) { try { audio.play('ui_select' as any); } catch { /* */ } best.act(); }
    this.tick(dt);
    const ct = this.cameraTarget();
    if (ct) this.world.camera.follow(ct.x, ct.y); else this.world.camera.follow(p.x + Math.cos(p.aim) * 18, p.y - 8 + Math.sin(p.aim) * 12);
  }

  render(alpha: number, realDt: number) {
    const Rn = this.ctx.renderer, w = this.world;
    w.stepReal(realDt * this.ctx.loop.effectiveScale);
    w.camera.update(realDt);
    Rn.time += realDt;
    this.fade += (this.fadeTarget - this.fade) * Math.min(1, realDt * 5);
    if (Math.abs(this.fade - this.fadeTarget) < 0.01) this.fade = this.fadeTarget;
    for (const t of this.toasts) t.t += realDt;
    this.toasts = this.toasts.filter((t) => t.t < 3.2);
    const v = w.camera.view();
    for (const u of this.uppers) if (u.x < v.x + LOGICAL_W + 32 && u.x + u.canvas.width > v.x - 32 && u.y < v.y + LOGICAL_H + 64 && u.y + u.canvas.height > v.y - 32) Rn.drawSprite(u.canvas, u.emissive ?? null, u.x, u.y, { sortY: u.sortY, noOcclude: !u.emissive });
    for (const L of this.mapLights) Rn.light(L.x, L.y, L.radius, L.color, L.intensity * (1 - (L.flicker ?? 0) * (0.5 + 0.5 * Math.sin(Rn.time * 9 + L.x))));
    this.drawWorldExtras();
    w.render(alpha);
    const p = this.player;
    Rn.lowHp = p.hp / p.maxHp < 0.3 && !p.dead ? 1 : 0;
    Rn.slow = this.ctx.loop.slowActive ? 1 : 0;
    Rn.flash *= 0.8;
    try { audio.setListener(p.x, p.y); } catch { /* */ }
    if ((this.uiTick = (this.uiTick + 1) % 2) === 0 || this.modal || this.fade > 0) { this.drawUi(v.x, v.y); Rn.uiDirty = true; }
    Rn.render(v.x, v.y);
  }

  drawUi(vx: number, vy: number) {
    const ctx = this.ctx.renderer.uiCtx, w = this.world, p = this.player;
    ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
    w.drawOverlay(ctx, vx, vy, drawText as any);
    this.lagHp += (p.hp - this.lagHp) * 0.05;
    const g: any = (p as any).gun;
    const hud = { hp: p.hp, maxHp: p.maxHp, lagHp: this.lagHp, ember: p.ember, emberMax: p.stats.emberMax, specialCost: 50, emberSegments: 2,
      dashCharges: p.dashCharges, dashMax: p.stats.dashCharges, dashRecharge: p.dashRecharge, statuses: p.statuses.list().map((s) => ({ ...s, kind: 'debuff' as const })),
      gunRender: this.gunImg(), heat: g ? g.heat / (g.capacity ?? 100) : undefined, overheated: g?.overheated, gunName: g?.def?.name,
      prompt: this.focus ? { action: 'interact', label: this.focus.label, x: Math.round(this.focus.x - vx), y: Math.round(this.focus.y - vy - 34) } : null,
      ...this.hudExtras(), weapon: g?.def?.id ?? 'carbine', device: this.ctx.input.device, time: w.time } as any;
    if (!this.modal) {
      try { drawHUD(ctx, hud); } catch { ctx.fillStyle = '#b7243a'; ctx.fillRect(8, 8, Math.round(100 * p.hp / p.maxHp), 4); }
      this.drawUiExtras(ctx);
      this.toasts.forEach((t, i) => drawText(ctx, t.text, 320, 70 + i * 12, { align: 'center', outline: true, color: t.color }));
    }
    this.ui.draw(ctx, {});
    if (this.fade > 0.01) {
      ctx.globalAlpha = Math.min(1, this.fade); ctx.fillStyle = '#05070d'; ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      if (this.fadeText) {
        drawText(ctx, this.fadeText, 320, 160, { align: 'center', font: 'head', scale: 2, color: R.ember[4] });
        if (this.fadeSub) drawText(ctx, this.fadeSub, 320, 190, { align: 'center', color: R.steel[3] });
      }
      ctx.globalAlpha = 1;
    }
  }

  /** fade to black with a caption, then run fn */
  async transition(text: string, sub: string, fn: () => Promise<void> | void, holdMs = 500) {
    this.busy = true; this.fadeText = text; this.fadeSub = sub; this.fadeTarget = 1;
    await new Promise((r) => setTimeout(r, 650 + holdMs));
    await fn();
  }

  baseDebug(): Record<string, unknown> {
    const self = this;
    return {
      get scene() { return self.id; },
      get player() { const p = self.player; return { x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, dead: p.dead, state: p.state }; },
      get fps() { return self.ctx.loop.fps; },
      get focus() { return self.focus?.id ?? null; },
      get modal() { return self.ui.stack.map((s) => (s as any).view?.title ?? (s as any).view?.speaker ?? s.constructor.name); },
      get flow() { return { ...session.flow.state, log: session.flow.log.slice(-10) }; },
      get save() { return session.save; },
      get run() { return session.run; },
      get summary() { return session.summary; },
      get bakeMs() { return self.bakeMs; },
      interactables: () => self.interact.filter((i) => !i.enabled || i.enabled()).map((i) => ({ id: i.id, x: i.x, y: i.y, label: i.label })),
      teleport: (x: number, y: number) => { const f = self.world.grid.nearestFree(x, y, 10, 'walk'); self.player.x = self.player.px = f.x; self.player.y = self.player.py = f.y; self.world.camera.snap(f.x, f.y); },
      use: (id: string) => { const it = self.interact.find((i) => i.id === id); if (it) { it.act(); return true; } return false; },
      godmode: (v = true) => { session.godmode = v; self.player.godmode = v; if (v) self.player.hp = self.player.maxHp; },
      spawn: (id: string, x?: number, y?: number) => {
        const p = self.player; const sx = x ?? p.x + 90, sy = y ?? p.y;
        const f = self.world.grid.nearestFree(sx, sy, 12, 'walk');
        const e = createEnemy(id, f.x, f.y); if (!e) return false;
        self.world.add(e); self.world.ring(f.x, f.y, 16, 'enemy'); return true;
      },
      enemyIds: () => [...ENEMIES.keys()],
      timeScale: (s: number) => { self.ctx.loop.timeScale = s; },
      key: (code: string, down: boolean) => { if (down) self.ctx.input.virtual.add(code); else self.ctx.input.virtual.delete(code); },
      world: () => self.world,
    };
  }
  debug() { return this.baseDebug(); }
}
