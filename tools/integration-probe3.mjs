// boss floor probe: ?scene=dungeon floor=2, godmode, enter boss room, kill, check gate + extraction
import { startVite, openPage, sleep, waitScene } from './integration-lib.mjs';
const v = await startVite(5133);
const { browser, page, errors } = await openPage(5133, 'scene=dungeon&planet=ashkar&floor=2&seed=123');
await waitScene(page, 'dungeon', 60000); await sleep(2500);
const G = (f, a) => page.evaluate(f, a);
await G(() => __game.godmode(true));
const rooms = await G(() => __game.rooms()); console.log(JSON.stringify(rooms.map((r) => [r.id, r.kind, r.state])));
const b = rooms.find((r) => r.kind === 'boss');
await G(([x, y]) => __game.teleport(x, y + 40), [b.cx, b.cy]); await sleep(3000);
await page.screenshot({ path: 'captures/integration/boss_intro.png' });
console.log(JSON.stringify(await G(() => ({ d: __game.dungeon, e: __game.enemies() }))));
await sleep(3000); await page.screenshot({ path: 'captures/integration/boss_fight.png' });
for (let k = 0; k < 60; k++) { const d = await G(() => __game.dungeon); if (d.bossDead) break; await G(() => __game.killAll()); await sleep(500); }
await sleep(1500); for (let k = 0; k < 3; k++) { if (!(await G(() => __game.modal)).length) break; await page.keyboard.press('Enter'); await sleep(300); }
await page.screenshot({ path: 'captures/integration/boss_dead.png' });
console.log(JSON.stringify(await G(() => ({ d: __game.dungeon, i: __game.interactables(), run: { cores: __game.run.cores, frag: __game.run.fragments } }))));
console.log(errors.join('\n')); await browser.close(); v.kill();
