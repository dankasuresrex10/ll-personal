import kvdb from './kvdb';

export const DARK_MODE_KEY = 'bg1.darkMode';

export function isDarkMode(): boolean {
  return Boolean(kvdb.get<boolean>(DARK_MODE_KEY));
}

export function applyDarkMode(enabled: boolean): boolean {
  document.documentElement.classList.toggle('dark', enabled);
  return enabled;
}

export function initDarkMode(): boolean {
  return applyDarkMode(isDarkMode());
}

export function setDarkMode(enabled: boolean): boolean {
  kvdb.set<boolean>(DARK_MODE_KEY, enabled);
  return applyDarkMode(enabled);
}
