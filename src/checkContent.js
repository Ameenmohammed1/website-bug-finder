// PURPOSE: Checks page titles, headings, descriptions, search engine access and phone layout.
import { download } from './crawler.js';

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const pathOf = (page) => new URL(page.url).pathname;

// Writes a list of pages in one line. "All pages" is shorter than 23 names.
const inOneLine = (list, total) => (list.length === total && total > 1 ? [`All ${total} pages`] : list.length ? [list.map(pathOf).join(', ')] : []);

// Main function: returns a list like { title: 'Page title is missing', list: ['/about'] }.
export async function checkContent(startUrl, allPages) {
  const pages = allPages.filter((page) => page.status >= 200 && page.status < 400 && !page.error);
  const issues = [];
  const add = (title, list) => list.length && issues.push({ title, list });

  // A title that is the heading of another page was probably copied by mistake.
  add('Page title belongs to another page', pages.flatMap((page) => {
    const owner = page.title && !same(page.title, page.h1) && pages.find((other) => other !== page && other.h1 && same(other.h1, page.title));
    return owner ? [`${pathOf(page)} has the title "${page.title}", which is the heading of ${pathOf(owner)}`] : [];
  }));
  const byTitle = Map.groupBy(pages.filter((page) => page.title), (page) => page.title.trim().toLowerCase());
  add('Same title on more than one page', [...byTitle.values()].filter((list) => list.length > 1).map((list) => `"${list[0].title}": ${list.map(pathOf).join(', ')}`));
  add('Page title is missing', inOneLine(pages.filter((page) => !page.title), pages.length));
  add('Main heading (H1) is missing', inOneLine(pages.filter((page) => !page.h1), pages.length));
  add('Meta description is missing', inOneLine(pages.filter((page) => !page.description.trim()), pages.length));
  add('Page is wider than a phone screen', inOneLine(pages.filter((page) => page.isWide), pages.length));

  // Test websites are often hidden from Google on purpose. It must be changed before going live.
  const robots = await download(new URL('/robots.txt', startUrl).href);
  const blocksAll = robots.status === 200 && /user-agent:\s*\*[^]*?^disallow:\s*\/\s*$/im.test(robots.text);
  add('Hidden from search engines (correct for a test site, change it before going live)', [
    ...(blocksAll ? ['robots.txt blocks the whole website'] : []),
    ...inOneLine(pages.filter((page) => page.noindex), pages.length).map((text) => `noindex: ${text}`),
  ]);
  return issues;
}
