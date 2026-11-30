// node tools/gen-kills.mjs [seeds=60] — average enemies (kills) per floor, per planet, from encounter plans (ambush excluded)
import { build } from 'esbuild';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'captures/tmp/gen-bundle-k.mjs');
await build({ entryPoints: [resolve(root, 'src/gen/index.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, alias: { '@': resolve(root, 'src') }, logLevel: 'error' });
const G = await import(pathToFileURL(out).href + '?t=' + Date.now());
const N = +(process.argv[2] ?? 60);
for (const p of ['ashkar', 'ulun', 'verge']) for (const f of [0, 1, 2]) {
  let kills = 0, rooms = 0, waves = 0, mn = 1e9, mx = 0;
  for (let s = 0; s < N; s++) {
    const m = G.generateFloor({ planet: p, floorIndex: f, seed: s });
    let k = 0;
    for (const r of m.rooms) if (r.encounter && r.encounter.kind !== 'ambush' && r.encounter.kind !== 'boss') { rooms++; waves += r.encounter.waves.length; for (const w of r.encounter.waves) k += w.spawns.length; }
    kills += k; mn = Math.min(mn, k); mx = Math.max(mx, k);
  }
  console.log(`${p} f${f}: kills avg ${(kills / N).toFixed(1)} [${mn}-${mx}]  fights/floor ${(rooms / N).toFixed(1)}  waves/fight ${(waves / rooms).toFixed(2)}`);
}
