"use client";

import type { GunId } from "../game/types";

class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseCache: AudioBuffer | null = null;
  private reverbNode: ConvolverNode | null = null;
  private compNode: DynamicsCompressorNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Ctx) {
        this.ctx = new Ctx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /**
   * Call inside any user tap gesture so Android Chrome / WebView never mutes Web Audio.
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore
    }
  }

  private getCompressor(ctx: AudioContext): DynamicsCompressorNode {
    if (!this.compNode || this.compNode.context !== ctx) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 8;
      comp.ratio.value = 10;
      comp.attack.value = 0.001;
      comp.release.value = 0.12;
      comp.connect(ctx.destination);
      this.compNode = comp;
    }
    return this.compNode;
  }

  /**
   * Outdoor urban wall slapback & open-air acoustic reflection tail.
   */
  private getReverb(ctx: AudioContext): ConvolverNode {
    if (!this.reverbNode || this.reverbNode.context !== ctx) {
      const duration = 0.82;
      const length = Math.floor(ctx.sampleRate * duration);
      const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
      const taps = [0.036, 0.088, 0.16, 0.255, 0.37];

      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < length; i++) {
          const t = i / ctx.sampleRate;
          const env = Math.exp(-t * 5.6);
          const raw = (Math.random() * 2 - 1) * env * 0.48;
          lp = lp * 0.54 + raw * 0.46;
          data[i] = lp;
        }
        for (let k = 0; k < taps.length; k++) {
          const idx = Math.floor(
            (taps[k] + (ch === 1 ? 0.007 : 0)) * ctx.sampleRate
          );
          const width = Math.floor(0.014 * ctx.sampleRate);
          const tapGain = 0.44 / (k + 1.15);
          for (let j = 0; j < width && idx + j < length; j++) {
            data[idx + j] +=
              (Math.random() * 2 - 1) * tapGain * Math.exp(-j / (width * 0.42));
          }
        }
      }

      const conv = ctx.createConvolver();
      conv.buffer = impulse;
      const wetFilter = ctx.createBiquadFilter();
      wetFilter.type = "lowpass";
      wetFilter.frequency.value = 2800;
      const wet = ctx.createGain();
      wet.gain.value = 0.4;
      conv.connect(wetFilter).connect(wet).connect(this.getCompressor(ctx));
      this.reverbNode = conv;
    }
    return this.reverbNode;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseCache && this.noiseCache.sampleRate === ctx.sampleRate) {
      return this.noiseCache;
    }
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.9);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseCache = buffer;
    return buffer;
  }

  private makeSoftClipCurve(drive: number): Float32Array<ArrayBuffer> {
    const samples = 512;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; ++i) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * drive + (x > 0 ? 0.1 * x * x : 0));
    }
    return curve;
  }

  private playFilteredNoise(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    durationSec: number,
    gainStart: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd?: number,
    q = 0.9
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd && freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, freqEnd),
        startTime + durationSec
      );
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, gainStart), startTime);
    g.gain.exponentialRampToValueAtTime(0.0008, startTime + durationSec);
    src.connect(filter).connect(g).connect(dest);
    src.start(startTime);
    src.stop(startTime + durationSec + 0.015);
  }

  /**
   * Dual-band punch (phone-speaker mid-bass thump + deep earphone sub kick).
   */
  private playBallisticPunch(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    midStart: number,
    midEnd: number,
    subEnd: number,
    durationSec: number,
    gainStart: number
  ): void {
    // Mid-bass chest kick audible on phone speakers (110Hz-260Hz)
    const mid = ctx.createOscillator();
    const mg = ctx.createGain();
    mid.type = "sine";
    mid.frequency.setValueAtTime(midStart, startTime);
    mid.frequency.exponentialRampToValueAtTime(
      Math.max(45, midEnd),
      startTime + durationSec * 0.75
    );
    mg.gain.setValueAtTime(gainStart * 0.9, startTime);
    mg.gain.exponentialRampToValueAtTime(0.0008, startTime + durationSec * 0.85);
    mid.connect(mg).connect(dest);
    mid.start(startTime);
    mid.stop(startTime + durationSec + 0.01);

    // Sub-bass pressure wave for earphones/speakers
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(midStart * 0.62, startTime);
    sub.frequency.exponentialRampToValueAtTime(
      Math.max(22, subEnd),
      startTime + durationSec
    );
    sg.gain.setValueAtTime(gainStart, startTime);
    sg.gain.exponentialRampToValueAtTime(0.0008, startTime + durationSec);
    sub.connect(sg).connect(dest);
    sub.start(startTime);
    sub.stop(startTime + durationSec + 0.015);
  }

  private scheduleShellClink(
    ctx: AudioContext,
    dest: AudioNode,
    delaySec: number,
    vol: number,
    heavy = false
  ): void {
    const offsets = heavy ? [delaySec, delaySec + 0.1] : [delaySec, delaySec + 0.078];
    offsets.forEach((off, idx) => {
      const t = ctx.currentTime + off;
      const baseFreq = heavy ? 2450 : 3950;
      const freq = baseFreq + Math.random() * 550 + idx * 190;

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.74, t + 0.045);
      g.gain.setValueAtTime(vol * (idx === 0 ? 0.22 : 0.11), t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.052);
      osc.connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + 0.06);
    });
  }

  public triggerHaptic(pattern: number | number[], enabled: boolean): void {
    if (!enabled || typeof navigator === "undefined" || !navigator.vibrate) {
      return;
    }
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported vibration calls
    }
  }

  /**
   * High-impact, phone-speaker optimized realistic gunshot synthesis.
   */
  public playGunShot(options: {
    gunId: GunId;
    enabled: boolean;
    volume: number;
  }): void {
    if (!options.enabled || options.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const vol = Math.max(0.05, Math.min(1, options.volume / 100)) * 0.88;
    const comp = this.getCompressor(ctx);
    const reverb = this.getReverb(ctx);

    const crackBus = ctx.createGain();
    crackBus.connect(comp);
    crackBus.connect(reverb);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.makeSoftClipCurve(4.6);
    shaper.connect(crackBus);

    switch (options.gunId) {
      case "pistol": {
        // 1. Razor-sharp hammer/striker snap
        this.playFilteredNoise(ctx, comp, now, 0.008, vol * 1.15, "bandpass", 4200, 2600, 2.0);
        // 2. Crisp 9mm supersonic crack
        this.playFilteredNoise(ctx, shaper, now, 0.072, vol * 2.0, "bandpass", 2500, 760, 0.72);
        // 3. Gunpowder tail into concrete wall reflection
        this.playFilteredNoise(ctx, crackBus, now + 0.004, 0.21, vol * 0.9, "lowpass", 3100, 260, 0.65);
        // 4. Dual-band punch (audible chest kick on phone speakers + sub)
        this.playBallisticPunch(ctx, comp, now, 225, 86, 40, 0.048, vol * 1.45);
        // 5. Crisp steel slide cycle
        this.playFilteredNoise(ctx, comp, now + 0.046, 0.025, vol * 0.56, "bandpass", 3200, 2000, 2.4);
        // 6. Double-bounce brass casing
        this.scheduleShellClink(ctx, comp, 0.19, vol, false);
        break;
      }

      case "smg": {
        const pitchJitter = 1 + (Math.random() - 0.5) * 0.08;
        // 1. Rapid bolt striker snap
        this.playFilteredNoise(ctx, comp, now, 0.006, vol * 1.05, "bandpass", 4500 * pitchJitter, 2900, 2.2);
        // 2. High-velocity tight carbine crack
        this.playFilteredNoise(ctx, shaper, now, 0.048, vol * 1.75, "bandpass", 2850 * pitchJitter, 1020, 0.8);
        // 3. Short outdoor bark tail
        this.playFilteredNoise(ctx, crackBus, now + 0.002, 0.13, vol * 0.72, "lowpass", 2700, 360, 0.65);
        // 4. Punchy rapid cyclic mid-bass kick
        this.playBallisticPunch(ctx, comp, now, 210 * pitchJitter, 92, 46, 0.032, vol * 1.28);
        // 5. Bolt return + rapid casing clink
        this.playFilteredNoise(ctx, comp, now + 0.032, 0.018, vol * 0.45, "bandpass", 3500, 2300, 2.2);
        this.scheduleShellClink(ctx, comp, 0.11, vol * 0.7, false);
        break;
      }

      case "shotgun": {
        // 1. Heavy trigger slam
        this.playFilteredNoise(ctx, comp, now, 0.01, vol * 1.25, "bandpass", 3700, 1750, 1.7);
        // 2. Colossal 12-gauge wide blast
        this.playFilteredNoise(ctx, shaper, now, 0.18, vol * 2.4, "lowpass", 4800, 250, 0.6);
        // 3. Booming gunpowder concussion roar
        this.playFilteredNoise(ctx, crackBus, now + 0.005, 0.36, vol * 1.55, "lowpass", 2300, 150, 0.65);
        // 4. Deep chest-rattling cannon kick
        this.playBallisticPunch(ctx, comp, now, 185, 68, 26, 0.085, vol * 2.0);
        // 5. Loud, unmistakable 2-stroke pump rack ("CHA-CHUCK!")
        this.playFilteredNoise(ctx, comp, now + 0.21, 0.055, vol * 0.85, "bandpass", 1550, 2250, 2.4);
        this.playFilteredNoise(ctx, comp, now + 0.33, 0.06, vol * 0.98, "bandpass", 2500, 1680, 2.6);
        this.playBallisticPunch(ctx, comp, now + 0.33, 240, 110, 65, 0.028, vol * 0.6);
        break;
      }

      case "sniper": {
        // 1. Heavy precision sear snap
        this.playFilteredNoise(ctx, comp, now, 0.009, vol * 1.3, "bandpass", 4700, 2400, 2.0);
        // 2. Piercing .50 cal supersonic whip-crack
        this.playFilteredNoise(ctx, shaper, now, 0.105, vol * 2.45, "bandpass", 3600, 650, 0.7);
        // 3. Long thunderous canyon echo tail
        this.playFilteredNoise(ctx, crackBus, now + 0.006, 0.48, vol * 1.55, "lowpass", 2800, 120, 0.7);
        // 4. Heavy bore concussion punch
        this.playBallisticPunch(ctx, comp, now, 170, 62, 24, 0.095, vol * 2.1);
        // 5. Crisp 4-step bolt-action cycle ("clink-slide... forward-lock")
        this.playFilteredNoise(ctx, comp, now + 0.36, 0.026, vol * 0.6, "bandpass", 3200, 2400, 2.8);
        this.playFilteredNoise(ctx, comp, now + 0.43, 0.058, vol * 0.7, "bandpass", 1750, 2600, 2.3);
        this.playFilteredNoise(ctx, comp, now + 0.56, 0.052, vol * 0.78, "bandpass", 2650, 1650, 2.7);
        this.playBallisticPunch(ctx, comp, now + 0.56, 250, 115, 70, 0.026, vol * 0.55);
        // 6. Heavy brass shell drop
        this.scheduleShellClink(ctx, comp, 0.6, vol * 1.0, true);
        break;
      }
    }
  }

  public playTone(options: {
    type:
      | "hitmarker"
      | "kill"
      | "win"
      | "hit"
      | "heartbeat"
      | "dead"
      | "reload"
      | "dryfire"
      | "lock"
      | "switch"
      | "radar"
      | "friend"
      | "calibrate"
      | "error";
    enabled: boolean;
    volume: number;
  }): void {
    if (!options.enabled || options.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const vol = Math.max(0.03, Math.min(1, options.volume / 100)) * 0.52;
    const comp = this.getCompressor(ctx);

    switch (options.type) {
      case "hitmarker": {
        this.playFilteredNoise(ctx, comp, now, 0.017, vol * 1.5, "bandpass", 2650, 1750, 2.4);
        this.playFilteredNoise(ctx, comp, now + 0.024, 0.015, vol * 1.25, "bandpass", 3150, 2150, 2.6);
        this.playBallisticPunch(ctx, comp, now, 310, 140, 80, 0.02, vol * 0.85);
        break;
      }
      case "kill": {
        this.playFilteredNoise(ctx, comp, now, 0.025, vol * 1.6, "bandpass", 2550, 1300, 2.0);
        this.playBallisticPunch(ctx, comp, now, 175, 70, 40, 0.08, vol * 1.45);
        [740, 1110, 1480].forEach((freq, i) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = "triangle";
          const t = now + 0.03 + i * 0.05;
          o.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(vol * 0.85, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
          o.connect(g).connect(comp);
          o.start(t);
          o.stop(t + 0.18);
        });
        break;
      }
      case "win":
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = "triangle";
          const start = now + idx * 0.09;
          o.frequency.setValueAtTime(freq, start);
          g.gain.setValueAtTime(vol * 0.9, start);
          g.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
          o.connect(g).connect(comp);
          o.start(start);
          o.stop(start + 0.3);
        });
        break;
      case "hit": {
        this.playBallisticPunch(ctx, comp, now, 170, 52, 32, 0.15, vol * 1.9);
        this.playFilteredNoise(ctx, comp, now, 0.12, vol * 1.55, "lowpass", 1900, 320, 0.8);
        break;
      }
      case "heartbeat": {
        [0, 0.18].forEach((offset, i) => {
          this.playBallisticPunch(
            ctx,
            comp,
            now + offset,
            i === 0 ? 86 : 74,
            40,
            28,
            0.13,
            vol * 1.1
          );
        });
        break;
      }
      case "dead": {
        this.playBallisticPunch(ctx, comp, now, 145, 42, 26, 0.45, vol * 1.8);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.62);
        g.gain.setValueAtTime(vol * 0.75, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
        osc.connect(g).connect(comp);
        osc.start(now);
        osc.stop(now + 0.67);
        break;
      }
      case "reload": {
        this.playFilteredNoise(ctx, comp, now, 0.045, vol * 0.82, "bandpass", 2300, 1400, 2.2);
        this.playFilteredNoise(ctx, comp, now + 0.24, 0.042, vol * 1.1, "bandpass", 1250, 2150, 2.4);
        this.playBallisticPunch(ctx, comp, now + 0.24, 210, 95, 65, 0.035, vol * 0.72);
        this.playFilteredNoise(ctx, comp, now + 0.5, 0.055, vol * 1.05, "bandpass", 2950, 2100, 2.8);
        break;
      }
      case "dryfire": {
        this.playFilteredNoise(ctx, comp, now, 0.012, vol * 1.15, "bandpass", 4200, 2800, 3.2);
        break;
      }
      case "lock": {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1320, now);
        osc.frequency.setValueAtTime(1680, now + 0.03);
        g.gain.setValueAtTime(vol * 0.3, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.connect(g).connect(comp);
        osc.start(now);
        osc.stop(now + 0.075);
        break;
      }
      case "switch": {
        this.playFilteredNoise(ctx, comp, now, 0.024, vol * 0.88, "bandpass", 2600, 1800, 2.8);
        this.playFilteredNoise(ctx, comp, now + 0.045, 0.026, vol * 0.98, "bandpass", 3200, 2200, 3.0);
        break;
      }
      case "radar": {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1180, now);
        g.gain.setValueAtTime(vol * 0.25, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.connect(g).connect(comp);
        osc.start(now);
        osc.stop(now + 0.12);
        break;
      }
      case "friend":
      case "calibrate": {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.setValueAtTime(930, now + 0.09);
        g.gain.setValueAtTime(vol * 0.9, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(g).connect(comp);
        osc.start(now);
        osc.stop(now + 0.25);
        break;
      }
      case "error": {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(175, now);
        osc.frequency.linearRampToValueAtTime(115, now + 0.12);
        g.gain.setValueAtTime(vol * 0.6, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(g).connect(comp);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
      }
    }
  }
}

export const spatialAudio = new SpatialAudioEngine();
