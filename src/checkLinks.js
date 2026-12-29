// PURPOSE: Checks the href of every link: pages, files, #sections, phone and email.
import { cleanUrl, download } from './crawler.js';

// Some websites block automatic tools with these codes, so the link may still be fine.
const BLOCKED = [401, 403, 405, 429, 999];

// Removes only the #section. The rest of the link must stay exactly as written.
const withoutHash = (url) => url.split('#')[0];

// Changes a status code into a result.
export function fromStatus({ status, error }, isOwnSite) {
  if (status >= 200 && status < 400) return ['OK', `Opens (${status})`];
  if (!isOwnSite && (BLOCKED.includes(status) || status >= 500 || /timeout/i.test(error ?? ''))) return ['WARN', `Check by hand: other website answered ${status || error}`];
  return ['FAIL', status ? `Link is broken (${status})` : `Link does not open (${error})`];
}

// Decides the result of one link.
function testLink(link, page, pages, answers) {
  if (/^tel:/i.test(link.href)) return /^tel:\+?[\d\s().-]{5,}([;,].*)?$/i.test(decodeURI(link.href)) ? ['OK', 'Phone link'] : ['FAIL', 'Phone number is not valid'];
  if (/^mailto:/i.test(link.href)) return /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+/i.test(link.href) ? ['OK', 'Email link'] : ['FAIL', 'Email address is not valid'];
  if (!/^https?:/i.test(link.url)) return ['OK', 'App link (not opened)'];

  const target = pages.find((p) => p.url === cleanUrl(link.url));
  const [result, reason] = fromStatus(target ?? answers.get(withoutHash(link.url)), new URL(link.url).origin === new URL(page.url).origin);
  if (result !== 'OK') return [result, reason];

  // For /about#team, the section "team" must exist on that page.
  const section = decodeURIComponent(new URL(link.url).hash.slice(1));
  if (section && section !== 'top' && !/[/=:]/.test(section) && target?.ids?.length && !target.ids.includes(section)) {
    return ['FAIL', `Section "#${section}" does not exist on the page`];
  }
  return ['OK', reason];
}

// Main function: opens every unique link once, then saves the result on each link.
export async function checkLinks(pages) {
  const known = new Set(pages.map((page) => page.url));
  const all = pages.flatMap((page) => page.links.map((link) => link.url)).filter((url) => /^https?:/i.test(url));
  const others = [...new Set(all.filter((url) => !known.has(cleanUrl(url))).map(withoutHash))];
  const answers = new Map();
  for (let i = 0; i < others.length; i += 10) {
    await Promise.all(others.slice(i, i + 10).map(async (url) => {
      let answer = await download(url, 'HEAD');
      if (answer.status === 0 || answer.status >= 400) answer = await download(url); // some servers do not support HEAD
      answers.set(url, answer);
    }));
  }
  for (const page of pages) {
    for (const link of page.links) {
      try {
        [link.result, link.reason] = testLink(link, page, pages, answers);
      } catch {
        [link.result, link.reason] = ['FAIL', 'Link is not written correctly'];
      }
    }
  }
}
