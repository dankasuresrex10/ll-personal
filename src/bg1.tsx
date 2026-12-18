import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './components/App';
import { initDarkMode } from './darkMode';

main();

function main() {
  if (!document.body) {
    setTimeout(main, 100);
    return;
  }

  document.close();
  addViewportMeta();
  addBlankFavicon();
  const rootElem = createAppRootElem();
  initDarkMode();
  createRoot(rootElem).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

function addViewportMeta() {
  const meta = document.createElement('meta');
  meta.name = 'viewport';
  meta.content =
    'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover';
  document.head.appendChild(meta);
}

function addBlankFavicon() {
  const link = document.createElement('link');
  link.rel = 'icon';
  link.href = 'data:,';
  document.head.appendChild(link);
}

function createAppRootElem() {
  const div = document.createElement('div');
  div.id = 'root';
  return document.body.appendChild(div);
}
