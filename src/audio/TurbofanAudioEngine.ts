import type { TurbofanPhysicsEngine } from '../physics/TurbofanPhysicsEngine';

/**
 * 8-Layer Spatialized Web Audio Turbofan Synthesizer + Live FFT Analyser:
 * 1. Fan Buzz-Saw (N1 24-blade BPF sawtooth + harmonics)
 * 2. LPC/HPC Compressor Whine (N2 high-frequency dual-tone siren)
 * 3. Core Combustor Turbulent Roar (bandpass pink/brown noise)
 * 4. Supersonic Exhaust Jet Rumble (low-shelf filtered noise)
 * 5. Staged Afterburner Sub-Bass Thump (38-62 Hz modulated sub-oscillator + crackling roar)
 * 6. 20,000V Spark Igniter Pulsed Crackling Arcs
 * 7. Compressor Surge / Stall Low-End Bang Burst
 * 8. Subtle IMAX Cinematic Score Pad (toggleable in Cinema mode)
 */
export class TurbofanAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private fftData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));

  // Synthesis nodes
  private fanOsc: OscillatorNode | null = null;
  private fanGain: GainNode | null = null;
  private hpcOsc: OscillatorNode | null = null;
  private hpcGain: GainNode | null = null;
  private combFilter: BiquadFilterNode | null = null;
  private combGain: GainNode | null = null;
  private jetFilter: BiquadFilterNode | null = null;
  private jetGain: GainNode | null = null;
  private abOsc: OscillatorNode | null = null;
  private abGain: GainNode | null = null;
  private sparkGain: GainNode | null = null;
  private surgeGain: GainNode | null = null;
  private scoreOsc1: OscillatorNode | null = null;
  private scoreOsc2: OscillatorNode | null = null;
  private scoreGain: GainNode | null = null;

  public enabled = false;
  public volume = 0.75;
  public imaxScoreEnabled = true;

  public toggle(): boolean {
    if (!this.ctx) {
      this.initGraph();
    }
    this.enabled = !this.enabled;
    if (this.ctx && this.ctx.state === 'suspended' && this.enabled) {
      void this.ctx.resume();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? this.volume * 0.48 : 0, this.ctx.currentTime, 0.08);
    }
    return this.enabled;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx && this.enabled) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.48, this.ctx.currentTime, 0.05);
    }
  }

  public getAudioStream(): MediaStream | null {
    if (!this.ctx) this.initGraph();
    return this.streamDest ? this.streamDest.stream : null;
  }

  public getFftBins(): Uint8Array {
    if (this.analyser && this.enabled) {
      this.analyser.getByteFrequencyData(this.fftData);
    }
    return this.fftData;
  }

  private initGraph(): void {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    this.masterGain = master;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    this.analyser = analyser;
    this.fftData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    const streamDest = ctx.createMediaStreamDestination();
    this.streamDest = streamDest;

    master.connect(analyser);
    analyser.connect(ctx.destination);
    analyser.connect(streamDest);

    // Shared 2-second white/pink noise buffer
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      ch[i] = (b0 + b1 + b2 + white * 0.18) * 0.65;
    }

    const makeNoiseLoop = () => {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      src.start();
      return src;
    };

    // Layer 1: Fan Buzz-Saw (N1)
    const fanOsc = ctx.createOscillator();
    fanOsc.type = 'sawtooth';
    fanOsc.frequency.value = 180;
    const fanLP = ctx.createBiquadFilter();
    fanLP.type = 'lowpass';
    fanLP.frequency.value = 650;
    const fanGain = ctx.createGain();
    fanGain.gain.value = 0;
    fanOsc.connect(fanLP).connect(fanGain).connect(master);
    fanOsc.start();
    this.fanOsc = fanOsc;
    this.fanGain = fanGain;

    // Layer 2: HPC Turbine Whine (N2)
    const hpcOsc = ctx.createOscillator();
    hpcOsc.type = 'triangle';
    hpcOsc.frequency.value = 1400;
    const hpcGain = ctx.createGain();
    hpcGain.gain.value = 0;
    hpcOsc.connect(hpcGain).connect(master);
    hpcOsc.start();
    this.hpcOsc = hpcOsc;
    this.hpcGain = hpcGain;

    // Layer 3: Combustor Core Roar
    const combNoise = makeNoiseLoop();
    const combFilter = ctx.createBiquadFilter();
    combFilter.type = 'bandpass';
    combFilter.frequency.value = 420;
    combFilter.Q.value = 0.85;
    const combGain = ctx.createGain();
    combGain.gain.value = 0;
    combNoise.connect(combFilter).connect(combGain).connect(master);
    this.combFilter = combFilter;
    this.combGain = combGain;

    // Layer 4: Supersonic Exhaust Jet Rumble
    const jetNoise = makeNoiseLoop();
    const jetFilter = ctx.createBiquadFilter();
    jetFilter.type = 'lowpass';
    jetFilter.frequency.value = 260;
    const jetGain = ctx.createGain();
    jetGain.gain.value = 0;
    jetNoise.connect(jetFilter).connect(jetGain).connect(master);
    this.jetFilter = jetFilter;
    this.jetGain = jetGain;

    // Layer 5: Staged Afterburner Deep Sub-Bass Thump
    const abOsc = ctx.createOscillator();
    abOsc.type = 'sine';
    abOsc.frequency.value = 46;
    const abGain = ctx.createGain();
    abGain.gain.value = 0;
    abOsc.connect(abGain).connect(master);
    abOsc.start();
    this.abOsc = abOsc;
    this.abGain = abGain;

    // Layer 6: 20kV Spark Igniter Crackle
    const sparkNoise = makeNoiseLoop();
    const sparkHP = ctx.createBiquadFilter();
    sparkHP.type = 'highpass';
    sparkHP.frequency.value = 3400;
    const sparkGain = ctx.createGain();
    sparkGain.gain.value = 0;
    sparkNoise.connect(sparkHP).connect(sparkGain).connect(master);
    this.sparkGain = sparkGain;

    // Layer 7: Compressor Surge Bang
    const surgeNoise = makeNoiseLoop();
    const surgeLP = ctx.createBiquadFilter();
    surgeLP.type = 'lowpass';
    surgeLP.frequency.value = 140;
    const surgeGain = ctx.createGain();
    surgeGain.gain.value = 0;
    surgeNoise.connect(surgeLP).connect(surgeGain).connect(master);
    this.surgeGain = surgeGain;

    // Layer 8: Subtle IMAX Cinema Drone Pad (D2 + A2)
    const scoreOsc1 = ctx.createOscillator();
    const scoreOsc2 = ctx.createOscillator();
    scoreOsc1.type = 'sine';
    scoreOsc2.type = 'triangle';
    scoreOsc1.frequency.value = 73.42;
    scoreOsc2.frequency.value = 110.0;
    const scoreLP = ctx.createBiquadFilter();
    scoreLP.type = 'lowpass';
    scoreLP.frequency.value = 240;
    const scoreGain = ctx.createGain();
    scoreGain.gain.value = 0;
    scoreOsc1.connect(scoreLP);
    scoreOsc2.connect(scoreLP);
    scoreLP.connect(scoreGain).connect(master);
    scoreOsc1.start();
    scoreOsc2.start();
    this.scoreOsc1 = scoreOsc1;
    this.scoreOsc2 = scoreOsc2;
    this.scoreGain = scoreGain;
  }

  public update(physics: TurbofanPhysicsEngine, cinemaActive: boolean): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const n1 = physics.n1Pct / 100;
    const n2 = physics.n2Pct / 100;

    if (this.fanOsc && this.fanGain) {
      this.fanOsc.frequency.setTargetAtTime(55 + n1 * 340, now, 0.05);
      this.fanGain.gain.setTargetAtTime(Math.min(0.24, n1 * 0.22), now, 0.06);
    }
    if (this.hpcOsc && this.hpcGain) {
      this.hpcOsc.frequency.setTargetAtTime(520 + n2 * 2450, now, 0.05);
      this.hpcGain.gain.setTargetAtTime(Math.min(0.11, n2 * 0.095), now, 0.06);
    }
    if (this.combFilter && this.combGain) {
      this.combFilter.frequency.setTargetAtTime(260 + physics.combIntensity * 540, now, 0.06);
      this.combGain.gain.setTargetAtTime(physics.combIntensity * 0.42, now, 0.06);
    }
    if (this.jetFilter && this.jetGain) {
      this.jetFilter.frequency.setTargetAtTime(160 + physics.throttle * 380 + physics.afterburnerAmt * 420, now, 0.06);
      this.jetGain.gain.setTargetAtTime(
        (physics.combIntensity * 0.35 + physics.afterburnerAmt * 0.55) * (0.4 + 0.6 * physics.throttle),
        now,
        0.06,
      );
    }
    if (this.abOsc && this.abGain) {
      this.abOsc.frequency.setTargetAtTime(42 + physics.afterburnerZone * 4.5, now, 0.06);
      this.abGain.gain.setTargetAtTime(physics.afterburnerAmt * 0.42, now, 0.06);
    }
    if (this.sparkGain) {
      this.sparkGain.gain.setTargetAtTime(physics.sparkPulse * 0.28, now, 0.015);
    }
    if (this.surgeGain) {
      this.surgeGain.gain.setTargetAtTime(physics.surgeIntensity * 0.65, now, 0.02);
    }
    if (this.scoreGain && this.scoreOsc1 && this.scoreOsc2) {
      const target = cinemaActive && this.imaxScoreEnabled ? 0.14 : 0;
      this.scoreGain.gain.setTargetAtTime(target, now, 0.25);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
