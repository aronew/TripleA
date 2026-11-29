/**
 * Musical step clock for the lookahead scheduler (pure math, unit-tested).
 * Steps are 1/stepsPerBeat of a beat (default 16th notes). Optional swing delays odd steps.
 */
export class StepClock {
  constructor(
    public bpm: number,
    public stepsPerBeat = 4,
    public start = 0,
    public beatsPerBar = 4,
    public swing = 0,
  ) {}

  get beatDur(): number {
    return 60 / this.bpm;
  }
  get stepDur(): number {
    return this.beatDur / this.stepsPerBeat;
  }
  get stepsPerBar(): number {
    return this.stepsPerBeat * this.beatsPerBar;
  }
  get barDur(): number {
    return this.stepDur * this.stepsPerBar;
  }

  /** Time of (possibly fractional) step n, swing applied to odd integer steps. */
  timeOfStep(n: number): number {
    const base = this.start + n * this.stepDur;
    if (this.swing && Number.isInteger(n) && (n & 1) === 1) return base + this.swing * this.stepDur * 0.5;
    return base;
  }

  timeOfBar(bar: number): number {
    return this.start + bar * this.barDur;
  }

  /** Index of the bar containing time t (floor). */
  barAt(t: number): number {
    return Math.floor((t - this.start) / this.barDur + 1e-9);
  }

  /** Integer steps whose (unswung) time lies in [t0, t1). */
  stepsInWindow(t0: number, t1: number): number[] {
    const a = Math.max(0, Math.ceil((t0 - this.start) / this.stepDur - 1e-9));
    const b = Math.ceil((t1 - this.start) / this.stepDur - 1e-9);
    const out: number[] = [];
    for (let n = a; n < b; n++) out.push(n);
    return out;
  }

  /** Bars whose start time lies in [t0, t1). */
  barsInWindow(t0: number, t1: number): number[] {
    const a = Math.max(0, Math.ceil((t0 - this.start) / this.barDur - 1e-9));
    const b = Math.ceil((t1 - this.start) / this.barDur - 1e-9);
    const out: number[] = [];
    for (let n = a; n < b; n++) out.push(n);
    return out;
  }
}

/** Seconds → steps for a duration (for note lengths). */
export function stepsToSec(steps: number, clock: StepClock): number {
  return steps * clock.stepDur;
}
