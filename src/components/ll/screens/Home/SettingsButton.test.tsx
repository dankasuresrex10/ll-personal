import { DARK_MODE_KEY } from '@/darkMode';
import kvdb from '@/kvdb';
import { act, click, nav, render, see } from '@/testing';

import SettingsButton from './SettingsButton';

describe('SettingsButton', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    kvdb.clear();
    document.documentElement.classList.remove('dark');
  });

  it('toggles dark mode from the settings menu', async () => {
    render(
      <nav.Provider>
        <SettingsButton />
      </nav.Provider>
    );

    click('Settings Menu');
    see('Party Selection');
    see('Log Out');
    click('Dark Mode');
    await act(async () => {
      jest.advanceTimersByTime(50);
    });

    expect(document.documentElement).toHaveClass('dark');
    expect(kvdb.get(DARK_MODE_KEY)).toBe(true);

    click('Settings Menu');
    click('Light Mode');
    await act(async () => {
      jest.advanceTimersByTime(50);
    });

    expect(document.documentElement).not.toHaveClass('dark');
    expect(kvdb.get(DARK_MODE_KEY)).toBe(false);
  });
});
