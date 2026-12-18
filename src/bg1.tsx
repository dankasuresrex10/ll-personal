import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './components/App';
import { initDarkMode, isDarkMode } from './darkMode';

main();

function main() {
  if (!document.body) {
    setTimeout(main, 100);
    return;
  }

  const dark = isDarkMode();
  const styleTags = [
    ...document.querySelectorAll('link[rel="stylesheet"], style'),
  ]
    .map(el => el.outerHTML)
    .join('');

  document.open();
  document.write(
    `<!doctype html>` +
      `<html${
        dark
          ? ' class="dark" style="background-color:#121212;color-scheme:dark"'
          : ' style="background-color:#fcf6e3;color-scheme:light"'
      }>` +
      `<head>` +
      `<meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">` +
      `<meta name="color-scheme" content="${dark ? 'dark' : 'light'}">` +
      `<meta name="theme-color" content="${dark ? '#121212' : '#fcf6e3'}">` +
      `<link rel="icon" href="data:,">` +
      styleTags +
      `</head>` +
      `<body${dark ? ' style="background-color:#121212"' : ' style="background-color:#fcf6e3"'}>` +
      `<div id="root"${dark ? ' style="background-color:#121212"' : ''}></div>` +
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
