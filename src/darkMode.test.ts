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
    document.body.innerHTML = '<div id="root"></div>';
    document.documentElement.classList.remove('dark');
    document.documentElement.style.cssText = '';
    document.body.style.cssText = '';
  });

  it('sets #121212 background and appends theme-color without media to end of head', () => {
    const stale = document.createElement('meta');
    stale.name = 'theme-color';
    stale.media = '(prefers-color-scheme: light)';
    stale.content = '#c8102e';
    document.head.appendChild(stale);

    const otherHeadChild = document.createElement('link');
    otherHeadChild.rel = 'stylesheet';
    document.head.appendChild(otherHeadChild);

    const extra = document.createElement('meta');
    extra.name = 'theme-color';
    extra.content = '#ff0000';
    document.head.appendChild(extra);

    setDarkMode(true);

    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).toHaveStyle({
      colorScheme: 'dark',
      backgroundColor: '#121212',
    });
    expect(document.body).toHaveStyle({ backgroundColor: '#121212' });
    expect(document.getElementById('root')).toHaveStyle({
      backgroundColor: '#121212',
    });

    const themeMetas = document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    expect(themeMetas).toHaveLength(1);
    expect(themeMetas[0]!.content).toBe('#121212');
    expect(themeMetas[0]!).not.toHaveAttribute('media');
    expect(document.head.lastElementChild).toBe(themeMetas[0]);
    expect(
      document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
        ?.content
    ).toBe('dark');

    setDarkMode(false);
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement).toHaveStyle({
      colorScheme: 'light',
      backgroundColor: '#fcf6e3',
    });
    const lightThemeMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    expect(lightThemeMeta?.content).toBe('#fcf6e3');
    expect(document.head.lastElementChild).toBe(lightThemeMeta);
  });

  it('initializes from kvdb', () => {
    kvdb.set(DARK_MODE_KEY, true);
    expect(initDarkMode()).toBe(true);
    expect(document.documentElement).toHaveClass('dark');

    applyDarkMode(false);
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('never writes #fcf6e3 when applyDarkMode(true) is called', () => {
    const spy = jest.spyOn(CSSStyleDeclaration.prototype, 'setProperty');
    applyDarkMode(true);
    const values = spy.mock.calls.map(([, val]) => val?.toLowerCase());
    expect(values).not.toContain('#fcf6e3');
    expect(values).toContain('#121212');
    spy.mockRestore();
  });
});
