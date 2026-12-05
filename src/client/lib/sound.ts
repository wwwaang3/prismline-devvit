class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainVal = 0.06,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playRotate(): void {
    this.playTone(540, 0.065, 'triangle', 0.045);
  }

  playCrystalLock(count: number): void {
    const base = 523.25 * Math.pow(1.122, Math.min(4, count));
    this.playTone(base, 0.16, 'sine', 0.065);
    this.playTone(base * 1.5, 0.2, 'sine', 0.045, 0.04);
  }

  playStageClear(): void {
    this.playTone(523.25, 0.16, 'sine', 0.06, 0);
    this.playTone(659.25, 0.18, 'sine', 0.06, 0.07);
    this.playTone(783.99, 0.24, 'triangle', 0.06, 0.14);
  }

  playDailyVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.28, 'sine', 0.065, idx * 0.08);
    });
  }
}

export const soundEngine = new SoundEngine();
