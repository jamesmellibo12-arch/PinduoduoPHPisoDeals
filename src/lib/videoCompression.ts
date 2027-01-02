import { formatBytes, MAX_VIDEO_BYTES } from './imageCompression';

export const VIDEO_MAX_DIMENSION = 720;
export const VIDEO_TARGET_FPS = 24;
export const VIDEO_TARGET_BPS = 1_100_000;
export const AUDIO_TARGET_BPS = 64_000;

export class VideoCompressionFallbackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VideoCompressionFallbackError';
  }
}

export interface VideoCompressionProgress {
  percent: number;
  label: string;
}

export interface CompressedVideoResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  mimeType: string;
  width: number;
  height: number;
  summary: string;
}

type CapturableVideoElement = HTMLVideoElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

type CapturableCanvasElement = HTMLCanvasElement & {
  captureStream?: (frameRate?: number) => MediaStream;
};

function pickPreferredMimeType(): { mimeType: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;

  const isSupported = (candidate: string): boolean => {
    try {
      return typeof MediaRecorder.isTypeSupported === 'function'
        ? MediaRecorder.isTypeSupported(candidate)
        : false;
    } catch {
      return false;
    }
  };

  if (isSupported('video/mp4')) {
    return { mimeType: 'video/mp4', ext: 'mp4' };
  }
  if (isSupported('video/webm;codecs=vp8,opus')) {
    return { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' };
  }
  if (isSupported('video/webm')) {
    return { mimeType: 'video/webm', ext: 'webm' };
  }
  return null;
}

function makeEven(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function computeScaledDimensions(srcW: number, srcH: number, maxDim = VIDEO_MAX_DIMENSION) {
  let w = srcW || 640;
  let h = srcH || 360;
  if (w > maxDim || h > maxDim) {
    const ratio = Math.min(maxDim / w, maxDim / h);
    w *= ratio;
    h *= ratio;
  }
  return { width: makeEven(w), height: makeEven(h) };
}

/**
 * Compresses a browser video file (> 15 MB) client-side using an offscreen
 * muted `<video>`, scaled `<canvas>` at 24 fps (max longest side 720px, zero crop),
 * and `MediaRecorder` at ~1.1 Mbps video / 64 kbps audio.
 *
 * Throws `VideoCompressionFallbackError` when the browser lacks `captureStream` /
 * `MediaRecorder` support or when the output is unexpectedly larger than the original.
 */
export async function compressVideoFile(
  file: File,
  onProgress?: (progress: VideoCompressionProgress) => void,
): Promise<CompressedVideoResult> {
  if (!file.type.startsWith('video/')) {
    throw new VideoCompressionFallbackError('Please select a valid video file (MP4, WebM, or MOV).');
  }

  const originalSizeLabel = formatBytes(file.size);
  const targetLabel = formatBytes(MAX_VIDEO_BYTES);

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new VideoCompressionFallbackError(
      `Video compression is unavailable here (${originalSizeLabel}). You can try direct upload (if within bucket limit) or paste an https:// MP4 URL.`,
    );
  }

  const testCanvas = document.createElement('canvas') as CapturableCanvasElement;
  if (typeof MediaRecorder === 'undefined' || typeof testCanvas.captureStream !== 'function') {
    throw new VideoCompressionFallbackError(
      `This browser doesn't support automatic video compression (${originalSizeLabel}). You can try direct upload (if within the bucket limit) or paste an https:// MP4 URL.`,
    );
  }

  const pickedMime = pickPreferredMimeType();
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video') as CapturableVideoElement;
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', 'true');
  video.setAttribute('muted', 'true');
  video.preload = 'auto';
  video.src = objectUrl;

  let drawTimer: number | null = null;
  let combinedStream: MediaStream | null = null;
  let sourceStream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;

  const cleanup = () => {
    if (drawTimer !== null) {
      window.clearInterval(drawTimer);
      drawTimer = null;
    }
    try {
      video.pause();
    } catch {
      // ignore
    }
    try {
      combinedStream?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    try {
      sourceStream?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    try {
      video.removeAttribute('src');
      video.load();
    } catch {
      // ignore
    }
    URL.revokeObjectURL(objectUrl);
  };

  try {
    onProgress?.({
      percent: 0,
      label: `Compressing video… 0% (${originalSizeLabel} → target < ${targetLabel})`,
    });

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(
          new VideoCompressionFallbackError(
            `Could not read video metadata (${originalSizeLabel}). Try direct upload (if within the bucket limit) or paste an https:// MP4 URL.`,
          ),
        );
      }, 15_000);

      const handleReady = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      const handleError = () => {
        window.clearTimeout(timeout);
        reject(
          new VideoCompressionFallbackError(
            `This video codec could not be decoded for compression (${originalSizeLabel}). Try direct upload (if within the bucket limit) or paste an https:// MP4 URL.`,
          ),
        );
      };

      if (video.readyState >= 1 && video.videoWidth > 0) {
        handleReady();
        return;
      }
      video.addEventListener('loadedmetadata', handleReady, { once: true });
      video.addEventListener('error', handleError, { once: true });
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const { width, height } = computeScaledDimensions(video.videoWidth, video.videoHeight, VIDEO_MAX_DIMENSION);

    const canvas = document.createElement('canvas') as CapturableCanvasElement;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new VideoCompressionFallbackError(
        `Canvas compression is unavailable (${originalSizeLabel}). Try direct upload or paste an https:// MP4 URL.`,
      );
    }

    const canvasStream = canvas.captureStream?.(VIDEO_TARGET_FPS);
    if (!canvasStream) {
      throw new VideoCompressionFallbackError(
        `This browser doesn't support canvas captureStream (${originalSizeLabel}). Try direct upload or paste an https:// MP4 URL.`,
      );
    }

    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Merge audio tracks from the video element when supported by the browser
    try {
      const captureFn = video.captureStream ?? video.mozCaptureStream;
      if (typeof captureFn === 'function') {
        sourceStream = captureFn.call(video);
        const audioTracks = sourceStream.getAudioTracks();
        if (audioTracks.length > 0) {
          tracks.push(...audioTracks);
        }
      }
    } catch {
      // Proceed cleanly with video-only track if audio capture is blocked
    }

    combinedStream = new MediaStream(tracks);

    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: VIDEO_TARGET_BPS,
      audioBitsPerSecond: AUDIO_TARGET_BPS,
    };
    if (pickedMime) {
      recorderOptions.mimeType = pickedMime.mimeType;
    }

    try {
      recorder = new MediaRecorder(combinedStream, recorderOptions);
    } catch {
      recorder = new MediaRecorder(combinedStream, {
        videoBitsPerSecond: VIDEO_TARGET_BPS,
        audioBitsPerSecond: AUDIO_TARGET_BPS,
      });
    }

    const chunks: BlobPart[] = [];
    const stoppedPromise = new Promise<Blob>((resolve, reject) => {
      if (!recorder) {
        reject(new VideoCompressionFallbackError('MediaRecorder failed to initialize.'));
        return;
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onerror = () => {
        reject(
          new VideoCompressionFallbackError(
            `Video compression failed (${originalSizeLabel}). Try direct upload (if within the bucket limit) or paste an https:// MP4 URL.`,
          ),
        );
      };

      recorder.onstop = () => {
        const finalType =
          recorder?.mimeType || pickedMime?.mimeType || 'video/webm';
        resolve(new Blob(chunks, { type: finalType }));
      };
    });

    // Draw initial frame before playback starts
    ctx.drawImage(video, 0, 0, width, height);

    recorder.start(250);

    const frameIntervalMs = Math.round(1000 / VIDEO_TARGET_FPS);
    let lastReportedPct = -1;

    drawTimer = window.setInterval(() => {
      try {
        ctx.drawImage(video, 0, 0, width, height);
      } catch {
        // ignore transient frame read errors
      }
      if (duration > 0) {
        const pct = Math.min(99, Math.max(1, Math.round((video.currentTime / duration) * 100)));
        if (pct !== lastReportedPct) {
          lastReportedPct = pct;
          onProgress?.({
            percent: pct,
            label: `Compressing video… ${pct}% (${originalSizeLabel} → target < ${targetLabel})`,
          });
        }
      }
    }, frameIntervalMs);

    const playbackFinished = new Promise<void>((resolve) => {
      const onEnd = () => resolve();
      video.addEventListener('ended', onEnd, { once: true });
      video.addEventListener('error', onEnd, { once: true });
    });

    try {
      await video.play();
    } catch {
      throw new VideoCompressionFallbackError(
        `Could not play video in background for compression (${originalSizeLabel}). Try direct upload (if within the bucket limit) or paste an https:// MP4 URL.`,
      );
    }

    await playbackFinished;

    if (drawTimer !== null) {
      window.clearInterval(drawTimer);
      drawTimer = null;
    }

    try {
      ctx.drawImage(video, 0, 0, width, height);
    } catch {
      // ignore final frame error
    }

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }

    const blob = await stoppedPromise;

    if (!blob || blob.size === 0) {
      throw new VideoCompressionFallbackError(
        `Compressed video was empty (${originalSizeLabel}). Try direct upload (if within the bucket limit) or paste an https:// MP4 URL.`,
      );
    }

    if (blob.size >= file.size) {
      throw new VideoCompressionFallbackError(
        `Compressed output (${formatBytes(blob.size)}) was not smaller than the original (${originalSizeLabel}). You can try direct upload (if within the bucket limit) or paste an https:// MP4 URL.`,
      );
    }

    const isMp4 = blob.type.toLowerCase().includes('mp4');
    const ext = isMp4 ? 'mp4' : 'webm';
    const cleanBase =
      file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'compressed_video';
    const outMime = isMp4 ? 'video/mp4' : 'video/webm';
    const outFile = new File([blob], `${cleanBase}_${Date.now()}.${ext}`, { type: outMime });

    onProgress?.({
      percent: 100,
      label: `Compressed: ${originalSizeLabel} → ${formatBytes(outFile.size)}`,
    });

    return {
      file: outFile,
      originalBytes: file.size,
      compressedBytes: outFile.size,
      mimeType: outMime,
      width,
      height,
      summary: `Compressed: ${originalSizeLabel} → ${formatBytes(outFile.size)}`,
    };
  } finally {
    cleanup();
  }
}
