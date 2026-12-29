// Lightweight Web Audio API synthesizer for traditional Go stone clicks and quiz feedback

let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/** Plays a short woody "pachi" stone placement sound */
export function playStoneSound(isCapture = false): void {
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  // Short filtered noise burst for slate-on-kaya impact
  const bufferSize = Math.floor(ctx.sampleRate * 0.04);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.14));
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1450, now);
  filter.Q.setValueAtTime(1.6, now);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.28, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(now);

  // Subtle hollow wood body knock
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(320 + Math.random() * 25, now);
  osc.frequency.exponentialRampToValueAtTime(115, now + 0.055);

  const oscGain = ctx.createGain();
  oscGain.gain.setValueAtTime(0.22, now);
  oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

  osc.connect(oscGain);
  oscGain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.065);

  if (isCapture) {
    // Extra light rattle for captured stones
    setTimeout(() => {
      const c2 = getContext();
      if (!c2) return;
      const t = c2.currentTime;
      const capOsc = c2.createOscillator();
      capOsc.type = 'sine';
      capOsc.frequency.setValueAtTime(520, t);
      capOsc.frequency.exponentialRampToValueAtTime(240, t + 0.045);
      const capGain = c2.createGain();
      capGain.gain.setValueAtTime(0.1, t);
      capGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      capOsc.connect(capGain);
      capGain.connect(c2.destination);
      capOsc.start(t);
      capOsc.stop(t + 0.055);
    }, 65);
  }
}

export function playFeedbackTone(kind: 'best' | 'good' | 'bad'): void {
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  if (kind === 'best') {
    const notes = [523.25, 659.25]; // C5 -> E5 gentle chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.075);
      gain.gain.setValueAtTime(0.001, now + idx * 0.075);
      gain.gain.linearRampToValueAtTime(0.08, now + idx * 0.075 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.075 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.075);
      osc.stop(now + idx * 0.075 + 0.26);
    });
  } else if (kind === 'good') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } else {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.14);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }
}
