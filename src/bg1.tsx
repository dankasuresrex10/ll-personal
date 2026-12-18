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

  const styleTags = [
    ...document.querySelectorAll('link[rel="stylesheet"], style'),
  ]
    .map(el => el.outerHTML)
    .join('');

  document.open();
  document.write(
    `<!doctype html>` +
      `<html class="dark" style="background-color:#121212;color-scheme:dark">` +
      `<head>` +
      `<meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">` +
      `<meta name="color-scheme" content="dark">` +
      `<meta name="theme-color" content="#121212">` +
      `<link rel="icon" href="data:,">` +
      styleTags +
      `</head>` +
      `<body style="background-color:#121212">` +
      `<div id="root" style="background-color:#121212"></div>` +
      `</body>` +
      `</html>`
  );
  document.close();

  initDarkMode();
  const rootElem =
    document.getElementById('root') ??
    document.body.appendChild(
      Object.assign(document.createElement('div'), { id: 'root' })
    );
  createRoot(rootElem).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
