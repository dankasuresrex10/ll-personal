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
  const bg = enabled ? '#121212' : '#fcf6e3';
  const root = document.documentElement;
  root.classList.toggle('dark', enabled);
  root.style.colorScheme = enabled ? 'dark' : 'light';
  root.style.setProperty('background-color', bg, 'important');
  if (document.body) {
    document.body.style.setProperty('background-color', bg, 'important');
  }
  const appRoot = document.getElementById('root');
  if (appRoot) {
    appRoot.style.setProperty('background-color', bg, 'important');
  }
  replaceMetaAtEnd('color-scheme', enabled ? 'dark' : 'light');
  replaceMetaAtEnd('theme-color', bg);
  return enabled;
}

export function initDarkMode(): boolean {
  return applyDarkMode(isDarkMode());
}

export function setDarkMode(enabled: boolean): boolean {
  kvdb.set<boolean>(DARK_MODE_KEY, enabled);
  return applyDarkMode(enabled);
}
