// ASH CIRCUIT entry (engine agent). Boots renderer/input/loop and the scene manager; ?scene=lab (default).
import { Renderer } from './engine/render/renderer';
import { Input } from './engine/input';
import { GameLoop } from './engine/loop';
import { SceneManager } from './engine/scene';
import { LabScene } from './game/scenes/lab';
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
const unlock = () => { try { audio.unlock(); } catch { /* */ } };
window.addEventListener('pointerdown', unlock, { once: true });
window.addEventListener('keydown', unlock, { once: true });
// perf: ?perf=high (always full-res output) | low | auto (default: drop to low-res output if <56 fps for 2 s)
const perf = params.get('perf') ?? 'auto';
if (perf === 'low') renderer.setLowResOutput(true);
if (perf === 'auto') { let bad = 0; setInterval(() => { if (renderer.lowResOutput) return; bad = loop.fps < 56 ? bad + 1 : 0; if (bad >= 4) { renderer.setLowResOutput(true); console.info('[engine] perf auto: low-res output'); } }, 500); }
const id = params.get('scene') ?? 'lab';
scenes.go(scenes.has(id) ? id : 'lab').then(() => loop.start());
(window as any).__engine = { renderer, input, loop, scenes };
