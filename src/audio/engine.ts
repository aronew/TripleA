// placeholder engine (replaced by the full implementation)
import type { AudioBackend, PlayOpts, VoiceHandle } from './index';
import type { BusId, TrackId } from './ids';
export class AudioEngine implements AudioBackend {
  play(_id: string, _o?: PlayOpts): VoiceHandle | null { return null; }
  stop(_id: string, _f?: number): void {}
  setListener(_x: number, _y: number): void {}
  music(_t: TrackId | null): void {}
  setIntensity(_v: number): void {}
  setBusVolume(_b: BusId, _v: number): void {}
  ambience(_b: string | null): void {}
}
