// PURPOSE: Small functions that run INSIDE the web page (in Chrome), not in Node.js.

// Everything that behaves like a button. Links with a real href are checked in checkLinks.js.
export const BUTTONS = [
  'button', '[role="button"]:not(a[href])', 'input[type="button"]', 'input[type="submit"]', 'input[type="image"]',
  'summary', 'select', '[onclick]:not(a[href])', '[onchange]',
  'a:not([href]):not([name]):not([id])', 'a[href=""]', 'a[href="#"]', 'a[href^="javascript:"]',
].join(',');

// Runs before the page loads: remembers click/change events and links opened with window.open.
export function recordEvents() {
  const original = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, ...rest) {
    if (this instanceof Element) (this.__events ??= new Set()).add(type);
    return original.call(this, type, ...rest);
  };
  window.__isVisible = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().width > 0;
  const open = window.open;
  window.open = function (url, ...rest) {
    window.__opened = String(url || '');
    return open.call(window, url, ...rest);
  };
}

// Next.js pages: buttons work only after React has started. Other websites are ready at once.
export function isReady() {
  if (!document.querySelector('script[src*="/_next/"]')) return true;
  return [...document.querySelectorAll('body *')].some((el) => Object.keys(el).some((key) => key.startsWith('__reactProps')));
}

// Scrolls to the bottom once, because many items and images appear only after scrolling.
export async function scrollThrough() {
  const step = innerHeight * 0.8;
  for (let y = 0; y < Math.min(document.body.scrollHeight, 30000); y += step) {
    scrollTo({ top: y, behavior: 'instant' });
    await new Promise((done) => setTimeout(done, 90));
  }
  scrollTo({ top: 0, behavior: 'instant' });
  await new Promise((done) => setTimeout(done, 900));
}

// Reads all links, images, ids and buttons from the page HTML.
export function readPage(selector) {
  const short = (text) => (text ?? '').replace(/\s+/g, ' ').trim().replace(/^(.+) \1$/, '$1').slice(0, 70);

  // Name of the button, as a person would see it.
  const label = (el) => short(el.innerText) || short(el.textContent) || short(el.getAttribute('aria-label')) || short(el.title)
    || short(el.value) || short(el.querySelector('img')?.alt) || short(el.name)
    || `${el.querySelector('img') ? 'Image' : 'Icon'} without text (${short(el.className?.baseVal ?? el.className) || short(el.firstElementChild?.getAttribute('class')) || el.tagName.toLowerCase()})`;

  // Place of the button: Header, Footer, or the heading of its section.
  const place = (el) => {
    if (el.closest('footer, [class*="footer" i]:not(html, body)')) return 'Footer';
    if (el.closest('header, nav, [class*="navbar" i]:not(html, body)')) return 'Header / menu';
    for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
      const heading = box.querySelector('h1,h2,h3,h4');
      if (heading && short(heading.textContent)) return `Section "${short(heading.textContent)}"`;
    }
    return 'Page content';
  };

  // Menus often use href="#" for the page you are already on. That is not a fault.
  const isCurrentPage = (el) => el.matches('.active, [aria-current]') || !!el.closest('li')?.matches('.active')
    || [...document.querySelectorAll('h1')].some((h1) => short(h1.textContent).toLowerCase() === label(el).toLowerCase());

  // Is an action configured? Checks onclick/onchange, JavaScript events, React and data-toggle.
  const hasAction = (el) => {
    const types = el.matches('select, [onchange]') ? ['change', 'input'] : ['click', 'mousedown', 'mouseup', 'pointerdown', 'touchstart'];
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const keys = Object.keys(node);
      const isReactRoot = keys.some((key) => key.startsWith('__reactContainer'));
      if (!isReactRoot && types.some((type) => node[`on${type}`] || node.__events?.has(type))) return true;
      const props = node[keys.find((key) => key.startsWith('__reactProps'))] ?? {};
      if (types.some((type) => Object.keys(props).some((prop) => prop.toLowerCase() === `on${type}` && props[prop]))) return true;
    }
    return el.matches('summary, [data-toggle], [data-bs-toggle], [popovertarget], [commandfor]');
  };

  return {
    title: document.title,
    h1: short(document.querySelector('h1')?.textContent),
    description: document.querySelector('meta[name="description"]')?.content ?? '',
    noindex: /noindex/i.test(document.querySelector('meta[name="robots"]')?.content ?? ''),
    images: [...document.images].map((el, index) => ({ el, index })).filter(({ el }) => el.complete && !el.naturalWidth && el.getAttribute('src'))
      .map(({ el, index }) => ({ index, href: el.getAttribute('src'), label: short(el.alt) || 'Image', place: place(el), result: 'FAIL', reason: 'Image does not load' })),
    ids: [...document.querySelectorAll('[id], a[name]')].flatMap((el) => [el.id, el.getAttribute('name')]).filter(Boolean),
    links: [...document.querySelectorAll('a[href]')].map((el, index) => ({ el, index })).filter(({ el }) => !el.matches(selector))
      .map(({ el, index }) => ({ index, href: el.getAttribute('href'), url: el.href?.baseVal ?? el.href, label: label(el), place: place(el) })),
    buttons: [...document.querySelectorAll(selector)].map((el, index) => ({
      index,
      label: label(el),
      place: place(el),
      tag: `<${el.tagName.toLowerCase()}>`,
      visible: window.__isVisible(el),
      disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
      isFloating: getComputedStyle(el).position === 'fixed', // for example a "back to top" button
      isHash: el.getAttribute('href') === '#',
      isCurrentPage: isCurrentPage(el),
      isField: el.matches('select, input[onchange], textarea'),
      isSubmit: ['submit', 'image'].includes(el.type) && !!el.form,
      inForm: !!el.form,
      isDropdown: el.matches('[aria-haspopup]') || !!el.closest('li')?.querySelector(':scope > ul, :scope > div ul'),
      hasAction: hasAction(el),
    })),
  };
}

// Finds the menu items to hover, from the outside to the inside, to open the menu around a hidden link.
export function menuParents(selector, index) {
  const el = document.querySelectorAll(selector)[index];
  const parents = [];
  for (let li = el.parentElement.closest('li')?.parentElement.closest('li'); li; li = li.parentElement.closest('li')) {
    parents.unshift(li.querySelector('a, button') ?? li);
  }
  return parents;
}

// Starts watching the page. Things that move by themselves (sliders) are remembered and ignored later.
export function startWatching() {
  const isNew = !window.__watch;
  const watch = window.__watch ??= { moving: new Set() };
  Object.assign(watch, { clicked: false, changed: false, url: location.href, scroll: scrollY });
  if (!isNew) return false;
  new MutationObserver((changes) => {
    for (const { target, attributeName } of changes) {
      if (attributeName === 'id') continue; // jQuery changes ids for a moment on every click
      if (!watch.clicked) watch.moving.add(target);
      else if (!watch.moving.has(target)) watch.changed = true;
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  // Stops href="#" from jumping to the top, because that jump is not a real action.
  window.addEventListener('click', (event) => event.target.closest?.('a[href="#"], a[href=""]') && event.preventDefault());
  return true;
}

// After the click: did anything really happen?
export function somethingChanged() {
  const watch = window.__watch;
  return !watch || watch.changed || watch.url !== location.href || Math.abs(scrollY - watch.scroll) > 50;
}
