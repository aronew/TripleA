// Shared capture helper: node tools/shoot.mjs <url> <out.png> [waitMs=1500] [w=1280] [h=720] [actionsJson]
// actionsJson: [{"t":"key","k":"KeyW","ms":500},{"t":"down","k":"Space"},{"t":"up","k":"Space"},
//   {"t":"mouse","x":640,"y":300},{"t":"click","b":"left"},{"t":"wait","ms":200},{"t":"shot","out":"a.png"},
//   {"t":"eval","js":"window.__game?.debug?.()"}]
// Prints console errors. Exits 1 on page errors.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [url, out, waitMs = '1500', w = '1280', h = '720', actions = '[]'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
let errors = 0;
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}]`, m.text()); else if (process.env.VERBOSE) console.log('[log]', m.text()); });
page.on('pageerror', (e) => { errors++; console.log('[pageerror]', e.message); });
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(+waitMs);
for (const a of JSON.parse(actions)) {
  if (a.t === 'key') { await page.keyboard.down(a.k); await page.waitForTimeout(a.ms ?? 100); await page.keyboard.up(a.k); }
  else if (a.t === 'down') await page.keyboard.down(a.k);
  else if (a.t === 'up') await page.keyboard.up(a.k);
  else if (a.t === 'mouse') await page.mouse.move(a.x, a.y);
  else if (a.t === 'click') { await page.mouse.down({ button: a.b ?? 'left' }); await page.waitForTimeout(a.ms ?? 50); await page.mouse.up({ button: a.b ?? 'left' }); }
  else if (a.t === 'wait') await page.waitForTimeout(a.ms);
  else if (a.t === 'shot') await page.screenshot({ path: a.out });
  else if (a.t === 'eval') console.log('[eval]', JSON.stringify(await page.evaluate(a.js)));
}
if (out && out !== '-') await page.screenshot({ path: out });
await browser.close();
process.exit(errors ? 1 : 0);
