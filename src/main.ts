// ASH CIRCUIT entry (engine agent). Boots renderer/input/loop and the scene manager; ?scene=lab (default).
import { Renderer } from './engine/render/renderer';
import { Input } from './engine/input';
import { GameLoop } from './engine/loop';
import { SceneManager } from './engine/scene';
import { LabScene } from './game/scenes/lab';
import { registerFlowScenes } from './game/flow/register';
import { audio } from './audio';

const el = document.getElementById('game')!;
el.textContent = '';
const params = new URLSearchParams(location.search);
const renderer = new Renderer(el);
const input = new Input();
input.attach(renderer.canvas);
const scenes = new SceneManager();
const loop = new GameLoop({ step: (dt, frozen) => scenes.step(dt, frozen), render: (a, dt) => scenes.render(a, dt) });
scenes.bind({ renderer, input, loop, scenes, params });
scenes.register('lab', () => new LabScene());
registerFlowScenes(scenes);
const unlock = () => { try { audio.unlock(); } catch { /* */ } };
window.addEventListener('pointerdown', unlock, { once: true });
window.addEventListener('keydown', unlock, { once: true });
// output path (fixed, no runtime switching → no flapping, G-010):
//   default: 640x360 canvas composited directly, upscaled by CSS image-rendering:pixelated (cheap; holds 60 on software GL)
//   ?perf=high: integer-scaled full-res backing store with sub-pixel camera offset (sharper scrolling, ~2x GPU cost)
renderer.setLowResOutput(params.get('perf') !== 'high');
// default cheap path also drops the bloom pass (lights already halo emissive sources); ?perf=high keeps it
if (params.get('perf') !== 'high') renderer.passes.glow = false;
const id = params.get('scene') ?? 'title';
scenes.go(scenes.has(id) ? id : 'title').then(() => loop.start());
(window as any).__engine = { renderer, input, loop, scenes };
