# Website Bug Finder

Enter a website link. Website Bug Finder opens every page in Chrome, clicks the links and buttons, and writes a PDF report with a screenshot of each problem.

![Demo: checking a small coffee shop website and reading the report](docs/demo.gif)

[Watch the video with sound](https://cdn.jsdelivr.net/gh/Ameenmohammed1/website-bug-finder@main/docs/demo.mp4) · [Read a sample report](docs/sample-report.pdf)

Built with Node.js, Express and Selenium.

## Install

You need [Node.js](https://nodejs.org) 22 or newer and Google Chrome.

```bash
git clone https://github.com/Ameenmohammed1/website-bug-finder.git
cd website-bug-finder
npm install
npm start
```

Open http://localhost:3000, enter a website link and press **Check website**. When the test is done, press **Open PDF report**. Reports are also saved in the `reports` folder.

## Try the demo

The project includes a small made-up website with mistakes added on purpose.

1. In one terminal, run `npm run demo`. The demo website starts at http://localhost:4000.
2. In a second terminal, run `npm start`.
3. Open http://localhost:3000 and check `http://localhost:4000`.

It takes under a minute. Compare your report with the `MISTAKE` comments in [demo/server.js](demo/server.js).

## What it checks

| Area | Problems it finds |
| --- | --- |
| Pages | Pages that do not load |
| Links | Broken links and files, missing `#sections`, links that are only `#` |
| Buttons | Buttons that do nothing, or open a missing page or file |
| Header and footer | Menu links that are dead or different on one page. Listed once, not on every page |
| Images | Images that do not load |
| Phone and email | Invalid links, and phone numbers where only the area code differs |
| Content | Missing or repeated titles, missing H1 or meta description |
| Phones | Pages wider than a phone screen |
| Search engines | Pages hidden by `robots.txt` or `noindex` |

## How it works

1. **Find pages.** It reads the sitemap and follows links on the same website, up to 300 pages.
2. **Test pages.** Several Chrome windows open the pages and click the buttons, on desktop and phone sizes.
3. **Test links.** Each address is opened once, even if many pages use it.
4. **Write the report.** It marks each problem with a red box and saves the PDF.

| File | Purpose |
| --- | --- |
| `server.js` | Starts the app and runs the steps in order |
| `src/crawler.js` | Finds the pages |
| `src/checkPage.js` | Opens a page and clicks its buttons |
| `src/pageScripts.js` | Small functions that run inside the page |
| `src/checkLinks.js` | Tests the links |
| `src/checkContent.js` | Checks titles, descriptions and phone layout |
| `src/findProblems.js` | Groups the problems and compares menus |
| `src/photos.js` | Takes the marked screenshots |
| `src/report.js` | Writes the PDF |

## Before you use it

- **Only test websites you own or have permission to test.** It really clicks buttons, and it does not follow `robots.txt`.
- Forms are not submitted, and buttons with words like "delete" or "pay" are not clicked. Test those by hand.
- It does not log in, so pages behind a login are not tested.
- On pages with moving sliders, a button that does nothing can sometimes be marked as working.
- A website with 23 pages and about 1,300 links and buttons took about 3 minutes.

## Contributing

Issues and pull requests are welcome. Please keep the code simple, and start each file with a comment that says what it does.

## License

[MIT](LICENSE)
