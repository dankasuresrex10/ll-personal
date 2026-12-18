import { click, nav, render, see } from '@/testing';

import PartySelector from '../PartySelector';
import SettingsButton from './SettingsButton';

describe('SettingsButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens Party Selection and Log Out from the settings menu without dark mode toggle', () => {
    render(
      <nav.Provider>
        <SettingsButton />
      </nav.Provider>
    );

    click('Settings Menu');
    see('Party Selection');
    see('Log Out');
    see.no('Dark Mode');
    see.no('Light Mode');

    click('Party Selection');
    expect(nav.goTo).toHaveBeenCalledWith(<PartySelector />);
  });
});
