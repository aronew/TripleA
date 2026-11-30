/** Actor base class: position w/ interpolation, deterministic knockback with friction, grid physics, statuses. */
import type { World } from './world';
import type { MoveMode } from '../engine/collision';
import { Statuses } from './combat/status';
import { KB_FRICTION } from './combat/damage';
import { Cell, type StatusId } from '../shared/types';

export type Team = 0 | 1 | 2; // player, enemy, neutral
export type Material = 'flesh' | 'metal' | 'stone';

export abstract class Actor {
  static nextId = 1;
  readonly id = Actor.nextId++;
  team: Team = 1;
  x = 0; y = 0; px = 0; py = 0;
  vx = 0; vy = 0;
  kbx = 0; kby = 0;
  r = 6; hurtR = 7; hurtY = 8;
  hp = 10; maxHp = 10; armor = 0;
  poise = 10; maxPoise = 10; heavy = false; kbResist = 0;
  mass = 1;
  dead = false; remove = false;
  flash = 0; // frames of white flash
  facing = Math.PI / 2;
  material: Material = 'flesh';
  statuses = new Statuses();
  walkMode: MoveMode = 'walk';
  falling = 0; // s remaining in a pit fall
  solidBody = true;
  /** world time of the last damage taken (HP bar visibility) */
  lastHitT = -99;

  constructor(x: number, y: number) { this.x = this.px = x; this.y = this.py = y; }
  ix(a: number) { return this.px + (this.x - this.px) * a; }
  iy(a: number) { return this.py + (this.y - this.py) * a; }
  invulnerable(_w: World): boolean { return this.dead; }
  /** super-armour: damage still applies but no flinch */
  armored(_w: World): boolean { return false; }
  /** Shield hook: return true to block this hit entirely (info.dirX/dirY = hit direction, source/kind available). */
  blocks?(w: World, info: import('./world').DamageInfo): boolean;

  abstract update(w: World, dt: number): void;
  abstract draw(w: World, alpha: number): void;
  onFlinch(_w: World, _stagger: boolean): void {}
  onDeath(_w: World): void {}
  onFall(w: World): void { w.damage(this, { amount: 9999, team: 2, weight: 'tick', canCrit: false, noTrigger: false, kind: 'fall' }); }
  statusTick(_id: StatusId, _dmg: number) {}

  impulse(dx: number, dy: number, v: number) {
    const l = Math.hypot(dx, dy) || 1;
    const s = v * (1 - this.kbResist);
    this.kbx += (dx / l) * s; this.kby += (dy / l) * s;
  }

  physics(w: World, dt: number) {
    if (this.vx || this.vy) {
      const m = w.grid.move(this.x, this.y, this.r, this.vx * dt, this.vy * dt, this.walkMode);
      this.x = m.x; this.y = m.y;
    }
    if (Math.abs(this.kbx) + Math.abs(this.kby) > 0.5) {
      const m = w.grid.move(this.x, this.y, this.r, this.kbx * dt, this.kby * dt, 'fly');
      this.x = m.x; this.y = m.y;
      if (m.hit) { const dot = this.kbx * m.nx + this.kby * m.ny; if (dot < 0) { this.kbx -= dot * m.nx; this.kby -= dot * m.ny; } }
      const f = Math.exp(-KB_FRICTION * dt);
      this.kbx *= f; this.kby *= f;
    } else { this.kbx = this.kby = 0; }
    if (!this.dead && this.falling <= 0 && this.walkMode !== 'fly' && w.grid.cellAtPx(this.x, this.y) === Cell.Pit) {
      this.falling = 0.45; this.kbx = this.kby = 0; this.vx = this.vy = 0;
      w.sfx('enemy_death', this.x, this.y);
    }
  }
}
