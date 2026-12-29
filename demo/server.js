// PURPOSE: A small made-up coffee shop website with mistakes added on purpose.
// Start it with "npm run demo", then test http://localhost:4000 with the checker.
import express from 'express';

const PORT = process.env.DEMO_PORT || 4000;
const app = express();

// Header and footer of every page. "links" lets one page have a wrong menu link.
const layout = ({ title, heading, body, links = {} }) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${heading} at Harbor Coffee, a made-up shop used to demo Website Bug Finder."><title>${title}</title>
<link rel="icon" href="data:,">
<style>
  * { box-sizing: border-box } body { margin: 0; font: 17px/1.6 "Segoe UI", Arial, sans-serif; color: #23302b; background: #fff }
  header { display: flex; flex-wrap: wrap; gap: 8px 28px; align-items: center; padding: 18px 6vw; background: #16392f; color: #fff }
  header a { color: #fff; text-decoration: none } header strong { font-size: 21px; margin-right: auto }
  nav ul { display: flex; flex-wrap: wrap; gap: 6px 24px; list-style: none; margin: 0; padding: 0 } nav li { position: relative }
  nav li ul { display: none; position: absolute; top: 100%; left: -14px; min-width: 170px; background: #0f2a22; padding: 8px 14px; z-index: 2 }
  nav li:hover ul { display: block }
  .top { padding: 70px 6vw 60px; background: #e4efe8 } h1 { font-size: 44px; line-height: 1.1; margin: 0 0 12px }
  main { padding: 44px 6vw } .row { display: flex; flex-wrap: wrap; gap: 26px } .row > div { flex: 1 1 210px; border-top: 3px solid #2d7a5f; padding-top: 12px }
  button, .button { display: inline-block; font: inherit; padding: 11px 20px; margin: 8px 8px 0 0; border: 0; border-radius: 5px; background: #2d7a5f; color: #fff; text-decoration: none; cursor: pointer }
  footer { padding: 30px 6vw; background: #f1f4f2 } a { color: #1d644c }
</style></head><body>
<header><strong><a href="/">Harbor Coffee</a></strong><nav><ul>
  <li><a href="/">Home</a></li>
  <li><a href="/menu">Menu</a><ul><li><a href="${links.beans ?? '/beans'}">Coffee beans</a></li><li><a href="${links.brewing ?? '/brewing'}">Brewing guide</a></li></ul></li>
  <li><a href="/team">Team</a></li><li><a href="/contact">Contact</a></li></ul></nav></header>
<section class="top"><h1>${heading}</h1><div>Fresh coffee by the water since 1998.</div></section><main>${body}</main>
<footer>12 Main Street, Springfield. Call <a href="tel:+12025550142">202-555-0142</a> or write to <a href="mailto:hello@example.com">hello@example.com</a></footer>
</body></html>`;

const person = (name, job) => `<div><strong><a href="#">${name}</a></strong><br>${job}</div>`; // MISTAKE: href is only "#"

const pages = {
  '/': { title: 'Harbor Coffee', heading: 'Coffee worth the walk', body: `<h2>Start here</h2><a class="button" href="/menu">See the menu</a>
    <button>Book a table</button><button onclick="document.getElementById('hours').hidden = false">Opening hours</button><p id="hours" hidden>Every day, 7:00 to 18:00</p>` }, // MISTAKE: "Book a table" does nothing
  '/menu': { title: 'Menu', heading: 'Menu', body: `<h2>Today</h2><div class="row"><div><h3>Flat white</h3>Double shot, silky milk.</div><div><h3>Cold brew</h3>Steeped for 18 hours.</div></div>
    <button onclick="window.open('/files/menu-2026.pdf')">Download menu</button>` }, // MISTAKE: this file does not exist
  '/beans': { title: 'Coffee beans', heading: 'Coffee beans', body: '<h2>House blend</h2><img src="/images/house-blend.jpg" alt="House blend bag" width="320" height="200"><p>Chocolate, orange and a long finish.</p>' }, // MISTAKE: image is missing
  '/brewing': { title: 'Coffee beans', heading: 'Brewing guide', links: { beans: '#' }, body: '<h2>Pour over</h2><p>Use 15 g of coffee for 250 ml of water.</p>' }, // MISTAKES: copied title, dead menu link
  '/team': { title: 'Team', heading: 'Team', links: { brewing: '/beans' }, body: `<h2>Who makes your coffee</h2><div class="row">${person('Maya Lind', 'Head roaster')}${person('Tom Okoro', 'Barista')}${person('Ines Falk', 'Baker')}</div>` }, // MISTAKE: wrong menu link
  '/contact': { title: 'Contact', heading: 'Contact', body: '<h2>Say hello</h2><p>Large orders: <a href="tel:+12125550142">212-555-0142</a></p><form><input name="email" type="email" aria-label="Email"><button>Send</button></form>' }, // MISTAKE: wrong area code
};

for (const [path, page] of Object.entries(pages)) app.get(path, (req, res) => res.send(layout(page)));
app.listen(PORT, '127.0.0.1', () => console.log(`Demo website: http://localhost:${PORT}`));
