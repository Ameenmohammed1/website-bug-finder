// PURPOSE: Starts the local website and runs the full check when a link is entered.
import os from 'node:os';
import express from 'express';
import { collectPages } from './src/crawler.js';
import { openBrowser, checkPage } from './src/checkPage.js';
import { checkLinks } from './src/checkLinks.js';
import { addPhotos } from './src/photos.js';
import { findProblems } from './src/findProblems.js';
import { checkContent } from './src/checkContent.js';
import { createReport } from './src/report.js';

const PORT = process.env.PORT || 3000;
// How many Chrome browsers work at the same time: half of the CPU cores, between 2 and 6.
const BROWSERS = Math.max(2, Math.min(6, Math.floor(os.cpus().length / 2)));
const app = express();
app.use(express.static('public'));
app.use('/reports', express.static('reports'));

// Runs every step in order. "log" sends progress text to the front end.
async function runCheck(startUrl, log) {
  log('Collecting pages from the sitemap, header, footer and content...');
  const pages = await collectPages(startUrl); // array without duplicates
  log(`${pages.length} unique pages found`);

  const browsers = [];
  try {
    const sharedButtons = new Map(); // header/footer buttons are clicked only once
    let next = 0;
    // Each browser takes the next page from the array until none are left.
    // The array can grow here when a browser finds extra pages.
    const work = async (driver, limit = Infinity) => {
      while (next < Math.min(pages.length, limit)) {
        const page = pages[next++];
        log(`Checking page ${next} of ${pages.length}: ${page.url}`);
        await checkPage(driver, page, pages, sharedButtons);
      }
    };
    browsers.push(await openBrowser());
    await work(browsers[0], 1); // first page alone, so the header/footer results are ready for the others
    while (browsers.length < Math.min(BROWSERS, pages.length)) browsers.push(await openBrowser());
    await Promise.all(browsers.map((driver) => work(driver)));

    log('Checking all links...');
    await checkLinks(pages);
    const problems = findProblems(pages);
    log(`Taking screenshots of ${problems.length} problems...`);
    await addPhotos(browsers, problems);
    log('Creating the PDF report...');
    return await createReport(browsers[0], startUrl, pages, problems, await checkContent(startUrl, pages));
  } finally {
    await Promise.all(browsers.map((driver) => driver.quit()));
  }
}

// The front end calls this address. Progress is streamed back live.
app.get('/check', async (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
  try {
    const url = new URL(req.query.url);
    if (!/^https?:$/.test(url.protocol)) throw new Error('Enter a link that starts with http or https');
    const result = await runCheck(url.href, (message) => send({ message }));
    send({ done: true, ...result });
  } catch (error) {
    console.error(error);
    send({ error: error.message });
  }
  res.end();
});

// 127.0.0.1 = only this computer can open the tool.
app.listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}`));
