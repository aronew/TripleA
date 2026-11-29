import { audio, SFX_GROUPS, TRACK_IDS, BUS_IDS, AMBIENCE_IDS, EXTRA_SFX_IDS, type BusId, type TrackId } from '@/audio';
import * as offline from '@/audio/offline';

(window as any).__audioOffline = offline;
(window as any).__audio = audio;
(window as any).__sfxGroups = SFX_GROUPS;

const $ = (id: string) => document.getElementById(id)!;
const lists = $('lists');
function section(title: string, items: readonly string[], onClick: (id: string, b: HTMLButtonElement) => void) {
  const h = document.createElement('h2'); h.textContent = title; lists.appendChild(h);
  const d = document.createElement('div');
  for (const id of items) { const b = document.createElement('button'); b.textContent = id; b.onclick = () => onClick(id, b); d.appendChild(b); }
  lists.appendChild(d);
}
const unlock = () => { audio.unlock(); audio.whenReady().then(() => ($('status').textContent = 'running — SFX pre-rendering in background')); };
window.addEventListener('pointerdown', unlock, { once: true });

for (const [g, ids] of Object.entries(SFX_GROUPS)) section(`SFX · ${g}`, ids, (id) => { unlock(); audio.play(id, { x: 0, y: 0 }); setTimeout(draw, 60); });
section('SFX · rarity aliases', EXTRA_SFX_IDS, (id) => { unlock(); audio.play(id); setTimeout(draw, 60); });
section('Music', [...TRACK_IDS, 'stop'], (id, b) => { unlock(); document.querySelectorAll('.mus').forEach((x) => x.classList.remove('on')); b.classList.add('on', 'mus'); audio.music(id === 'stop' ? null : (id as TrackId)); });
section('Ambience', [...AMBIENCE_IDS, 'off'], (id) => { unlock(); audio.ambience(id === 'off' ? null : id); });

const sl = $('sliders');
const addSlider = (name: string, val: number, fn: (v: number) => void) => {
  const l = document.createElement('label'); l.textContent = name + ' ';
  const i = document.createElement('input'); i.type = 'range'; i.min = '0'; i.max = '1'; i.step = '0.01'; i.value = String(val);
  i.oninput = () => fn(+i.value); l.appendChild(i); sl.appendChild(l);
};
addSlider('intensity', 0, (v) => audio.setIntensity(v));
for (const b of BUS_IDS) addSlider(b, 1, (v) => audio.setBusVolume(b as BusId, v));
addSlider('pan (listener x)', 0.5, (v) => audio.setListener((0.5 - v) * 700, 0));

function draw() {
  const eng = audio.engine as any;
  const buf: AudioBuffer | null = eng?.lastBuffer;
  if (!buf) return;
  $('last').textContent = `${eng.lastId}  ${buf.duration.toFixed(2)} s  ${buf.numberOfChannels} ch`;
  const d = buf.getChannelData(0);
  const w = $('wave') as HTMLCanvasElement, g = w.getContext('2d')!;
  g.fillStyle = '#05070a'; g.fillRect(0, 0, w.width, w.height); g.fillStyle = '#4ad';
  for (let x = 0; x < w.width; x++) {
    let mn = 1, mx = -1; const a = Math.floor((x / w.width) * d.length), b = Math.floor(((x + 1) / w.width) * d.length);
    for (let i = a; i < b; i++) { if (d[i] < mn) mn = d[i]; if (d[i] > mx) mx = d[i]; }
    g.fillRect(x, (1 - mx) * 40, 1, Math.max(1, (mx - mn) * 40));
  }
  spectrogram(d, buf.sampleRate, $('spec') as HTMLCanvasElement);
}
function spectrogram(d: Float32Array, sr: number, cv: HTMLCanvasElement) {
  const g = cv.getContext('2d')!, N = 512, img = g.createImageData(cv.width, cv.height);
  for (let x = 0; x < cv.width; x++) {
    const off = Math.floor((x / cv.width) * Math.max(0, d.length - N));
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let i = 0; i < N; i++) re[i] = (d[off + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    for (let y = 0; y < cv.height; y++) {
      const f = Math.pow(sr / 2 / 30, 1 - y / cv.height) * 30; // log axis 30 Hz..nyquist
      const bin = Math.min(N / 2 - 1, Math.round((f / (sr / 2)) * (N / 2)));
      const db = 10 * Math.log10(re[bin] ** 2 + im[bin] ** 2 + 1e-12);
      const v = Math.max(0, Math.min(1, (db + 80) / 80)), p = (y * cv.width + x) * 4;
      img.data[p] = 255 * Math.min(1, v * 1.6); img.data[p + 1] = 255 * Math.max(0, v * 1.4 - 0.4); img.data[p + 2] = 255 * Math.max(0, v * 2 - 1.2) + 40 * (1 - v); img.data[p + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}
function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) {
      const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
      re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
      const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
}
