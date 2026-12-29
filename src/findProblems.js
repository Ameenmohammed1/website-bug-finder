// PURPOSE: Turns the test results of all pages into a clean list of problems without repeats.
import { cleanUrl } from './crawler.js';
import { BUTTONS } from './pageScripts.js';

// Header and footer are the same on every page, so their problems are reported only once.
export const isShared = (item) => item.place === 'Header / menu' || item.place === 'Footer';

// Name without spaces and commas, so "12 Main Street, Springfield" and "12 Main Street Springfield" are the same.
const simpleName = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || text;

// The same menu link must open the same page everywhere. Most pages decide which link is correct.
function compareMenus(pages) {
  const votes = new Map(); // "place|name" -> Map(link -> number of pages)
  const nameOf = (item) => `${item.place}|${simpleName(item.label)}`;
  const menuLinks = (page) => page.links.filter((l) => isShared(l) && /^https?:/.test(l.url));
  for (const page of pages) {
    for (const vote of new Set(menuLinks(page).map((l) => `${nameOf(l)} ${l.url}`))) {
      const split = vote.lastIndexOf(' ');
      const [name, url] = [vote.slice(0, split), vote.slice(split + 1)];
      if (!votes.has(name)) votes.set(name, new Map());
      votes.get(name).set(url, (votes.get(name).get(url) ?? 0) + 1);
    }
  }
  // The winner must be on at least 3 pages and on 80% of the pages that have this link.
  const correctUrl = (item) => {
    const list = [...(votes.get(nameOf(item)) ?? [])].sort((a, b) => b[1] - a[1]);
    const total = list.reduce((sum, [, count]) => sum + count, 0);
    return list.length && list[0][1] >= 3 && list[0][1] >= total * 0.8 ? list[0] : [];
  };
  const pathOf = (url) => (new URL(url).origin === new URL(pages[0].url).origin ? url.replace(new URL(url).origin, '') : url);

  for (const page of pages) {
    for (const button of page.buttons.filter((b) => b.isHash && isShared(b) && !b.isDropdown)) {
      const [url, count] = correctUrl(button);
      if (!url) continue;
      if (cleanUrl(url) === page.url) {
        [button.result, button.reason] = ['OK', 'Points to the current page'];
      } else {
        button.correctUrl = pathOf(url);
        [button.result, button.reason] = ['FAIL', `Nothing opens here, but on ${count} other pages this link opens ${button.correctUrl}`];
      }
    }
    for (const link of menuLinks(page).filter((l) => l.result === 'OK')) {
      const [url, count] = correctUrl(link);
      if (!url || url === link.url || cleanUrl(link.url) === page.url) continue;
      link.correctUrl = pathOf(url);
      [link.result, link.reason] = ['FAIL', `Opens the wrong page: ${pathOf(link.url)} here, but ${link.correctUrl} on ${count} other pages`];
    }
  }
}

// Finds phone numbers that are the same except for the area code, for example 202-555-0142 and 212-555-0142.
function comparePhones(pages) {
  const phones = pages.flatMap((page) => page.links.filter((l) => /^tel:/i.test(l.href)).map((link) => ({ page, link, digits: link.href.replace(/\D/g, '').slice(-10) })));
  const byEnding = Map.groupBy(phones.filter((p) => p.digits.length === 10), (p) => p.digits.slice(-7));
  for (const same of byEnding.values()) {
    const versions = [...Map.groupBy(same, (p) => p.digits)].map(([digits, list]) => ({ digits, list, count: new Set(list.map((p) => p.page)).size })).sort((a, b) => b.count - a.count);
    for (const { digits, list } of versions.slice(1)) {
      for (const { link } of list) [link.result, link.reason] = ['WARN', `Same number with a different area code: ${digits} here, but ${versions[0].digits} is used on ${versions[0].count === 1 ? '1 page' : `${versions[0].count} pages`}`];
    }
  }
}

// serious = must be fixed, minor = href is only "#", check = a person should look at it.
const levelOf = (item) => (item.isHash && !item.correctUrl ? 'minor' : item.result === 'FAIL' ? 'serious' : 'check');

// Joins the same problem from many pages into one, and remembers every element for the screenshots.
function groupProblems(pages) {
  const groups = new Map();
  for (const result of ['FAIL', 'WARN']) {
    for (const page of pages) {
      const all = [[BUTTONS, page.buttons], ['a[href]', page.links], ['img', page.images]];
      for (const [selector, list] of all) {
        for (const item of list.filter((i) => i.result === result)) {
          const level = levelOf(item);
          const place = item.isHash ? item.place.split(' "')[0] : item.place;
          const isPhone = item.reason.includes('area code'); // icon and number of one phone link are one problem
          const key = [level, isPhone ? '' : simpleName(item.label), place, item.href, level === 'minor' ? '' : item.reason].join('|');
          if (!groups.has(key)) groups.set(key, { ...item, level, pageUrl: page.url, names: [item.label], items: [], foundOn: new Set() });
          const group = groups.get(key);
          group.foundOn.add(page.url);
          if (group.pageUrl !== page.url || group.result !== result) continue;
          group.items.push({ selector, index: item.index });
          if (isPhone) group.names = [item.href.replace('tel:', 'Phone ')];
        }
      }
    }
  }
  return [...groups.values()];
}

// Many "#" links in one section (for example 29 team members) become one problem with all names.
function joinLists(problems) {
  const lists = Map.groupBy(problems, (p) => (p.level === 'minor' && p.foundOn.size === 1 ? `${p.pageUrl}|${p.place}` : p));
  return [...lists.values()].flatMap((list) => {
    if (list.length < 3) return list;
    return [{ ...list[0], names: list.flatMap((p) => p.names), items: list.flatMap((p) => p.items) }];
  });
}

// Main function: serious first, then minor, then the ones to check. Header/footer comes first in each.
export function findProblems(pages) {
  compareMenus(pages);
  comparePhones(pages);
  const order = ['serious', 'minor', 'check'];
  return joinLists(groupProblems(pages)).sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level) || isShared(b) - isShared(a));
}
