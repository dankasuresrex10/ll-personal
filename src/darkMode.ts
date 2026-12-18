function replaceMetaAtEnd(name: string, content: string) {
  for (const existing of document.querySelectorAll(`meta[name="${name}"]`)) {
    existing.remove();
  }
  const meta = document.createElement('meta');
  meta.name = name;
  meta.content = content;
  document.head.appendChild(meta);
}

export function initDarkMode(): void {
  const root = document.documentElement;
  const appRoot = document.getElementById('root');

  root.classList.add('dark');
  root.style.colorScheme = 'dark';
  root.style.setProperty('background-color', '#121212', 'important');
  document.body?.style.setProperty('background-color', '#121212', 'important');
  appRoot?.style.setProperty('background-color', '#121212', 'important');
  replaceMetaAtEnd('color-scheme', 'dark');
  replaceMetaAtEnd('theme-color', '#121212');
}
