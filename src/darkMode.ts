import kvdb from './kvdb';

export const DARK_MODE_KEY = 'bg1.darkMode';

function upsertMeta(name: string, content: string) {
  const existing = [
    ...document.querySelectorAll<HTMLMetaElement>(`meta[name="${name}"]`),
  ];
  const meta = existing[0] ?? document.createElement('meta');
  for (const extra of existing.slice(1)) extra.remove();
  meta.name = name;
  meta.content = content;
  if (!meta.parentNode) document.head.appendChild(meta);
}

export function isDarkMode(): boolean {
  return Boolean(kvdb.get<boolean>(DARK_MODE_KEY));
}

export function applyDarkMode(enabled: boolean): boolean {
  document.documentElement.classList.toggle('dark', enabled);
  document.documentElement.style.colorScheme = enabled ? 'dark' : 'light';
  upsertMeta('color-scheme', enabled ? 'dark' : 'light');
  upsertMeta('theme-color', enabled ? '#1c1c1c' : '#fcf6e3');
  return enabled;
}

export function initDarkMode(): boolean {
  return applyDarkMode(isDarkMode());
}

export function setDarkMode(enabled: boolean): boolean {
  kvdb.set<boolean>(DARK_MODE_KEY, enabled);
  return applyDarkMode(enabled);
}
