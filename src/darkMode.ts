import kvdb from './kvdb';

export const DARK_MODE_KEY = 'bg1.darkMode';

function replaceMetaAtEnd(name: string, content: string) {
  for (const existing of document.querySelectorAll(`meta[name="${name}"]`)) {
    existing.remove();
  }
  const meta = document.createElement('meta');
  meta.name = name;
  meta.content = content;
  document.head.appendChild(meta);
}

export function isDarkMode(): boolean {
  return Boolean(kvdb.get<boolean>(DARK_MODE_KEY));
}

export function applyDarkMode(enabled: boolean): boolean {
  const root = document.documentElement;
  const appRoot = document.getElementById('root');

  if (enabled) {
    root.classList.add('dark');
    root.style.colorScheme = 'dark';
    root.style.setProperty('background-color', '#121212', 'important');
    document.body?.style.setProperty(
      'background-color',
      '#121212',
      'important'
    );
    appRoot?.style.setProperty('background-color', '#121212', 'important');
    replaceMetaAtEnd('color-scheme', 'dark');
    replaceMetaAtEnd('theme-color', '#121212');
    return true;
  }

  root.classList.remove('dark');
  root.style.colorScheme = 'light';
  root.style.setProperty('background-color', '#fcf6e3', 'important');
  document.body?.style.setProperty('background-color', '#fcf6e3', 'important');
  appRoot?.style.setProperty('background-color', '#fcf6e3', 'important');
  replaceMetaAtEnd('color-scheme', 'light');
  replaceMetaAtEnd('theme-color', '#fcf6e3');
  return false;
}

export function initDarkMode(): boolean {
  return applyDarkMode(isDarkMode());
}

export function setDarkMode(enabled: boolean): boolean {
  kvdb.set<boolean>(DARK_MODE_KEY, enabled);
  return applyDarkMode(enabled);
}
