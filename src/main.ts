import './fonts.css';
import './styles/base.css';
import './styles/runway.css';
import './styles/responsive.css';

import { stylingBag } from './lib/bag';
import { registerRunwayElement } from './lib/runway-element';

stylingBag.init();
registerRunwayElement();

document.querySelectorAll<HTMLAnchorElement>('[data-nav-look]').forEach((link) => {
  link.addEventListener('click', (event) => {
    const idx = Number(link.dataset.navLook);
    if (Number.isNaN(idx)) return;
    event.preventDefault();
    const tick = document.querySelector<HTMLButtonElement>(`[data-rw-tick="${idx}"]`);
    tick?.click();
  });
});

document.querySelector<HTMLAnchorElement>('.site-header .brand')?.addEventListener('click', (event) => {
  event.preventDefault();
  document.querySelector<HTMLButtonElement>('[data-rw-tick="0"]')?.click();
});

document.querySelector<HTMLAnchorElement>('.site-header nav a[aria-current="page"]')?.addEventListener('click', (event) => {
  event.preventDefault();
  const rw = document.querySelector('runway-section') as (HTMLElement & { closeOverlays?: () => void }) | null;
  rw?.closeOverlays?.();
});

