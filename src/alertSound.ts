export const ALERT_CHIME_MP3_URL =
  'https://dankasuresrex10.github.io/ll-personal/alert-chime.mp3';

function encodeWav(samples: Float32Array, sampleRate = 22050): string {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

let silentWavUrl: string | undefined;
let chimeWavUrl: string | undefined;

function getSilentWavUrl(): string {
  if (!silentWavUrl) {
    silentWavUrl = encodeWav(new Float32Array(256));
  }
  return silentWavUrl;
}

function getChimeWavUrl(): string {
  if (!chimeWavUrl) {
    const sampleRate = 22050;
    const totalSamples = Math.floor(sampleRate * 0.45);
    const samples = new Float32Array(totalSamples);
    const split = Math.floor(sampleRate * 0.16);
    for (let i = 0; i < totalSamples; i++) {
      const freq = i < split ? 880 : 1174.66; // A5 -> D6 chime
      const localT = (i < split ? i : i - split) / sampleRate;
      const env = Math.exp(-localT * 7) * 0.6;
      samples[i] = Math.sin(2 * Math.PI * freq * (i / sampleRate)) * env;
    }
    chimeWavUrl = encodeWav(samples, sampleRate);
  }
  return chimeWavUrl;
}

function getAudioContextClass(): typeof AudioContext | undefined {
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  );
}

export interface AlertSoundPlayer {
  unlock: () => void;
  play: () => Promise<void>;
  dispose: () => void;
}

export function createAlertSoundPlayer(): AlertSoundPlayer {
  let ctx: AudioContext | null = null;
  let audioElem: HTMLAudioElement | null = null;

  const ensureAudioElem = () => {
    if (!audioElem && typeof Audio !== 'undefined') {
      audioElem = new Audio();
      audioElem.preload = 'auto';
      audioElem.setAttribute('playsinline', '');
    }
    return audioElem;
  };

  const unlock = () => {
    // 1. Unlock HTMLAudioElement synchronously with silent WAV on media channel
    try {
      const elem = ensureAudioElem();
      if (elem) {
        const silent = getSilentWavUrl();
        elem.src = silent;
        elem.volume = 0.01;
        const p = elem.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (elem.src === silent) {
              elem.pause();
              elem.src = ALERT_CHIME_MP3_URL;
              elem.volume = 1;
              elem.load();
            }
          }).catch(() => {});
        }
      }
    } catch {
      // Ignore if Audio element is unsupported
    }

    // 2. Unlock Web Audio AudioContext with a 1-sample silent buffer inside the tap gesture
    try {
      const AudioCtx = getAudioContextClass();
      if (!AudioCtx) return;
      ctx ??= new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore audio errors if blocked by browser
    }
  };

  const playHtmlAudio = async (src: string): Promise<boolean> => {
    try {
      const elem = ensureAudioElem();
      if (!elem) return false;
      if (elem.src !== src) elem.src = src;
      elem.volume = 1;
      try {
        elem.currentTime = 0;
      } catch {
        // Ignore if metadata is not loaded yet
      }
      const p = elem.play();
      if (p && typeof p.then === 'function') {
        await p;
        return true;
      }
    } catch {
      // Caller handles fallback
    }
    return false;
  };

  const playWebAudio = async () => {
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return;
    ctx ??= new AudioCtx();
    if (ctx.state !== 'running') {
      await ctx.resume();
    }
    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, dur: number) => {
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.35, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur);
    };
    playTone(880, 0, 0.16);
    playTone(1174.66, 0.15, 0.3);
  };

  const play = async () => {
    if (await playHtmlAudio(ALERT_CHIME_MP3_URL)) return;
    if (await playHtmlAudio(getChimeWavUrl())) return;

    try {
      await playWebAudio();
    } catch {
      // Ignore audio errors if blocked by browser
    }
  };

  const dispose = () => {
    if (audioElem) {
      try {
        audioElem.pause();
        audioElem.src = '';
      } catch {
        // Ignore cleanup errors
      }
      audioElem = null;
    }
    ctx?.close().catch(() => {});
    ctx = null;
  };

  return { unlock, play, dispose };
}
