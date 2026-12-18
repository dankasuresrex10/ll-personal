import '@/testing';

import {
  DARK_MODE_KEY,
  applyDarkMode,
  initDarkMode,
  setDarkMode,
} from './darkMode';
import kvdb from './kvdb';

describe('darkMode', () => {
  beforeEach(() => {
    kvdb.clear();
    document.head.innerHTML = '';
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
  });

  it('sets theme-color and color-scheme meta tags and replaces stale tags', () => {
    const stale = document.createElement('meta');
    stale.name = 'theme-color';
    stale.content = '#c8102e';
    document.head.appendChild(stale);

    const extra = document.createElement('meta');
    extra.name = 'theme-color';
    extra.content = '#ff0000';
    document.head.appendChild(extra);

    setDarkMode(true);

    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).toHaveStyle({ colorScheme: 'dark' });
    const themeMetas = document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    expect(themeMetas).toHaveLength(1);
    expect(themeMetas[0]!.content).toBe('#1c1c1c');
    expect(
      document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
        ?.content
    ).toBe('dark');

    setDarkMode(false);
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement).toHaveStyle({ colorScheme: 'light' });
    expect(themeMetas[0]!.content).toBe('#fcf6e3');
    expect(
      document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
        ?.content
    ).toBe('light');
  });

  it('initializes from kvdb', () => {
    kvdb.set(DARK_MODE_KEY, true);
    expect(initDarkMode()).toBe(true);
    expect(document.documentElement).toHaveClass('dark');

    applyDarkMode(false);
    expect(document.documentElement).not.toHaveClass('dark');
  });
});
