// node tools/gen-dump.mjs <planet> <floor> <seed> [outDir=captures/procgen] [--ascii] [--scale=4]
// node tools/gen-dump.mjs --scan <planet> <floor> <count>   (stats + failure reasons; writes captures/failed-seeds/)
import { build } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'captures/tmp/gen-bundle.mjs');
mkdirSync(dirname(out), { recursive: true });
await build({ entryPoints: [resolve(root, 'src/gen/index.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, alias: { '@': resolve(root, 'src') }, logLevel: 'error' });
const G = await import(pathToFileURL(out).href + '?t=' + Date.now());

function png(w, h, rgba) {
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const args = process.argv.slice(2);
if (args[0] === '--scan') {
  const [, planet, floor, count = '200'] = args;
  const fails = []; let tot = 0, max = 0; const agg = {};
  for (let s = 0; s < +count; s++) {
    let m;
    try { m = G.generateFloor({ planet, floorIndex: +floor, seed: s }); } catch (e) { fails.push({ seed: s, reason: String(e.message) }); continue; }
    tot += m.gen.ms; max = Math.max(max, m.gen.ms);
    for (const f of m.gen.failures) fails.push({ seed: s, derived: f.seed, reason: f.reason });
    for (const [k, v] of Object.entries(m.gen.stats)) agg[k] = (agg[k] ?? 0) + v;
  }
  for (const k in agg) agg[k] = +(agg[k] / +count).toFixed(2);
  console.log(JSON.stringify({ planet, floor, avgMs: +(tot / count).toFixed(2), maxMs: +max.toFixed(1), retries: fails.length, avgStats: agg }));
  const reasons = {}; for (const f of fails) { const r = f.reason.replace(/\d+/g, 'N'); reasons[r] = (reasons[r] ?? 0) + 1; }
  console.log(reasons);
  if (fails.length) { mkdirSync(resolve(root, 'captures/failed-seeds'), { recursive: true }); writeFileSync(resolve(root, `captures/failed-seeds/${planet}_f${floor}.json`), JSON.stringify(fails, null, 1)); }
} else {
  const [planet = 'ashkar', floor = '0', seed = '1', dir = 'captures/procgen'] = args.filter((a) => !a.startsWith('--'));
  const scale = +(args.find((a) => a.startsWith('--scale='))?.slice(8) ?? 4);
  const m = G.generateFloor({ planet, floorIndex: +floor, seed });
  const img = G.renderMapRGBA(m, scale);
  mkdirSync(resolve(root, dir), { recursive: true });
  const base = resolve(root, dir, `${planet}_f${floor}_s${seed}`);
  writeFileSync(base + '.png', png(img.w, img.h, img.data));
  if (args.includes('--ascii')) writeFileSync(base + '.txt', G.mapToAscii(m));
  console.log(base + '.png', JSON.stringify({ hash: G.mapHash(m), ...m.gen.stats, attempts: m.gen.attempts, ms: m.gen.ms }));
}
