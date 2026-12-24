type Tone = { hz: number; ms: number; pause?: number };

const SIGNALS = {
  good: [{ hz: 1320, ms: 90 }],
  note: [{ hz: 740, ms: 120 }],
  bad: [
    { hz: 190, ms: 260, pause: 90 },
    { hz: 150, ms: 380 },
  ],
} satisfies Record<string, Tone[]>;
const VIBRATION = { good: [60], note: [60], bad: [220, 90, 320] };

export type Signal = keyof typeof SIGNALS;

let context: AudioContext | null = null;

/** Good and bad differ in pitch, length and rhythm, so they can be told apart in noise and with one ear covered. */
export function play(signal: Signal, muted: boolean): void {
  navigator.vibrate?.(VIBRATION[signal]);
  if (muted) return;
  context ??= new AudioContext();
  void context.resume();
  let start = context.currentTime;
  for (const { hz, ms, pause = 0 } of SIGNALS[signal] as Tone[]) {
    const end = start + ms / 1000;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.type = "square";
    oscillator.frequency.value = hz;
    volume.gain.setValueAtTime(0.25, start);
    volume.gain.setValueAtTime(0.25, end - 0.015);
    volume.gain.linearRampToValueAtTime(0, end);
    oscillator.connect(volume).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end);
    start = end + pause / 1000;
  }
}
