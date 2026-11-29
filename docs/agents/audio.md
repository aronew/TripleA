# Audio — area notes (owner: audio agent)

## Status
API facade `src/audio/index.ts` is live (contract in docs/ROSTER.md). All calls are safe no-ops before `unlock()` and in node.
Full engine / SFX / music in progress — see report below when complete.

## API (quick)
```ts
import { audio } from '@/audio';
audio.unlock();                         // first pointerdown/keydown
audio.play('blade_light', { x, y });    // returns an optional handle {stop(fadeMs)}; ignore if not needed
audio.stop('blade_charge');             // optional extra: stop live voices of an id
audio.setListener(px, py);              // every frame (player or camera centre, world px)
audio.music('ashkar'); audio.setIntensity(0..1); audio.ambience('ashkar');
audio.setBusVolume('sfx', 0..1);
```

## Integration requests
(none yet)
