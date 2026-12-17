"use client";

class SpatialAudioEngine {
  private ctx: AudioContext | null = null;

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

  public playTone(options: {
    type:
      | "pulse"
      | "hit"
      | "shield"
      | "eliminate"
      | "calibrate"
      | "checkpoint"
      | "error";
    enabled: boolean;
    volume: number; // 0..100
    spatialDelta?: { x: number; z: number };
  }): void {
    if (!options.enabled || options.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    const vol = Math.max(0.01, Math.min(1, options.volume / 100)) * 0.25;

    // Optional spatial panner node for directional cues
    let destination: AudioNode = ctx.destination;
    if (options.spatialDelta && typeof ctx.createPanner === "function") {
      const panner = ctx.createPanner();
      panner.panningModel = "HRTF";
      panner.setPosition(
        options.spatialDelta.x,
        0,
        options.spatialDelta.z
      );
      panner.connect(ctx.destination);
      destination = panner;
    }

    masterGain.connect(destination);

    const osc = ctx.createOscillator();
    osc.connect(masterGain);

    switch (options.type) {
      case "pulse": {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(680, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.18);
        masterGain.gain.setValueAtTime(vol, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.21);
        break;
      }
      case "hit": {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(980, now + 0.12);
        masterGain.gain.setValueAtTime(vol * 1.1, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.17);
        break;
      }
      case "shield": {
        osc.type = "sine";
        osc.frequency.setValueAtTime(920, now);
        osc.frequency.exponentialRampToValueAtTime(1280, now + 0.14);
        masterGain.gain.setValueAtTime(vol, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.19);
        break;
      }
      case "eliminate": {
        osc.type = "square";
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(660, now + 0.08);
        osc.frequency.setValueAtTime(880, now + 0.16);
        masterGain.gain.setValueAtTime(vol, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.start(now);
        osc.stop(now + 0.36);
        break;
      }
      case "checkpoint":
      case "calibrate": {
        osc.type = "sine";
        osc.frequency.setValueAtTime(540, now);
        osc.frequency.setValueAtTime(810, now + 0.09);
        masterGain.gain.setValueAtTime(vol, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.25);
        break;
      }
      case "error": {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.linearRampToValueAtTime(130, now + 0.14);
        masterGain.gain.setValueAtTime(vol * 0.7, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.17);
        break;
      }
    }
  }
}

export const spatialAudio = new SpatialAudioEngine();
