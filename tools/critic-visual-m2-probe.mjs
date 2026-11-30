import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:5121/?scene=hub&hubState=2'); await p.waitForTimeout(5000);
console.log(JSON.stringify(await p.evaluate(() => __game.interactables())));
await b.close();
