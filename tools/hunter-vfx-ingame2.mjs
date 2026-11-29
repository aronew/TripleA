// node tools/hunter-vfx-ingame2.mjs <prefix> — training dummy; light3 thrust, heavy, full-charge ring, slow-mo frames
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'captures/hunter-vfx/h';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto('http://localhost:5102/?scene=lab'); await p.waitForTimeout(3500);
const ts = (v) => p.evaluate((v) => window.__game.timeScale(v), v);
const reset = () => p.evaluate(() => { const G = window.__game; G.clear(); G.godmode(true); const { x, y } = G.player; G.spawn('training_dummy', x + 58, y + 14); });
await p.mouse.move(800, 360);
const shots = async (tag, n, ms) => { for (let j = 0; j < n; j++) { await p.waitForTimeout(ms); await p.screenshot({ path: `${out}_${tag}${j}.png` }); } };
// light combo -> capture the 3rd hit
await reset(); await p.waitForTimeout(300);
for (let k = 0; k < 2; k++) { await p.mouse.down(); await p.waitForTimeout(40); await p.mouse.up(); await p.waitForTimeout(260); }
await ts(0.12); await p.mouse.down(); await p.waitForTimeout(300); await p.mouse.up(); await shots('thrust', 10, 110); await ts(1); await p.waitForTimeout(800);
// short heavy
await reset(); await p.mouse.down({ button: 'right' }); await p.waitForTimeout(350); await ts(0.12); await p.mouse.up({ button: 'right' }); await shots('heavy', 12, 110); await ts(1); await p.waitForTimeout(800);
// full charge ring
await reset(); await p.mouse.down({ button: 'right' }); await p.waitForTimeout(2050); await ts(0.1); await p.mouse.up({ button: 'right' }); await shots('ring', 12, 60);
await b.close();
