/**
 * TITLE (integration): the UI agent's TitleScreen over a dark backdrop. New → fresh save → hub (Bridge);
 * Continue → load save → hub. `?fresh=1` wipes the save first (tests).
 */
import { LOGICAL_W, LOGICAL_H } from '../../shared/types';
import type { EngineContext, Scene } from '../../engine/scene';
import { UIManager } from '../../ui';
import { DomNavSource } from '../../ui/domnav';
import { TitleScreen } from '../../ui/screens/menus';
import { session } from '../flow/session';
import { hasSave, loadSave, wipeSave } from '../flow/save';
import { audio } from '../../audio';

export class TitleScene implements Scene {
  readonly id = 'title';
  ctx!: EngineContext;
  ui = new UIManager();
  nav!: DomNavSource;
  going = false;
  enter(ctx: EngineContext) {
    this.ctx = ctx;
    if (ctx.params.get('fresh') === '1') wipeSave();
    session.flow.state.phase = 'title';
    this.nav = new DomNavSource(ctx.renderer.canvas);
    this.ui.setSfxHandler((id) => { try { audio.play(id as any); } catch { /* */ } });
    const s = hasSave() ? loadSave() : null;
    const lt = s?.progress.lifetime;
    this.ui.push(new TitleScreen({ canContinue: !!s, continueDetail: lt ? `${lt.runs} expeditions · ${lt.returns} returns · ${lt.deaths} deaths` : undefined, version: 'M2' }));
    ctx.renderer.setGround([], []);
    try { audio.music('title' as any); } catch { /* */ }
    const self = this;
    (window as any).__game = { get scene() { return 'title'; }, newGame: () => self.pick('new'), continueGame: () => self.pick('continue'), get flow() { return session.flow.state; } };
  }
  pick(k: string) {
    if (this.going) return;
    if (k === 'new') session.newGame();
    else if (k === 'continue') { if (!session.continueGame()) return; }
    else return;
    this.going = true;
    this.ctx.scenes.go('hub');
  }
  step(dt: number) {
    this.ctx.input.beginStep(this.ctx.loop.gameMs);
    const nav = this.nav.poll(dt); nav.device = this.ctx.input.device;
    this.ui.update(dt, nav);
    for (const a of this.ui.drain()) {
      if (a.type === 'title.new') this.pick('new');
      if (a.type === 'title.continue') this.pick('continue');
    }
  }
  render(_a: number, _dt: number) {
    const R = this.ctx.renderer, c = R.uiCtx;
    c.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
    this.ui.draw(c, {});
    R.uiDirty = true;
    R.render(0, 0);
  }
}
