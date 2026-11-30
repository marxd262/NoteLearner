export const SCHEDULE_AHEAD_S = 1.5; // background tabs throttle timers to ~1/s; plan far enough ahead
export const TICK_MS = 25;
const START_DELAY_S = 0.1;
const CLICK_S = 0.03;

export function beatsToSchedule(nextBeatTime: number, until: number, secPerBeat: number): number[] {
  const out: number[] = [];
  for (let t = nextBeatTime; t < until; t += secPerBeat) out.push(t);
  return out;
}

type Scheduled = { beat: number; time: number; osc: OscillatorNode; timer: ReturnType<typeof setTimeout> };

export class Metronome {
  private interval: ReturnType<typeof setInterval> | undefined;
  private scheduled: Scheduled[] = [];
  private nextBeat = 0;
  private nextTime = 0;
  private spb = 1;
  private onSchedule: (beat: number, when: number) => { accent: boolean } = () => ({ accent: false });
  private onPlay: (beat: number) => void = () => {};

  constructor(private ctx: AudioContext) {}

  start(bpm: number, onSchedule: (beat: number, when: number) => { accent: boolean }, onPlay: (beat: number) => void = () => {}): void {
    this.stop();
    this.spb = 60 / bpm;
    this.onSchedule = onSchedule;
    this.onPlay = onPlay;
    this.nextBeat = 0;
    this.nextTime = this.ctx.currentTime + START_DELAY_S;
    this.interval = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  setBpm(bpm: number): void {
    this.spb = 60 / bpm;
    if (this.interval !== undefined) this.resync(this.nextUnplayedBeat());
  }

  /** First beat that has not sounded yet. */
  nextUnplayedBeat(): number {
    return this.scheduled.find((s) => s.time > this.ctx.currentTime)?.beat ?? this.nextBeat;
  }

  resync(fromBeat: number): void {
    const first = this.scheduled.find((s) => s.beat === fromBeat);
    if (first) this.nextTime = first.time;
    this.cancel((s) => s.beat >= fromBeat);
    this.nextBeat = fromBeat;
    if (this.interval !== undefined) this.tick();
  }

  stop(): void {
    clearInterval(this.interval);
    this.interval = undefined;
    this.cancel(() => true);
  }

  private cancel(pred: (s: Scheduled) => boolean): void {
    for (const s of this.scheduled.filter(pred)) {
      s.osc.stop();
      clearTimeout(s.timer);
    }
    this.scheduled = this.scheduled.filter((s) => !pred(s));
  }

  private tick(): void {
    const now = this.ctx.currentTime;
    this.scheduled = this.scheduled.filter((s) => s.time > now - 1);
    if (this.nextTime < now) {
      // the thread stalled: drop the beats that are already late instead of playing them all at once
      const missed = Math.ceil((now - this.nextTime) / this.spb);
      this.nextBeat += missed;
      this.nextTime += missed * this.spb;
    }
    for (const time of beatsToSchedule(this.nextTime, now + SCHEDULE_AHEAD_S, this.spb)) {
      const beat = this.nextBeat++;
      const { accent } = this.onSchedule(beat, time);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.frequency.value = accent ? 1500 : 1000;
      gain.gain.setValueAtTime(accent ? 0.9 : 0.6, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + CLICK_S);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(time);
      osc.stop(time + CLICK_S);
      const timer = setTimeout(() => this.onPlay(beat), Math.max(0, (time - this.ctx.currentTime) * 1000));
      this.scheduled.push({ beat, time, osc, timer });
      this.nextTime = time + this.spb;
    }
  }
}
