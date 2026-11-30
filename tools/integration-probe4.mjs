// critic staging check: dungeon spawn + godmode holds HP under a crowd for 12 s
import { startVite, openPage, sleep, waitScene } from './integration-lib.mjs';
const v = await startVite(5135);
const { browser, page, errors } = await openPage(5135, 'scene=dungeon&planet=ashkar&floor=1&seed=9');
await waitScene(page, 'dungeon', 60000); await sleep(3000);
await page.evaluate(() => { __game.godmode(true); for (const id of ['forge_brute', 'slag_spitter', 'slag_spitter', 'cinder_husk', 'ember_mite', 'censer_knight']) __game.spawn(id); });
let min = 999; for (let i = 0; i < 24; i++) { await sleep(500); min = Math.min(min, (await page.evaluate(() => __game.player)).hp); }
await page.screenshot({ path: 'captures/integration/probe4_crowd.png' });
console.log(JSON.stringify({ minHp: min, enemies: (await page.evaluate(() => __game.enemies())).length, errors }));
await browser.close(); v.kill();
