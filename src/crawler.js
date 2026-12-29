// PURPOSE: Finds every page of the website and stores it once in an array.

export const MAX_PAGES = 300; // safety limit for very large websites
const NOT_A_PAGE = /\.(pdf|jpe?g|png|gif|svg|webp|avif|ico|mp4|webm|mp3|zip|docx?|xlsx?|pptx?|css|js|json|xml|txt)$/i;

// Makes one standard form of a link, so /about, /about/ and /about#team count as the same page.
export function cleanUrl(href, base) {
  try {
    const url = new URL(href, base);
    url.hash = '';
    if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '');
    return url.href;
  } catch {
    return null;
  }
}

// Adds a link to the array only if it is a new page of the same website.
export function addPage(pages, href, base) {
  const url = cleanUrl(href, base);
  if (!url || pages.length >= MAX_PAGES) return;
  const { origin, pathname } = new URL(url);
  if (origin !== new URL(pages[0]?.url ?? base).origin || NOT_A_PAGE.test(pathname)) return;
  if (!pages.some((page) => page.url === url)) pages.push({ url });
}

// Downloads a link. Returns the status code, load time and text.
export async function download(url, method = 'GET') {
  const start = Date.now();
  try {
    const res = await fetch(url, { method, signal: AbortSignal.timeout(20000) });
    const isText = /text|xml/.test(res.headers.get('content-type') ?? '');
    const text = method === 'GET' && isText ? await res.text() : '';
    if (!isText) await res.body?.cancel();
    return { status: res.status, ms: Date.now() - start, text, finalUrl: res.url };
  } catch (error) {
    return { status: 0, ms: Date.now() - start, text: '', error: error.cause?.code ?? error.message };
  }
}

// Reads the sitemap. A sitemap can also point to other sitemaps.
async function readSitemap(url, seen = new Set()) {
  if (seen.has(url) || seen.size > 50) return [];
  seen.add(url);
  const { status, text } = await download(url);
  if (status !== 200) return [];
  const links = [...text.matchAll(/<loc>\s*(.*?)\s*<\/loc>/g)].map((m) => m[1].replaceAll('&amp;', '&'));
  if (!text.includes('<sitemapindex')) return links;
  return (await Promise.all(links.map((link) => readSitemap(link, seen)))).flat();
}

// Main function: sitemap + links inside every page = full page array with status.
export async function collectPages(startUrl) {
  const pages = [];
  addPage(pages, startUrl, startUrl);
  if (!pages.length) throw new Error('This link is not a web page');
  for (const link of await readSitemap(new URL('/sitemap.xml', startUrl).href)) addPage(pages, link, startUrl);

  // Visit 8 pages at a time. New links are added to the end of the same array.
  for (let i = 0; i < pages.length; i += 8) {
    await Promise.all(pages.slice(i, i + 8).map(async (page) => {
      const { status, ms, text, error, finalUrl } = await download(page.url);
      Object.assign(page, { status, ms, error });
      if (finalUrl && new URL(finalUrl).origin !== new URL(startUrl).origin) return; // moved to another website
      for (const [, , href] of text.matchAll(/<a\s[^>]*?href=(["'])(.*?)\1/gi)) {
        addPage(pages, href.replaceAll('&amp;', '&'), finalUrl ?? page.url);
      }
    }));
  }
  return pages;
}
