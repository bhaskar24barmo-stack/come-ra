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
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.002;
      comp.release.value = 0.16;
      comp.connect(ctx.destination);
      this.compNode = comp;
    }
    return this.compNode;
  }

  private getReverb(ctx: AudioContext): ConvolverNode {
    if (!this.reverbNode || this.reverbNode.context !== ctx) {
      const length = Math.floor(ctx.sampleRate * 0.42);
      const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          const decay = Math.pow(1 - i / length, 2.8);
          data[i] = (Math.random() * 2 - 1) * decay;
        }
      }
      const conv = ctx.createConvolver();
      conv.buffer = impulse;
      const wet = ctx.createGain();
      wet.gain.value = 0.24;
      conv.connect(wet).connect(this.getCompressor(ctx));
      this.reverbNode = conv;
    }
    return this.reverbNode;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseCache && this.noiseCache.sampleRate === ctx.sampleRate) {
      return this.noiseCache;
    }
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.75);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseCache = buffer;
    return buffer;
  }

  private makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 256;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    const deg = Math.PI / 180;
    for (let i = 0; i < samples; ++i) {
      const x = (i * 2) / samples - 1;
      curve[i] =
        ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  private scheduleShellClink(
    ctx: AudioContext,
    dest: AudioNode,
    delaySec: number,
    vol: number
  ): void {
    const t = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(3600 + Math.random() * 650, t);
    osc.frequency.exponentialRampToValueAtTime(2100, t + 0.045);
    g.gain.setValueAtTime(vol * 0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + 0.06);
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
   * High-impact tactical gun audio with room reverb tail, saturated punch,
   * weapon-specific transients, mechanical cycling, and brass shell clinks.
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
    const vol = Math.max(0.02, Math.min(1, options.volume / 100)) * 0.54;
    const comp = this.getCompressor(ctx);
    const reverb = this.getReverb(ctx);

    const master = ctx.createGain();
    master.connect(comp);
    master.connect(reverb);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.makeDistortionCurve(36);
    shaper.connect(master);

    const noiseBuf = this.getNoiseBuffer(ctx);

    switch (options.gunId) {
      case "pistol": {
        const body = ctx.createOscillator();
        const bodyGain = ctx.createGain();
        body.type = "triangle";
        body.frequency.setValueAtTime(270, now);
        body.frequency.exponentialRampToValueAtTime(52, now + 0.12);
        bodyGain.gain.setValueAtTime(vol * 1.25, now);
        bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        body.connect(bodyGain).connect(shaper);
        body.start(now);
        body.stop(now + 0.15);

        const crack = ctx.createBufferSource();
        crack.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(2500, now);
        bp.Q.value = 0.85;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(vol * 1.1, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        crack.connect(bp).connect(cg).connect(shaper);
        crack.start(now);
        crack.stop(now + 0.14);

        this.scheduleShellClink(ctx, comp, 0.19, vol);
        break;
      }

      case "smg": {
        const punch = ctx.createOscillator();
        const pg = ctx.createGain();
        punch.type = "sawtooth";
        punch.frequency.setValueAtTime(350 + Math.random() * 25, now);
        punch.frequency.exponentialRampToValueAtTime(70, now + 0.065);
        pg.gain.setValueAtTime(vol * 0.92, now);
        pg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        punch.connect(pg).connect(shaper);
        punch.start(now);
        punch.stop(now + 0.08);

        const burst = ctx.createBufferSource();
        burst.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = "bandpass";
        hp.frequency.value = 2050;
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(vol * 0.88, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        burst.connect(hp).connect(bg).connect(shaper);
        burst.start(now);
        burst.stop(now + 0.065);

        this.scheduleShellClink(ctx, comp, 0.09, vol * 0.65);
        break;
      }

      case "shotgun": {
        const boom = ctx.createOscillator();
        const bg = ctx.createGain();
        boom.type = "sine";
        boom.frequency.setValueAtTime(185, now);
        boom.frequency.exponentialRampToValueAtTime(28, now + 0.36);
        bg.gain.setValueAtTime(vol * 1.9, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        boom.connect(bg).connect(shaper);
        boom.start(now);
        boom.stop(now + 0.4);

        const blast = ctx.createBufferSource();
        blast.buffer = noiseBuf;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(4200, now);
        lp.frequency.exponentialRampToValueAtTime(240, now + 0.35);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(vol * 1.6, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        blast.connect(lp).connect(ng).connect(shaper);
        blast.start(now);
        blast.stop(now + 0.38);

        // Pump action rack
        [0.24, 0.35].forEach((offset, i) => {
          const rack = ctx.createBufferSource();
          rack.buffer = noiseBuf;
          const rf = ctx.createBiquadFilter();
          rf.type = "bandpass";
          rf.frequency.value = i === 0 ? 1550 : 2300;
          const rg = ctx.createGain();
          rg.gain.setValueAtTime(vol * 0.42, now + offset);
          rg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.055);
          rack.connect(rf).connect(rg).connect(comp);
          rack.start(now + offset);
          rack.stop(now + offset + 0.06);
        });
        break;
      }

      case "sniper": {
        const crack = ctx.createBufferSource();
        crack.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = "highpass";
        bp.frequency.setValueAtTime(950, now);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(vol * 1.55, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        crack.connect(bp).connect(cg).connect(shaper);
        crack.start(now);
        crack.stop(now + 0.34);

        const rail = ctx.createOscillator();
        const rg = ctx.createGain();
        rail.type = "sawtooth";
        rail.frequency.setValueAtTime(1850, now);
        rail.frequency.exponentialRampToValueAtTime(45, now + 0.45);
        rg.gain.setValueAtTime(vol * 1.3, now);
        rg.gain.exponentialRampToValueAtTime(0.001, now + 0.47);
        rail.connect(rg).connect(shaper);
        rail.start(now);
        rail.stop(now + 0.49);

        this.scheduleShellClink(ctx, comp, 0.42, vol);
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
    const vol = Math.max(0.01, Math.min(1, options.volume / 100)) * 0.35;
    const masterGain = ctx.createGain();
    masterGain.connect(this.getCompressor(ctx));
    const osc = ctx.createOscillator();
    osc.connect(masterGain);

    switch (options.type) {
      case "hitmarker":
        osc.type = "triangle";
        osc.frequency.setValueAtTime(1650, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.05);
        masterGain.gain.setValueAtTime(vol * 1.05, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.start(now);
        osc.stop(now + 0.065);
        break;
      case "kill":
        osc.type = "triangle";
        osc.frequency.setValueAtTime(720, now);
        osc.frequency.setValueAtTime(1080, now + 0.065);
        osc.frequency.setValueAtTime(1520, now + 0.13);
        masterGain.gain.setValueAtTime(vol * 1.2, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.32);
        break;
      case "win":
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = "triangle";
          const start = now + idx * 0.09;
          o.frequency.setValueAtTime(freq, start);
          g.gain.setValueAtTime(vol * 0.9, start);
          g.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
          o.connect(g).connect(this.getCompressor(ctx));
          o.start(start);
          o.stop(start + 0.3);
        });
        break;
      case "hit": {
        // Visceral incoming impact thud + sharp crack when YOU get shot
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(195, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.22);
        masterGain.gain.setValueAtTime(vol * 1.45, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.25);

        const crunch = ctx.createBufferSource();
        crunch.buffer = this.getNoiseBuffer(ctx);
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 1400;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(vol * 1.1, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        crunch.connect(lp).connect(cg).connect(this.getCompressor(ctx));
        crunch.start(now);
        crunch.stop(now + 0.15);
        break;
      }
      case "heartbeat": {
        // Low-HP double heartbeat pulse
        [0, 0.18].forEach((offset, i) => {
          const hb = ctx.createOscillator();
          const hg = ctx.createGain();
          hb.type = "sine";
          hb.frequency.setValueAtTime(i === 0 ? 78 : 66, now + offset);
          hb.frequency.exponentialRampToValueAtTime(34, now + offset + 0.12);
          hg.gain.setValueAtTime(vol * 0.9, now + offset);
          hg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
          hb.connect(hg).connect(this.getCompressor(ctx));
          hb.start(now + offset);
          hb.stop(now + offset + 0.15);
        });
        break;
      }
      case "dead":
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(290, now);
        osc.frequency.exponentialRampToValueAtTime(45, now + 0.62);
        masterGain.gain.setValueAtTime(vol * 1.4, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
        osc.start(now);
        osc.stop(now + 0.67);
        break;
      case "reload":
        osc.type = "square";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(1020, now + 0.11);
        masterGain.gain.setValueAtTime(vol * 0.45, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.24);
        break;
      case "dryfire":
        osc.type = "square";
        osc.frequency.setValueAtTime(1400, now);
        osc.frequency.exponentialRampToValueAtTime(600, now + 0.025);
        masterGain.gain.setValueAtTime(vol * 0.5, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
        osc.start(now);
        osc.stop(now + 0.035);
        break;
      case "lock":
        osc.type = "sine";
        osc.frequency.setValueAtTime(1320, now);
        osc.frequency.setValueAtTime(1680, now + 0.03);
        masterGain.gain.setValueAtTime(vol * 0.28, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.start(now);
        osc.stop(now + 0.075);
        break;
      case "switch":
        osc.type = "triangle";
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.exponentialRampToValueAtTime(1280, now + 0.045);
        masterGain.gain.setValueAtTime(vol * 0.48, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        osc.start(now);
        osc.stop(now + 0.06);
        break;
      case "radar":
        osc.type = "sine";
        osc.frequency.setValueAtTime(1180, now);
        masterGain.gain.setValueAtTime(vol * 0.25, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.start(now);
        osc.stop(now + 0.12);
        break;
      case "friend":
      case "calibrate":
        osc.type = "sine";
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.setValueAtTime(930, now + 0.09);
        masterGain.gain.setValueAtTime(vol * 0.9, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.25);
        break;
      case "error":
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(175, now);
        osc.frequency.linearRampToValueAtTime(115, now + 0.12);
        masterGain.gain.setValueAtTime(vol * 0.6, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
    }
  }
}

export const spatialAudio = new SpatialAudioEngine();
