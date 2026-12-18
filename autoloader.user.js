// ==UserScript==
// @name         BG1 Autoloader
// @namespace    https://dankasuresrex10.github.io/ll-personal/
// @version      0.3
// @description  Automatically loads the BG1 interface
// @author       Joel Bruick
// @match        https://dankasuresrex10.github.io/ll-personal/start.html
// @match        https://disneyworld.disney.go.com/vas/
// @match        https://disneyworld.disney.go.com/*/vas/
// @match        https://disneyland.disney.go.com/vas/
// @match        https://disneyland.disney.go.com/*/vas/
// @match        https://vqguest-svc-wdw.wdprapps.disney.com/application/v1/guest/getQueues
// @match        https://vqguest-svc.wdprapps.disney.com/application/v1/guest/getQueues
// @grant        none
// ==/UserScript==
'use strict';

const bg1Url = 'https://dankasuresrex10.github.io/ll-personal/';
if (window.location.href === bg1Url + 'start.html') {
  document.body.classList.add('autoload');
} else {
  const dark = localStorage.getItem('bg1.darkMode') === 'true';
  document.open();
  document.write(
    `<!doctype html><html${dark ? ' class="dark" style="background-color:#121212;color-scheme:dark"' : ''}><head>${dark ? '<meta name="color-scheme" content="dark"><meta name="theme-color" content="#121212">' : ''}<link rel=stylesheet href="${bg1Url}bg1.css"></head><body${dark ? ' style="background-color:#121212"' : ''}>`
  );
  const script = document.createElement('script');
  script.type = 'module';
  script.src = bg1Url + 'bg1.js';
  document.head.appendChild(script);
}
