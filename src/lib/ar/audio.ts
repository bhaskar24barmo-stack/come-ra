"use client";

import type { GunId } from "../game/types";

class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseCache: AudioBuffer | null = null;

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

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseCache && this.noiseCache.sampleRate === ctx.sampleRate) {
      return this.noiseCache;
    }
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.6);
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
   * Multi-layered realistic + sci-fi tactical gun sound engine:
   * Combines sub-bass chest thump, shaped gunshot crack, mechanical bolt click,
   * and weapon-specific tail resonance.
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
    const vol = Math.max(0.02, Math.min(1, options.volume / 100)) * 0.48;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 6;
    comp.connect(ctx.destination);

    const master = ctx.createGain();
    master.connect(comp);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.makeDistortionCurve(28);
    shaper.connect(master);

    const noiseBuf = this.getNoiseBuffer(ctx);

    switch (options.gunId) {
      case "pistol": {
        // Sharp 9mm / Pulse Pistol crack + crisp slide snap
        const body = ctx.createOscillator();
        const bodyGain = ctx.createGain();
        body.type = "triangle";
        body.frequency.setValueAtTime(240, now);
        body.frequency.exponentialRampToValueAtTime(58, now + 0.11);
        bodyGain.gain.setValueAtTime(vol * 1.15, now);
        bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        body.connect(bodyGain).connect(shaper);
        body.start(now);
        body.stop(now + 0.14);

        const crack = ctx.createBufferSource();
        crack.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(2200, now);
        bp.Q.value = 0.8;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(vol * 0.95, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        crack.connect(bp).connect(cg).connect(shaper);
        crack.start(now);
        crack.stop(now + 0.13);

        // Metallic slide click 45ms later
        const click = ctx.createOscillator();
        const clickGain = ctx.createGain();
        click.type = "square";
        click.frequency.setValueAtTime(2800, now + 0.045);
        click.frequency.exponentialRampToValueAtTime(900, now + 0.075);
        clickGain.gain.setValueAtTime(vol * 0.22, now + 0.045);
        clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        click.connect(clickGain).connect(master);
        click.start(now + 0.045);
        click.stop(now + 0.085);
        break;
      }

      case "smg": {
        // Rapid punchy SMG bark + crisp mechanical bolt cycle
        const punch = ctx.createOscillator();
        const pg = ctx.createGain();
        punch.type = "sawtooth";
        punch.frequency.setValueAtTime(310, now);
        punch.frequency.exponentialRampToValueAtTime(75, now + 0.065);
        pg.gain.setValueAtTime(vol * 0.85, now);
        pg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        punch.connect(pg).connect(shaper);
        punch.start(now);
        punch.stop(now + 0.08);

        const burst = ctx.createBufferSource();
        burst.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = "bandpass";
        hp.frequency.value = 1750;
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(vol * 0.78, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        burst.connect(hp).connect(bg).connect(shaper);
        burst.start(now);
        burst.stop(now + 0.065);
        break;
      }

      case "shotgun": {
        // Massive 12-gauge blast + low chest thump + pump rack sound
        const boom = ctx.createOscillator();
        const bg = ctx.createGain();
        boom.type = "sine";
        boom.frequency.setValueAtTime(160, now);
        boom.frequency.exponentialRampToValueAtTime(32, now + 0.34);
        bg.gain.setValueAtTime(vol * 1.7, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        boom.connect(bg).connect(shaper);
        boom.start(now);
        boom.stop(now + 0.38);

        const blast = ctx.createBufferSource();
        blast.buffer = noiseBuf;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(3400, now);
        lp.frequency.exponentialRampToValueAtTime(260, now + 0.32);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(vol * 1.45, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        blast.connect(lp).connect(ng).connect(shaper);
        blast.start(now);
        blast.stop(now + 0.36);

        // Pump action chuk-chuk at 280ms
        [0.26, 0.36].forEach((offset, i) => {
          const rack = ctx.createBufferSource();
          rack.buffer = noiseBuf;
          const rf = ctx.createBiquadFilter();
          rf.type = "bandpass";
          rf.frequency.value = i === 0 ? 1500 : 2100;
          const rg = ctx.createGain();
          rg.gain.setValueAtTime(vol * 0.35, now + offset);
          rg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.055);
          rack.connect(rf).connect(rg).connect(master);
          rack.start(now + offset);
          rack.stop(now + offset + 0.06);
        });
        break;
      }

      case "sniper": {
        // Supersonic Rail Sniper crack + deep shockwave + high-tech whine tail
        const crack = ctx.createBufferSource();
        crack.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = "highpass";
        bp.frequency.setValueAtTime(900, now);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(vol * 1.4, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        crack.connect(bp).connect(cg).connect(shaper);
        crack.start(now);
        crack.stop(now + 0.3);

        const rail = ctx.createOscillator();
        const rg = ctx.createGain();
        rail.type = "sawtooth";
        rail.frequency.setValueAtTime(1650, now);
        rail.frequency.exponentialRampToValueAtTime(52, now + 0.42);
        rg.gain.setValueAtTime(vol * 1.15, now);
        rg.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
        rail.connect(rg).connect(shaper);
        rail.start(now);
        rail.stop(now + 0.45);
        break;
      }
    }
  }

  public playTone(options: {
    type:
      | "hitmarker"
      | "hit"
      | "dead"
      | "reload"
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
    const vol = Math.max(0.01, Math.min(1, options.volume / 100)) * 0.32;
    const masterGain = ctx.createGain();
    masterGain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.connect(masterGain);

    switch (options.type) {
      case "hitmarker":
        // Crisp tactical FPS hitmarker tick
        osc.type = "triangle";
        osc.frequency.setValueAtTime(1450, now);
        osc.frequency.exponentialRampToValueAtTime(820, now + 0.055);
        masterGain.gain.setValueAtTime(vol * 0.9, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.start(now);
        osc.stop(now + 0.07);
        break;
      case "hit":
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(90, now + 0.14);
        masterGain.gain.setValueAtTime(vol * 1.1, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.17);
        break;
      case "dead":
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.55);
        masterGain.gain.setValueAtTime(vol * 1.3, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
        osc.start(now);
        osc.stop(now + 0.6);
        break;
      case "reload":
        // Two-step magazine out + lock in click
        osc.type = "square";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(940, now + 0.11);
        masterGain.gain.setValueAtTime(vol * 0.45, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.24);
        break;
      case "friend":
      case "calibrate":
        osc.type = "sine";
        osc.frequency.setValueAtTime(580, now);
        osc.frequency.setValueAtTime(880, now + 0.09);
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
