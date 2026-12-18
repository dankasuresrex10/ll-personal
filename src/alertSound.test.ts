import { createAlertSoundPlayer } from './alertSound';

describe('createAlertSoundPlayer', () => {
  const origAudio = globalThis.Audio;

  afterEach(() => {
    globalThis.Audio = origAudio;
    jest.restoreAllMocks();
  });

  it('unlocks and plays HTMLAudio WAV chime when available', async () => {
    const play = jest.fn().mockResolvedValue(undefined);
    const pause = jest.fn();
    const load = jest.fn();
    const setAttribute = jest.fn();
    const fakeAudio = {
      preload: '',
      src: '',
      volume: 1,
      currentTime: 0,
      play,
      pause,
      load,
      setAttribute,
    };
    globalThis.Audio = jest.fn(() => fakeAudio as unknown as HTMLAudioElement);

    const player = createAlertSoundPlayer();
    player.unlock();
    expect(play).toHaveBeenCalledTimes(1);
    expect(fakeAudio.src.startsWith('data:audio/wav;base64,')).toBe(true);

    await player.play();
    expect(play).toHaveBeenCalledTimes(2);
    expect(fakeAudio.volume).toBe(1);

    player.dispose();
    expect(pause).toHaveBeenCalled();
  });
});
