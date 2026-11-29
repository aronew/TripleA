// Offline-render every SFX, 30 s of each music track at intensity 0 and 1, ambience beds and a combat stress mix
// in headless Chromium, write float WAVs to captures/audio/, measure with ffmpeg (peak, ebur128) + spectrogram PNGs.
// usage: node tools/audio-render.mjs [filter] [--music-secs=30] [--no-music] [--no-png]
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const filter = args.find((a) => !a.startsWith('--')) ?? '';
const secs = +(args.find((a) => a.startsWith('--music-secs='))?.split('=')[1] ?? 30);
const OUT = 'captures/audio';
mkdirSync(`${OUT}/png`, { recursive: true });

const server = await createServer({ server: { port: 5108, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://localhost:5108/gallery/audio.html');
await page.waitForFunction(() => window.__audioOffline);
const groups = await page.evaluate(() => window.__sfxGroups);

function wav(path, { sr, ch }) {
  const chans = ch.map((b) => new Float32Array(new Uint8Array(Buffer.from(b, 'base64')).buffer));
  const n = chans[0].length, nc = chans.length, data = Buffer.alloc(n * nc * 4);
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) data.writeFloatLE(chans[c][i], (i * nc + c) * 4);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20); h.writeUInt16LE(nc, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * nc * 4, 28);
  h.writeUInt16LE(nc * 4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([h, data]));
  // DC + short-window loudness are computed in JS (same metric the renderer normalises to)
  let dc = 0; for (const c of chans) for (const v of c) dc += v; dc /= n * nc;
  return { dur: n / sr, dc };
}
function ff(path) {
  const r = execFileSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true,astats=measure_overall=Peak_level+RMS_level:measure_perchannel=0', '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  return r;
}
function measure(path) {
  let out = '';
  try { execFileSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { out = String(e.stderr); }
  const r = execFileSync('sh', ['-c', `ffmpeg -hide_banner -nostats -i "${path}" -af apad=whole_dur=1,ebur128=peak=true -f null - 2>&1`], { encoding: 'utf8' });
  const I = +(r.match(/I:\s+(-?[\d.]+|-inf) LUFS/g)?.pop()?.match(/-?[\d.]+|-inf/)?.[0] ?? NaN);
  const peak = +(r.match(/Peak:\s+(-?[\d.]+|-inf) dBFS/g)?.pop()?.match(/-?[\d.]+/)?.[0] ?? NaN);
  const Ms = [...r.matchAll(/M:\s*(-?[\d.]+)/g)].map((m) => +m[1]);
  return { I, peak, Mmax: Ms.length ? Math.max(...Ms) : NaN };
}
const rows = [];
async function doOne(name, js, cat) {
  const data = await page.evaluate(js);
  const path = `${OUT}/${name}.wav`;
  const { dur, dc } = wav(path, data);
  const m = measure(path);
  if (!args.includes('--no-png')) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path, '-lavfi', 'showspectrumpic=s=800x300:legend=1:scale=log', `${OUT}/png/${name}.png`]);
  const row = { name, cat, sl: data.m.peakLoud, sp: data.m.samplePeak, dur: +dur.toFixed(2), peak: m.peak, I: m.I, Mmax: m.Mmax, dc: +dc.toExponential(1) };
  rows.push(row);
  console.log(JSON.stringify(row));
}
for (const [cat, ids] of Object.entries(groups)) for (const id of ids) if (id.includes(filter))
  await doOne(id, `__audioOffline.withMetrics(__audioOffline.offlineSfx(${JSON.stringify(id)}))`, cat);
for (const r of [0, 1, 2, 3, 4]) if ('pickup_item'.includes(filter)) await doOne(`pickup_item_r${r}`, `__audioOffline.withMetrics(__audioOffline.offlineSfx('pickup_item', ${r}))`, 'rarity');
if (!args.includes('--no-music') && !filter) {
  for (const t of ['title', 'hub', 'lab', 'ashkar', 'ulun', 'verge', 'boss_ashkar', 'boss_ulun', 'boss_verge'])
    for (const i of [0, 1]) await doOne(`music_${t}_i${i}`, `__audioOffline.withMetrics(__audioOffline.offlineMusic('${t}', ${i}, ${secs}))`, 'music');
  await doOne('music_boss_ashkar_i0.55', `__audioOffline.withMetrics(__audioOffline.offlineMusic('boss_ashkar', 0.55, ${secs}))`, 'music');
  for (const t of ['death', 'victory']) await doOne(`music_${t}`, `__audioOffline.withMetrics(__audioOffline.offlineMusic('${t}', 0, 14))`, 'sting');
  for (const a of ['ashkar', 'ulun', 'verge', 'hub', 'bridge', 'hangar', 'forge', 'engineering', 'quarters', 'medbay', 'training', 'lab'])
    await doOne(`amb_${a}`, `__audioOffline.withMetrics(__audioOffline.offlineAmbience('${a}', 15))`, 'ambience');
  await doOne('stress_combat', `__audioOffline.withMetrics(__audioOffline.offlineStress(10))`, 'stress');
}
writeFileSync(`${OUT}/measurements${filter ? '_' + filter : ''}.json`, JSON.stringify(rows, null, 1));
await browser.close(); await server.close();
