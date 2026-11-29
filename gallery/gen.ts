import { generateFloor, renderMapRGBA, mapHash } from '@/gen';
import type { PlanetId } from '@/shared/types';
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
const cv = document.getElementById('cv') as HTMLCanvasElement;
function draw() {
  const seed = $('seed').value;
  const m = generateFloor({ planet: $('planet').value as PlanetId, floorIndex: +$('floor').value, seed });
  const img = renderMapRGBA(m, +$('scale').value);
  cv.width = img.w; cv.height = img.h;
  cv.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
  const rooms = m.rooms.map((r) => `${r.id} ${r.kind}${r.eventType ? ':' + r.eventType : ''} ${r.templateId} I=${r.intensity}${r.encounter ? ' waves=' + r.encounter.waves.map((w) => w.spawns.length).join('/') : ''}`).join('\n');
  document.getElementById('stats')!.textContent = `hash ${mapHash(m)}  ${m.gen!.ms}ms  attempts ${m.gen!.attempts}\n${JSON.stringify(m.gen!.stats)}\n\n${rooms}`;
  history.replaceState(null, '', `?planet=${$('planet').value}&floor=${$('floor').value}&seed=${seed}`);
}
const q = new URLSearchParams(location.search);
for (const k of ['planet', 'floor', 'seed']) if (q.get(k)) $(k).value = q.get(k)!;
for (const k of ['planet', 'floor', 'seed', 'scale']) $(k).addEventListener('change', draw);
const step = (d: number) => { const n = Number($('seed').value); $('seed').value = String(Number.isFinite(n) ? n + d : 1); draw(); };
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
draw();
