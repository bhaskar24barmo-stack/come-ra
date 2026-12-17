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
      comp.threshold.value = -12;
      comp.knee.value = 14;
      comp.ratio.value = 7;
      comp.attack.value = 0.001;
      comp.release.value = 0.14;
      comp.connect(ctx.destination);
      this.compNode = comp;
    }
    return this.compNode;
  }

  /**
   * Realistic outdoor urban wall-reflection impulse response with progressive HF darkening.
   */
  private getReverb(ctx: AudioContext): ConvolverNode {
    if (!this.reverbNode || this.reverbNode.context !== ctx) {
      const duration = 0.72;
      const length = Math.floor(ctx.sampleRate * duration);
      const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
      const taps = [0.028, 0.072, 0.135, 0.215, 0.32];

      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < length; i++) {
          const t = i / ctx.sampleRate;
          const env = Math.exp(-t * 6.2);
          const raw = (Math.random() * 2 - 1) * env * 0.42;
          lp = lp * 0.58 + raw * 0.42;
          data[i] = lp;
        }
        // Discrete slapback wall echoes
        for (let k = 0; k < taps.length; k++) {
          const idx = Math.floor(
            (taps[k] + (ch === 1 ? 0.006 : 0)) * ctx.sampleRate
          );
          const width = Math.floor(0.012 * ctx.sampleRate);
          const tapGain = 0.38 / (k + 1.2);
          for (let j = 0; j < width && idx + j < length; j++) {
            data[idx + j] +=
              (Math.random() * 2 - 1) * tapGain * Math.exp(-j / (width * 0.4));
          }
        }
      }

      const conv = ctx.createConvolver();
      conv.buffer = impulse;
      const wetFilter = ctx.createBiquadFilter();
      wetFilter.type = "lowpass";
      wetFilter.frequency.value = 2600;
      const wet = ctx.createGain();
      wet.gain.value = 0.34;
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

  /**
   * Warm asymmetric soft saturation (gunpowder crack punch, zero harsh square-wave buzz).
   */
  private makeSoftClipCurve(drive: number): Float32Array<ArrayBuffer> {
    const samples = 512;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; ++i) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * drive + (x > 0 ? 0.08 * x * x : 0));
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

  private playSubThump(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    gainStart: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, freqEnd),
      startTime + durationSec
    );
    g.gain.setValueAtTime(gainStart, startTime);
    g.gain.exponentialRampToValueAtTime(0.0008, startTime + durationSec);
    osc.connect(g).connect(dest);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.015);
  }

  private scheduleShellClink(
    ctx: AudioContext,
    dest: AudioNode,
    delaySec: number,
    vol: number,
    heavy = false
  ): void {
    const offsets = heavy ? [delaySec, delaySec + 0.1] : [delaySec, delaySec + 0.075];
    offsets.forEach((off, idx) => {
      const t = ctx.currentTime + off;
      const baseFreq = heavy ? 2550 : 3850;
      const freq = baseFreq + Math.random() * 550 + idx * 180;

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.042);
      g.gain.setValueAtTime(vol * (idx === 0 ? 0.16 : 0.08), t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.048);
      osc.connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + 0.055);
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
   * Realistic multi-layered ballistic firearm acoustics:
   * striker click + saturated supersonic crack + clean sub chest thump +
   * mechanical action/bolt cycle + outdoor slapback wall echo + brass shell bounce.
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
    const vol = Math.max(0.03, Math.min(1, options.volume / 100)) * 0.68;
    const comp = this.getCompressor(ctx);
    const reverb = this.getReverb(ctx);

    const crackBus = ctx.createGain();
    crackBus.connect(comp);
    crackBus.connect(reverb);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.makeSoftClipCurve(3.8);
    shaper.connect(crackBus);

    switch (options.gunId) {
      case "pistol": {
        // 1. Firing-pin / hammer snap
        this.playFilteredNoise(ctx, comp, now, 0.007, vol * 0.95, "bandpass", 4100, 2600, 2.2);
        // 2. Crisp 9mm supersonic crack
        this.playFilteredNoise(ctx, shaper, now, 0.068, vol * 1.65, "bandpass", 2400, 720, 0.75);
        // 3. Gunpowder tail into outdoor echo
        this.playFilteredNoise(ctx, crackBus, now + 0.004, 0.19, vol * 0.72, "lowpass", 2800, 260, 0.7);
        // 4. Clean chest punch (bypasses waveshaper so zero laser buzz)
        this.playSubThump(ctx, comp, now, 152, 42, 0.042, vol * 1.35);
        // 5. Steel slide blowback snap
        this.playFilteredNoise(ctx, comp, now + 0.046, 0.022, vol * 0.42, "bandpass", 3100, 2100, 2.5);
        // 6. Double-bounce brass casing
        this.scheduleShellClink(ctx, comp, 0.19, vol, false);
        break;
      }

      case "smg": {
        const pitchJitter = 1 + (Math.random() - 0.5) * 0.08;
        // 1. Fast bolt striker snap
        this.playFilteredNoise(ctx, comp, now, 0.005, vol * 0.88, "bandpass", 4400 * pitchJitter, 2900, 2.4);
        // 2. Tight high-velocity carbine crack
        this.playFilteredNoise(ctx, shaper, now, 0.046, vol * 1.45, "bandpass", 2750 * pitchJitter, 980, 0.85);
        // 3. Compact gas-port tail
        this.playFilteredNoise(ctx, crackBus, now + 0.002, 0.12, vol * 0.55, "lowpass", 2500, 340, 0.7);
        // 4. Punchy mid-low thump
        this.playSubThump(ctx, comp, now, 138 * pitchJitter, 48, 0.028, vol * 1.15);
        // 5. Rapid bolt return + light casing clink
        this.playFilteredNoise(ctx, comp, now + 0.032, 0.016, vol * 0.35, "bandpass", 3400, 2400, 2.2);
        this.scheduleShellClink(ctx, comp, 0.11, vol * 0.65, false);
        break;
      }

      case "shotgun": {
        // 1. Heavy trigger slam
        this.playFilteredNoise(ctx, comp, now, 0.009, vol * 1.1, "bandpass", 3600, 1800, 1.8);
        // 2. Wide 12-gauge muzzle blast
        this.playFilteredNoise(ctx, shaper, now, 0.16, vol * 2.1, "lowpass", 4600, 260, 0.65);
        // 3. Roaring powder concussion boom
        this.playFilteredNoise(ctx, crackBus, now + 0.005, 0.34, vol * 1.3, "lowpass", 2100, 140, 0.7);
        // 4. Deep sub-bass chest cannon thump
        this.playSubThump(ctx, comp, now, 118, 24, 0.075, vol * 2.0);
        // 5. Two-stroke pump-action rack ("CHA-CHUCK!")
        this.playFilteredNoise(ctx, comp, now + 0.22, 0.048, vol * 0.58, "bandpass", 1550, 2150, 2.6);
        this.playFilteredNoise(ctx, comp, now + 0.34, 0.052, vol * 0.68, "bandpass", 2450, 1750, 2.8);
        this.playSubThump(ctx, comp, now + 0.34, 210, 95, 0.025, vol * 0.4);
        break;
      }

      case "sniper": {
        // 1. Heavy precision sear snap
        this.playFilteredNoise(ctx, comp, now, 0.008, vol * 1.15, "bandpass", 4600, 2400, 2.2);
        // 2. Piercing .50 cal supersonic crack
        this.playFilteredNoise(ctx, shaper, now, 0.095, vol * 2.15, "bandpass", 3400, 680, 0.75);
        // 3. Long outdoor canyon boom tail
        this.playFilteredNoise(ctx, crackBus, now + 0.006, 0.46, vol * 1.35, "lowpass", 2600, 115, 0.75);
        // 4. Deep earth-shaking bore thump
        this.playSubThump(ctx, comp, now, 98, 22, 0.085, vol * 2.1);
        // 5. Tactical 4-step bolt-action cycle ("clink-slide... forward-lock")
        this.playFilteredNoise(ctx, comp, now + 0.36, 0.024, vol * 0.4, "bandpass", 3100, 2400, 3.0);
        this.playFilteredNoise(ctx, comp, now + 0.43, 0.055, vol * 0.48, "bandpass", 1700, 2500, 2.4);
        this.playFilteredNoise(ctx, comp, now + 0.56, 0.048, vol * 0.54, "bandpass", 2600, 1650, 2.8);
        this.playSubThump(ctx, comp, now + 0.56, 220, 100, 0.022, vol * 0.38);
        // 6. Heavy brass shell drop
        this.scheduleShellClink(ctx, comp, 0.59, vol * 0.95, true);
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
    const vol = Math.max(0.02, Math.min(1, options.volume / 100)) * 0.42;
    const comp = this.getCompressor(ctx);

    switch (options.type) {
      case "hitmarker": {
        // Ultra-crisp FPS tactile double-tick (like kevlar/wood hitmarker)
        this.playFilteredNoise(ctx, comp, now, 0.016, vol * 1.4, "bandpass", 2600, 1700, 2.4);
        this.playFilteredNoise(ctx, comp, now + 0.024, 0.014, vol * 1.15, "bandpass", 3100, 2100, 2.6);
        this.playSubThump(ctx, comp, now, 320, 130, 0.018, vol * 0.8);
        break;
      }
      case "kill": {
        // Crisp hitmarker crunch + confirming elimination bell
        this.playFilteredNoise(ctx, comp, now, 0.024, vol * 1.5, "bandpass", 2500, 1300, 2.0);
        this.playSubThump(ctx, comp, now, 160, 46, 0.08, vol * 1.4);
        [740, 1110, 1480].forEach((freq, i) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = "triangle";
          const t = now + 0.03 + i * 0.05;
          o.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(vol * 0.8, t);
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
        // Visceral incoming bullet impact thud + sharp crack when YOU get shot
        this.playSubThump(ctx, comp, now, 155, 36, 0.14, vol * 1.9);
        this.playFilteredNoise(ctx, comp, now, 0.11, vol * 1.5, "lowpass", 1800, 320, 0.8);
        break;
      }
      case "heartbeat": {
        [0, 0.18].forEach((offset, i) => {
          this.playSubThump(ctx, comp, now + offset, i === 0 ? 78 : 66, 32, 0.13, vol * 1.1);
        });
        break;
      }
      case "dead": {
        this.playSubThump(ctx, comp, now, 140, 28, 0.45, vol * 1.8);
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
        // Authentic 3-part tactical reload: mag-out slide, mag-slap click, bolt release
        this.playFilteredNoise(ctx, comp, now, 0.045, vol * 0.72, "bandpass", 2300, 1400, 2.2);
        this.playFilteredNoise(ctx, comp, now + 0.24, 0.038, vol * 1.0, "bandpass", 1250, 2100, 2.4);
        this.playSubThump(ctx, comp, now + 0.24, 180, 70, 0.032, vol * 0.65);
        this.playFilteredNoise(ctx, comp, now + 0.5, 0.05, vol * 0.95, "bandpass", 2900, 2100, 2.8);
        break;
      }
      case "dryfire": {
        // Metallic empty firing-pin click
        this.playFilteredNoise(ctx, comp, now, 0.012, vol * 1.05, "bandpass", 4200, 2800, 3.2);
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
        // Crisp mechanical weapon safety / draw clack
        this.playFilteredNoise(ctx, comp, now, 0.022, vol * 0.8, "bandpass", 2600, 1800, 2.8);
        this.playFilteredNoise(ctx, comp, now + 0.045, 0.024, vol * 0.9, "bandpass", 3200, 2200, 3.0);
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
