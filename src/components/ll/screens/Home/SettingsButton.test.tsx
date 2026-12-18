import { DARK_MODE_KEY } from '@/darkMode';
import kvdb from '@/kvdb';
import { click, nav, render, see } from '@/testing';

import PartySelector from '../PartySelector';
import SettingsButton from './SettingsButton';

describe('SettingsButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    kvdb.clear();
    document.documentElement.classList.remove('dark');
  });

  it('toggles dark mode and opens Party Selection from the settings menu', () => {
    render(
      <nav.Provider>
        <SettingsButton />
      </nav.Provider>
    );

    click('Settings Menu');
    see('Party Selection');
    see('Log Out');
    click('Dark Mode');

    expect(document.documentElement).toHaveClass('dark');
    expect(kvdb.get(DARK_MODE_KEY)).toBe(true);

    click('Settings Menu');
    click('Light Mode');

    expect(document.documentElement).not.toHaveClass('dark');
    expect(kvdb.get(DARK_MODE_KEY)).toBe(false);

    click('Settings Menu');
    click('Party Selection');
    expect(nav.goTo).toHaveBeenCalledWith(<PartySelector />);
  });
});
