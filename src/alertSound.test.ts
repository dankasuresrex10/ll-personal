import {
  ALERT_CHIME_MP3_URL,
  MP3_PLAY_TIMEOUT_MS,
  createAlertSoundPlayer,
} from './alertSound';

describe('createAlertSoundPlayer', () => {
  const origAudio = globalThis.Audio;
  const origAudioContext = window.AudioContext;
  const origFetch = globalThis.fetch;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  afterEach(() => {
    globalThis.Audio = origAudio;
    window.AudioContext = origAudioContext;
    globalThis.fetch = origFetch;
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function mockAudio(playImpl: jest.Mock) {
    const pause = jest.fn();
    const load = jest.fn();
    const setAttribute = jest.fn();
    const fakeAudio = {
      preload: '',
      src: '',
      volume: 1,
      currentTime: 0,
      play: playImpl,
      pause,
      load,
      setAttribute,
    };
    globalThis.Audio = jest.fn(() => fakeAudio as unknown as HTMLAudioElement);
    return { fakeAudio, pause, load };
  }

  it('unlocks synchronously with silent WAV and plays custom MagicBand MP3 first', async () => {
    const play = jest.fn().mockResolvedValue(undefined);
    const { fakeAudio, pause, load } = mockAudio(play);

    const player = createAlertSoundPlayer();
    player.unlock();
    expect(play).toHaveBeenCalledTimes(1);
    expect(fakeAudio.src.startsWith('data:audio/wav;base64,')).toBe(true);

    // After unlock promise resolves, MP3 is preloaded
    await Promise.resolve();
    expect(fakeAudio.src).toBe(ALERT_CHIME_MP3_URL);
    expect(load).toHaveBeenCalledTimes(1);

    await player.play();
    expect(play).toHaveBeenCalledTimes(2);
    expect(fakeAudio.src).toBe(ALERT_CHIME_MP3_URL);
    expect(fakeAudio.volume).toBe(1);

    player.dispose();
    expect(pause).toHaveBeenCalled();
  });

  it('falls back to two-tone WAV chime if custom MP3 playback fails', async () => {
    const playedSrcs: string[] = [];
    const play = jest.fn().mockImplementation(function (this: { src: string }) {
      playedSrcs.push(this.src);
      if (this.src === ALERT_CHIME_MP3_URL) {
        return Promise.reject(new Error('MP3 failed to load'));
      }
      return Promise.resolve();
    });
    const { fakeAudio } = mockAudio(play);

    const player = createAlertSoundPlayer();
    await player.play();

    expect(playedSrcs[0]).toBe(ALERT_CHIME_MP3_URL);
    expect(playedSrcs[1]?.startsWith('data:audio/wav;base64,')).toBe(true);
    expect(fakeAudio.src.startsWith('data:audio/wav;base64,')).toBe(true);
  });

  it('falls back to Web Audio oscillator chime if HTMLAudio fails completely', async () => {
    const play = jest.fn().mockRejectedValue(new Error('Audio blocked'));
    mockAudio(play);

    const start = jest.fn();
    const stop = jest.fn();
    const osc = {
      type: 'sine',
      frequency: { setValueAtTime: jest.fn() },
      connect: jest.fn(),
      disconnect: jest.fn(),
      start,
      stop,
      onended: null as null | (() => void),
    };
    const gain = {
      gain: {
        setValueAtTime: jest.fn(),
        exponentialRampToValueAtTime: jest.fn(),
      },
      connect: jest.fn(),
      disconnect: jest.fn(),
    };
    const fakeCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
      createOscillator: jest.fn(() => osc),
      createGain: jest.fn(() => gain),
      createBuffer: jest.fn(),
      createBufferSource: jest.fn(),
    };
    window.AudioContext = jest.fn(
      () => fakeCtx as unknown as AudioContext
    ) as unknown as typeof AudioContext;

    const player = createAlertSoundPlayer();
    await player.play();

    expect(play).toHaveBeenCalledTimes(2); // MP3 attempt + WAV attempt
    expect(fakeCtx.createOscillator).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledTimes(2);
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('falls back quickly to two-tone WAV chime if MP3 load/play stalls', async () => {
    jest.useFakeTimers();
    const playedSrcs: string[] = [];
    const play = jest.fn().mockImplementation(function (this: { src: string }) {
      playedSrcs.push(this.src);
      if (this.src === ALERT_CHIME_MP3_URL) {
        return new Promise(() => {}); // Stalled network load
      }
      return Promise.resolve();
    });
    const { pause } = mockAudio(play);

    const player = createAlertSoundPlayer();
    const playPromise = player.play();

    await jest.advanceTimersByTimeAsync(MP3_PLAY_TIMEOUT_MS);
    await playPromise;

    expect(playedSrcs[0]).toBe(ALERT_CHIME_MP3_URL);
    expect(playedSrcs[1]?.startsWith('data:audio/wav;base64,')).toBe(true);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it('plays cached Blob URL when MP3 preload succeeds during unlock', async () => {
    const fakeBlob = new Blob(['mp3'], { type: 'audio/mpeg' });
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: jest.fn().mockResolvedValue(fakeBlob),
    }) as unknown as typeof fetch;
    URL.createObjectURL = jest.fn(() => 'blob:mock-chime');
    URL.revokeObjectURL = jest.fn();

    const play = jest.fn().mockResolvedValue(undefined);
    const { fakeAudio } = mockAudio(play);

    const player = createAlertSoundPlayer();
    player.unlock();
    await new Promise(resolve => setTimeout(resolve, 0));

    await player.play();
    expect(fakeAudio.src).toBe('blob:mock-chime');

    player.dispose();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-chime');
  });

  it('aborts in-flight MP3 preload on dispose without creating an orphan Blob URL', async () => {
    const fakeBlob = new Blob(['mp3'], { type: 'audio/mpeg' });
    let resolveFetch!: (res: {
      ok: boolean;
      blob: () => Promise<Blob>;
    }) => void;
    let passedSignal: AbortSignal | undefined;
    globalThis.fetch = jest.fn(
      (_url: RequestInfo | URL, init?: RequestInit) => {
        passedSignal = init?.signal ?? undefined;
        return new Promise(resolve => {
          resolveFetch = resolve;
        });
      }
    ) as unknown as typeof fetch;
    URL.createObjectURL = jest.fn(() => 'blob:orphan');

    mockAudio(jest.fn().mockResolvedValue(undefined));
    const player = createAlertSoundPlayer();
    player.unlock();
    expect(passedSignal?.aborted).toBe(false);

    player.dispose();
    expect(passedSignal?.aborted).toBe(true);

    resolveFetch({ ok: true, blob: jest.fn().mockResolvedValue(fakeBlob) });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
