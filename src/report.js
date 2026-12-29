// PURPOSE: Turns the results into a short PDF report.
import { writeFile, rm, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MAX_PAGES } from './crawler.js';
import { isShared } from './findProblems.js';

// Makes website text safe to show inside our HTML.
const safe = (text) => String(text ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pageOk = (page) => page.status >= 200 && page.status < 400 && !page.error;
const pathOf = (url) => new URL(url).pathname + new URL(url).search;

// A short suggestion for the developer.
function howToFix({ reason, isHash, correctUrl }) {
  if (correctUrl) return `Use href="${safe(correctUrl)}", as on the other pages.`;
  if (isHash) return 'Add the correct link. If it should not be clickable, remove the link and keep the text or image.';
  if (/area code/.test(reason)) return 'Confirm which number is correct with the client.';
  if (/empty tab/.test(reason)) return 'Add the missing link or file to this button.';
  if (/broken|does not open/i.test(reason)) return 'Check the spelling of the address, or upload the missing page or file.';
  if (/Image/.test(reason)) return 'Correct the image address, or upload the image again.';
  if (/Section "#/.test(reason)) return 'Add an element with this id to the page, or correct the link.';
  if (/does nothing/.test(reason)) return 'Add a link or a click action to this button.';
  if (/not valid|not written/.test(reason)) return 'Correct the value in href.';
  return 'Open the page and test it by hand.';
}

// Tells on which pages the problem is.
function pageList(problem, total) {
  const found = [...problem.foundOn];
  if (isShared(problem) && found.length > 6) return found.length >= total ? 'Header/footer of the whole website' : `Header/footer of ${found.length} pages`;
  return found.map((url) => `<a href="${safe(url)}">${safe(pathOf(url))}</a>`).join(', ');
}

// Builds one problem: details on top, screenshots below.
function problemCard(problem, number, total) {
  const { names, photos = [] } = problem;
  let note = names.length > 1 ? 'Each red box is one of these items.' : 'The red box shows where to click.';
  if (problem.onPhone) note = `Phone view. ${note}`;
  if (problem.isHidden) note = 'This item could not be made visible. The red box shows the area that contains it.';
  return `<section class="card ${photos.length > 1 ? 'long' : ''}"><div class="info"><h3><span class="num ${problem.level}">${number}</span>${safe(names.length > 1 ? `${names.length} similar items` : names[0])}</h3>
    <dl><dt>Page</dt><dd>${pageList(problem, total)}</dd><dt>Position</dt><dd>${safe(problem.place)}${problem.foundOn.size > 1 && !isShared(problem) ? ' (same place on the other pages)' : ''}</dd>
    <dt>Problem</dt><dd>${safe(problem.reason)}</dd>
    ${names.length > 1 ? `<dt>Items</dt><dd>${safe(names.join(', '))}</dd>` : ''}
    <dt>Code</dt><dd><code>${safe(problem.href ?? (problem.isHash ? '<a href="#">' : problem.tag))}</code></dd>
    <dt>How to fix</dt><dd>${howToFix(problem)}</dd></dl></div>
    ${photos.map((photo) => `<figure class="${problem.onPhone ? 'phone' : ''}"><img ${photo.full ? '' : `class="strip" style="object-position:50% ${photo.position}%"`} src="data:image/jpeg;base64,${photo.data}"></figure>`).join('')}
    <p class="note">${photos.length ? note : 'A screenshot could not be taken.'}</p></section>`;
}

// Main function: writes the HTML, prints it to PDF with Chrome and returns the summary.
export async function createReport(driver, siteUrl, pages, problems, contentIssues) {
  const level = (name) => problems.filter((problem) => problem.level === name);
  const failed = level('serious');
  const working = pages.filter(pageOk).length;
  const title = pages[0].title || new URL(siteUrl).hostname;
  const jsPages = pages.filter((page) => page.jsErrors.length);
  const tested = pages.reduce((sum, page) => sum + page.buttons.length + page.links.length, 0);
  const cell = (all) => {
    const list = all.filter((item) => !isShared(item)); // only this page's own content
    const bad = list.filter((item) => item.result === 'FAIL' && (!item.isHash || item.correctUrl)).length;
    const minor = list.filter((item) => item.isHash && !item.correctUrl && item.result !== 'OK').length;
    if (!list.length) return '-';
    return `${bad ? `<b class="bad">${bad} not working</b> of ${list.length}` : `<span class="ok">OK</span> (${list.length})`}${minor ? `<br><span class="muted">${minor} without a target</span>` : ''}`;
  };
  const cards = (list) => list.map((problem) => problemCard(problem, problems.indexOf(problem) + 1, pages.length)).join('') || '<p class="ok">None found.</p>';

  const html = `<!doctype html><meta charset="utf-8"><title>${safe(title)}</title><style>
    body { font: 11px/1.5 "Segoe UI", "Nirmala UI", Arial, sans-serif; color: #1d2733; margin: 0 }
    a { color: #0b5cad; text-decoration: none } h1 { font-size: 25px; line-height: 1.2; margin: 0 0 4px }
    h2 { font-size: 17px; margin: 26px 0 10px; break-after: avoid } h3 { font-size: 14px; margin: 0 0 8px }
    .ok { color: #14713d } .bad { color: #b42318 } .muted { color: #5d6b7a }
    .sum { display: grid; grid-template-columns: repeat(5, 1fr); border: 1px solid #ccd5de; margin: 18px 0 }
    .sum div { padding: 11px 13px; border-left: 1px solid #ccd5de } .sum div:first-child { border: 0 } .sum b { display: block; font-size: 21px }
    .card { break-inside: avoid; border: 1px solid #ccd5de; border-radius: 6px; padding: 13px; margin-bottom: 14px }
    .num { display: inline-block; min-width: 22px; text-align: center; color: #fff; margin-right: 8px; border-radius: 3px } .serious { background: #c81e1e } .minor { background: #52606d } .check { background: #9a5b00 }
    .long { break-inside: auto } .info, figure { break-inside: avoid } .info { break-after: avoid } .note { color: #5d6b7a; margin: 5px 0 0 }
    dl { display: grid; grid-template-columns: 85px 1fr; gap: 3px 8px; margin: 0 } dt { color: #5d6b7a } dd { margin: 0; overflow-wrap: anywhere }
    figure { margin: 11px 0 0 } img { display: block; width: 100%; border: 1px solid #ccd5de } .strip { aspect-ratio: 100 / 42; object-fit: cover } .phone img { width: 210px }
    table { width: 100%; border-collapse: collapse } thead { display: table-header-group } tr { break-inside: avoid }
    th { text-align: left; background: #eef2f6 } th, td { padding: 6px 8px; border-bottom: 1px solid #d9e0e7; vertical-align: top; overflow-wrap: anywhere }
  </style>
  <h1>Website test report</h1><p style="margin:0"><b>${safe(title)}</b><br><a href="${safe(siteUrl)}">${safe(siteUrl)}</a><br>
  <span class="muted">Tested on ${new Date().toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })}</span></p>
  <div class="sum"><div><b class="${working === pages.length ? 'ok' : 'bad'}">${working} of ${pages.length}</b>pages load</div><div><b>${tested}</b>links and buttons checked</div>
  <div><b class="${failed.length ? 'bad' : 'ok'}">${failed.length}</b>problems to fix</div><div><b>${level('minor').length}</b>links without a target</div><div><b>${level('check').length}</b>to check by hand</div></div>
  ${pages.length >= MAX_PAGES ? `<p class="bad">Only the first ${MAX_PAGES} pages were checked.</p>` : ''}
  <p class="muted">Header and footer problems are listed once, separately from page problems. Forms were not submitted. A header or footer button is clicked once, and its result is used for all pages.</p>
  <h2>Header and footer problems</h2>${cards(failed.filter(isShared))}
  <h2>Page problems</h2>${cards(failed.filter((problem) => !isShared(problem)))}
  ${level('minor').length ? `<h2>Links without a target</h2><p class="muted">These look like links, but href is only "#". A click only jumps to the top of the page. They are less urgent.</p>${cards(level('minor'))}` : ''}
  ${level('check').length ? `<h2>Check by hand</h2>${cards(level('check'))}` : ''}
  <h2>Content, search engine and phone checks</h2>${contentIssues.length ? `<table><thead><tr><th style="width:32%">Check</th><th>Found on</th></tr></thead>${contentIssues.map(({ title: name, list }) => `<tr><td><b>${safe(name)}</b></td><td>${list.map(safe).join('<br>')}</td></tr>`).join('')}</table>` : '<p class="ok">No issues found.</p>'}
  <h2>All pages</h2><p class="muted">Buttons and links here are the page's own content, without the header and footer.</p><table><thead><tr><th>Page</th><th>Status</th><th>Load</th><th>Buttons</th><th>Links</th></tr></thead>
  ${pages.map((page) => `<tr><td><b>${safe(page.title || '-')}</b><br><a href="${safe(page.url)}">${safe(pathOf(page.url))}</a></td>
    <td class="${pageOk(page) ? 'ok' : 'bad'}">${pageOk(page) ? 'OK' : 'Not OK'} (${page.status || 'no answer'})${page.error ? `<br>${safe(page.error)}` : ''}</td>
    <td>${(page.ms / 1000).toFixed(1)}s</td><td>${cell(page.buttons)}</td><td>${cell(page.links)}</td></tr>`).join('')}</table>
  ${jsPages.length ? `<h2>Browser console errors</h2><table>${jsPages.map((page) => `<tr><td>${safe(pathOf(page.url))}</td><td>${[...new Set(page.jsErrors)].slice(0, 3).map((e) => safe(e.slice(0, 220))).join('<br>')}</td></tr>`).join('')}</table>` : ''}`;

  await mkdir('reports', { recursive: true });
  const name = `${new URL(siteUrl).hostname}-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}`;
  const htmlFile = path.resolve('reports', `${name}.html`);
  await writeFile(htmlFile, html);
  await driver.get(pathToFileURL(htmlFile).href);
  const { data } = await driver.sendAndGetDevToolsCommand('Page.printToPDF', {
    printBackground: true, paperWidth: 8.27, paperHeight: 11.69, marginTop: 0.5, marginBottom: 0.6, marginLeft: 0.5, marginRight: 0.5,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;margin:0 0.5in;font:8px Arial;color:#5d6b7a;display:flex;justify-content:space-between"><span>${safe(title)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
  });
  await writeFile(path.resolve('reports', `${name}.pdf`), data, 'base64');
  await rm(htmlFile);
  return { title, pdf: `/reports/${name}.pdf`, pages: pages.length, working, failed: failed.length, minor: level('minor').length, warnings: level('check').length, content: contentIssues.length };
}
