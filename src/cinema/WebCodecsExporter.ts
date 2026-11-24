import { ArrayBufferTarget as Mp4BufferTarget, Muxer as Mp4Muxer } from 'mp4-muxer';
import { ArrayBufferTarget as WebmBufferTarget, Muxer as WebmMuxer } from 'webm-muxer';
import type { TurbofanPhysicsEngine } from '../physics/TurbofanPhysicsEngine';
import type { FilmShot } from './FilmDirector';

export interface ExportConfig {
  width: number;
  height: number;
  fps: number;
  format: 'mp4' | 'webm';
  mbps: number;
  clip: 'full105' | 'highlight16' | 'verify5';
  burnIn: boolean;
}

export interface ExportProgressCallbacks {
  onStatus: (msg: string) => void;
  onFrameProgress: (frame: number, totalFrames: number, mb: number, speedFps: number, etaSec: number, codec: string) => void;
  stepSimulationAt: (simTimeSec: number, dt: number) => FilmShot;
  renderToSourceCanvas: (width: number, height: number) => HTMLCanvasElement;
  restoreViewport: () => void;
  getPhysics: () => TurbofanPhysicsEngine;
  isCancelled: () => boolean;
}

export interface CodecProbeResult {
  supported: boolean;
  codecString: string;
  muxerCodec: 'avc' | 'av1' | 'vp9';
  label: string;
}

/**
 * Probes browser WebCodecs hardware VideoEncoder support for the selected resolution/FPS/format.
 */
export async function probeWebCodecsSupport(cfg: ExportConfig): Promise<CodecProbeResult> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return {
      supported: false,
      codecString: '',
      muxerCodec: 'avc',
      label: 'WebCodecs unavailable — use 4K/8K PNG or Live Real-Time Capture',
    };
  }

  const candidates: Array<{ codec: string; mux: 'avc' | 'av1' | 'vp9'; label: string }> =
    cfg.format === 'mp4'
      ? [
          { codec: 'avc1.640033', mux: 'avc', label: 'H.264 High L5.1 (MP4)' },
          { codec: 'avc1.4d002a', mux: 'avc', label: 'H.264 Main L4.2 (MP4)' },
          { codec: 'av01.0.12M.08', mux: 'av1', label: 'AV1 Main (MP4)' },
        ]
      : [
          { codec: 'vp09.00.51.08', mux: 'vp9', label: 'VP9 Profile 0 (WebM 8K/144)' },
          { codec: 'av01.0.12M.08', mux: 'av1', label: 'AV1 Main (WebM)' },
        ];

  for (const c of candidates) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec: c.codec,
        width: cfg.width,
        height: cfg.height,
        bitrate: cfg.mbps * 1_000_000,
        framerate: cfg.fps,
      });
      if (res.supported) {
        return { supported: true, codecString: c.codec, muxerCodec: c.mux, label: c.label };
      }
    } catch {
      // Try next candidate
    }
  }

  return {
    supported: false,
    codecString: '',
    muxerCodec: 'avc',
    label: `Unsupported at ${cfg.width}x${cfg.height}@${cfg.fps} — lower res or switch to WebM`,
  };
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Draws optional 2.39:1 anamorphic letterbox bars, lower-third title, and EICAS telemetry strip onto the composite canvas.
 */
function drawBurnInOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shot: FilmShot,
  physics: TurbofanPhysicsEngine,
): void {
  const barH = Math.round(h * 0.115);
  ctx.fillStyle = '#06080c';
  ctx.fillRect(0, 0, w, barH);
  ctx.fillRect(0, h - barH, w, barH);

  const scale = w / 1920;
  ctx.fillStyle = '#a3abb8';
  ctx.font = `600 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText(`SHOT ${String(shot.id).padStart(2, '0')} / 28 // ${shot.act}`, Math.round(48 * scale), h - barH - Math.round(68 * scale));

  ctx.fillStyle = '#edf0f4';
  ctx.font = `700 ${Math.round(30 * scale)}px Inter, sans-serif`;
  ctx.fillText(shot.title, Math.round(48 * scale), h - barH - Math.round(34 * scale));

  ctx.fillStyle = '#8c95a4';
  ctx.font = `500 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText(shot.subtitle, Math.round(48 * scale), h - barH - Math.round(12 * scale));

  // Bottom EICAS bar
  const eicasStr = `STF-477 V11 TITAN  |  N1 ${physics.n1Pct.toFixed(1)}%  |  N2 ${physics.n2Pct.toFixed(1)}%  |  EGT ${Math.round(physics.egtC)} C  |  THRUST ${physics.thrustKN.toFixed(1)} kN  |  OPR ${physics.opr.toFixed(1)}:1  |  M8 ${physics.m8.toFixed(2)}`;
  ctx.fillStyle = '#d4dce6';
  ctx.font = `600 ${Math.round(17 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText(eicasStr, Math.round(48 * scale), h - Math.round(barH * 0.42));
}

/**
 * Renders a deterministic 1/FPS hardware-accelerated WebCodecs MP4 or WebM video master.
 */
export async function renderWebCodecsMaster(
  cfg: ExportConfig,
  previewCanvas: HTMLCanvasElement,
  cb: ExportProgressCallbacks,
): Promise<void> {
  const probe = await probeWebCodecsSupport(cfg);
  if (!probe.supported) {
    cb.onStatus(probe.label);
    return;
  }

  const startSec = cfg.clip === 'highlight16' ? 40.0 : cfg.clip === 'verify5' ? 44.0 : 0.0;
  const durationSec = cfg.clip === 'highlight16' ? 16.0 : cfg.clip === 'verify5' ? 5.0 : 105.0;
  const totalFrames = Math.max(1, Math.round(durationSec * cfg.fps));
  const dt = 1 / cfg.fps;

  const compCanvas = document.createElement('canvas');
  compCanvas.width = cfg.width;
  compCanvas.height = cfg.height;
  const compCtx = compCanvas.getContext('2d')!;
  const prevCtx = previewCanvas.getContext('2d');

  let encodedBytes = 0;

  let mp4Muxer: Mp4Muxer<Mp4BufferTarget> | null = null;
  let webmMuxer: WebmMuxer<WebmBufferTarget> | null = null;
  let mp4Target: Mp4BufferTarget | null = null;
  let webmTarget: WebmBufferTarget | null = null;

  if (cfg.format === 'mp4') {
    mp4Target = new Mp4BufferTarget();
    mp4Muxer = new Mp4Muxer({
      target: mp4Target,
      video: { codec: probe.muxerCodec === 'av1' ? 'av1' : 'avc', width: cfg.width, height: cfg.height },
      fastStart: 'in-memory',
    });
  } else {
    webmTarget = new WebmBufferTarget();
    webmMuxer = new WebmMuxer({
      target: webmTarget,
      video: { codec: probe.muxerCodec === 'av1' ? 'V_AV1' : 'V_VP9', width: cfg.width, height: cfg.height },
    });
  }

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      encodedBytes += chunk.byteLength;
      if (mp4Muxer) mp4Muxer.addVideoChunk(chunk, meta);
      else if (webmMuxer) webmMuxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      cb.onStatus(`Encoder error: ${err.message}`);
    },
  });

  encoder.configure({
    codec: probe.codecString,
    width: cfg.width,
    height: cfg.height,
    bitrate: cfg.mbps * 1_000_000,
    framerate: cfg.fps,
  });

  const tStart = performance.now();

  try {
    for (let f = 0; f < totalFrames; f++) {
      if (cb.isCancelled()) break;

      const simSec = startSec + f * dt;
      const shot = cb.stepSimulationAt(simSec, dt);
      const srcCanvas = cb.renderToSourceCanvas(cfg.width, cfg.height);

      compCtx.drawImage(srcCanvas, 0, 0, cfg.width, cfg.height);
      if (cfg.burnIn) {
        drawBurnInOverlay(compCtx, cfg.width, cfg.height, shot, cb.getPhysics());
      }

      if (prevCtx && f % Math.max(1, Math.floor(cfg.fps / 15)) === 0) {
        prevCtx.drawImage(compCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
      }

      const vf = new VideoFrame(compCanvas, {
        timestamp: Math.round((f * 1_000_000) / cfg.fps),
        duration: Math.round(1_000_000 / cfg.fps),
      });
      encoder.encode(vf, { keyFrame: f % (cfg.fps * 2) === 0 });
      vf.close();

      while (encoder.encodeQueueSize > 6) {
        await new Promise((r) => setTimeout(r, 8));
      }

      const elapsed = Math.max(0.05, (performance.now() - tStart) / 1000);
      const speedFps = (f + 1) / elapsed;
      const etaSec = (totalFrames - (f + 1)) / Math.max(0.1, speedFps);
      cb.onFrameProgress(f + 1, totalFrames, encodedBytes / (1024 * 1024), speedFps, etaSec, probe.label);

      if (f % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    await encoder.flush();
    encoder.close();

    if (mp4Muxer && mp4Target) {
      mp4Muxer.finalize();
      triggerDownload(
        new Blob([mp4Target.buffer], { type: 'video/mp4' }),
        `STF477_V11_${cfg.width}x${cfg.height}_${cfg.fps}fps.mp4`,
      );
    } else if (webmMuxer && webmTarget) {
      webmMuxer.finalize();
      triggerDownload(
        new Blob([webmTarget.buffer], { type: 'video/webm' }),
        `STF477_V11_${cfg.width}x${cfg.height}_${cfg.fps}fps.webm`,
      );
    }
    cb.onStatus('Hardware Master Video Saved.');
  } finally {
    cb.restoreViewport();
  }
}

/**
 * Captures a crisp 4K/8K PNG still frame directly from the WebGL renderer.
 */
export function exportHighResPng(
  width: number,
  height: number,
  renderToSourceCanvas: (w: number, h: number) => HTMLCanvasElement,
  restoreViewport: () => void,
): void {
  try {
    const src = renderToSourceCanvas(width, height);
    src.toBlob((blob) => {
      if (blob) triggerDownload(blob, `STF477_V11_${width}x${height}.png`);
      restoreViewport();
    }, 'image/png');
  } catch {
    restoreViewport();
  }
}

/**
 * Starts a Live Real-Time MediaRecorder capture merging the WebGL canvas stream + 8-layer Web Audio stream.
 */
export function startLiveAudioVideoCapture(
  canvas: HTMLCanvasElement,
  audioStream: MediaStream | null,
  onStopSaved: () => void,
): { stop: () => void } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const videoStream = canvas.captureStream(60);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  if (audioStream) tracks.push(...audioStream.getAudioTracks());

  const combined = new MediaStream(tracks);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : 'video/webm';

  const rec = new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 24_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  rec.onstop = () => {
    triggerDownload(new Blob(chunks, { type: mimeType }), 'STF477_V11_LiveAudioMaster.webm');
    onStopSaved();
  };
  rec.start(250);
  return {
    stop() {
      if (rec.state !== 'inactive') rec.stop();
    },
  };
}
