// PURPOSE: Opens each page in Chrome, finds its buttons and tests them with real clicks.
import { Builder, By, Browser, logging } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import { addPage, cleanUrl, download } from './crawler.js';
import { fromStatus } from './checkLinks.js';
import { BUTTONS, recordEvents, isReady, scrollThrough, readPage, menuParents, startWatching, somethingChanged } from './pageScripts.js';

// Buttons with these words are never clicked, because the click could send or delete real data.
const RISKY = /\b(submit|send|delete|remove|pay|buy|checkout|order|subscribe|unsubscribe|log ?out|sign ?out)\b/i;

// Starts Chrome without a window.
export async function openBrowser() {
  const logs = new logging.Preferences();
  logs.setLevel(logging.Type.BROWSER, logging.Level.SEVERE);
  const options = new chrome.Options().addArguments('--headless=new', '--window-size=1366,900', '--hide-scrollbars');
  options.setLoggingPrefs(logs);
  const driver = await new Builder().forBrowser(Browser.CHROME).setChromeOptions(options).build();
  await driver.manage().setTimeouts({ pageLoad: 45000, script: 15000 });
  await driver.sendDevToolsCommand('Page.enable', {});
  await driver.sendDevToolsCommand('Page.addScriptToEvaluateOnNewDocument', { source: `(${recordEvents})()` });
  return driver;
}

// Opens a page and waits a moment for its JavaScript to finish.
export async function open(driver, url, extraWait = 0) {
  await driver.actions().move({ x: 0, y: 0 }).perform(); // keeps the mouse away from hover menus
  await driver.get(url);
  await driver.wait(() => driver.executeScript(isReady), 6000).catch(() => {});
  await driver.sleep(1000 + extraWait);
}

// Opens the menu around a hidden link with the mouse. Returns true when the link can be seen.
export async function openMenu(driver, selector, index) {
  for (const parent of await driver.executeScript(menuParents, selector, index)) {
    await driver.actions().move({ origin: parent }).perform().catch(() => {});
    await driver.sleep(450);
  }
  return driver.executeScript('return window.__isVisible(document.querySelectorAll(arguments[0])[arguments[1]])', selector, index);
}

// Switches between phone size and desktop size.
export async function setMobile(driver, on) {
  if (on) await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  else await driver.sendDevToolsCommand('Emulation.clearDeviceMetricsOverride', {});
}

// Clicks one button and returns [result, reason], or null when nothing happened.
async function clickButton(driver, pageUrl, { index, isHash, inMenu }, watchTime = 0) {
  const mainTab = await driver.getWindowHandle();
  try {
    const button = (await driver.findElements(By.css(BUTTONS)))[index];
    // Start from the middle of the page, so a "back to top" button has something to do.
    if (!inMenu) await driver.executeScript('scrollTo({ top: document.body.scrollHeight / 2, behavior: "instant" }); arguments[0].scrollIntoView({ block: "center", behavior: "instant" })', button);
    await driver.actions().move({ origin: button }).perform().catch(() => {}); // hover first, so hover effects are not counted
    const isFirst = await driver.executeScript(startWatching);
    await driver.sleep(watchTime || (isFirst ? 700 : 300));
    await driver.executeScript('window.__watch.clicked = true');
    await button.click().catch((error) => {
      // Covered or outside the screen: click with JavaScript instead.
      if (!['ElementClickInterceptedError', 'ElementNotInteractableError'].includes(error.name)) throw error;
      if (isHash && error.name === 'ElementNotInteractableError') throw Object.assign(error, { name: 'HiddenHash' });
      return driver.executeScript('arguments[0].click()', button);
    });

    // Wait up to 1 second for a reaction.
    let changed = false;
    let newTabs = [];
    for (let i = 0; i < (isHash ? 6 : 10) && !changed && !newTabs.length; i++) {
      await driver.sleep(100);
      changed = await driver.executeScript(somethingChanged);
      newTabs = (await driver.getAllWindowHandles()).filter((tab) => tab !== mainTab);
    }
    const opened = await driver.executeScript('return window.__opened');
    const current = await driver.getCurrentUrl();
    for (const tab of newTabs) {
      await driver.switchTo().window(tab);
      await driver.close();
    }
    await driver.switchTo().window(mainTab);

    // The button opened a link or file: check that it really exists.
    if (opened === '') return ['FAIL', 'Opens an empty tab: the link or file is missing'];
    const target = opened ? new URL(opened, pageUrl).href : current;
    if (/^https?:/.test(target) && cleanUrl(target) !== cleanUrl(pageUrl)) {
      const [result, reason] = fromStatus(await download(target), new URL(target).origin === new URL(pageUrl).origin);
      return [result, result === 'OK' ? 'Click opens a working link' : `${reason}: ${target}`];
    }
    if (newTabs.length) return ['OK', 'Click opens a new tab'];
    return changed ? ['OK', 'Click works'] : null;
  } catch (error) {
    if (error.name === 'HiddenHash') return ['WARN', 'Hidden, and href is only "#"'];
    if (error.name === 'UnexpectedAlertOpenError') return ['OK', 'Click opens a message box'];
    throw error;
  }
}

// Decides the result of one button: OK, WARN (check by hand), FAIL or SKIP.
async function testButton(driver, page, button, visible) {
  if (button.disabled) return ['WARN', 'Button is disabled'];
  if (button.isField) return button.hasAction || button.inForm ? ['OK', 'Field is configured'] : ['WARN', 'No onchange action found'];
  if (button.isSubmit) return ['SKIP', 'Form button exists; form was not submitted'];
  if (RISKY.test(button.label)) return ['SKIP', 'Not clicked, because it could send or delete data'];
  if (button.isDropdown) return ['OK', 'Opens a dropdown menu'];
  if (button.isHash && button.isCurrentPage) return ['OK', 'Points to the current page'];
  if (!visible && button.isHash) {
    button.inMenu = await openMenu(driver, BUTTONS, button.index);
    if (!button.inMenu) return ['WARN', 'Hidden, and href is only "#"'];
    visible = true;
  }
  if (!visible) return button.hasAction ? ['OK', 'Hidden, but an action is configured'] : ['WARN', 'Hidden, and no action was found'];

  let answer = await clickButton(driver, page.url, button);
  // A slider can move at the same moment as the click. Watch the page for 7 seconds first, then click again to be sure.
  if (answer?.[1] === 'Click works' && (button.isHash || !button.hasAction)) {
    await open(driver, page.url);
    if (button.inMenu) await openMenu(driver, BUTTONS, button.index);
    answer = await clickButton(driver, page.url, button, 7000);
  }
  button.needsReload = !!answer;
  if (answer) return answer;
  if (button.isHash) return ['FAIL', 'Nothing opens: href is only "#"'];
  if (button.hasAction) return ['WARN', 'Action is configured, but the click showed no change'];
  return ['FAIL', 'Click does nothing: no onclick, event or link is configured'];
}

// Fast test for many href="#" links: click all of them, one after another.
// If the page did not react to any click, all of them are dead. Otherwise each one is tested alone.
async function testHashLinks(driver, page, buttons) {
  const list = buttons.filter((b) => b.isHash && !b.isFloating && !b.isCurrentPage && !b.isDropdown && !b.disabled && !RISKY.test(b.label));
  if (list.length < 2) return;
  await driver.executeScript('scrollTo({ top: document.body.scrollHeight / 2, behavior: "instant" })');
  await driver.executeScript(startWatching);
  await driver.sleep(700);
  await driver.executeAsyncScript(async (selector, indexes, done) => {
    window.__watch.clicked = true;
    for (const index of indexes) {
      const el = document.querySelectorAll(selector)[index];
      for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) el?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
      el?.click();
      await new Promise((next) => setTimeout(next, 60));
    }
    setTimeout(done, 1000);
  }, BUTTONS, list.map((b) => b.index));
  const reacted = await driver.executeScript(somethingChanged) || (await driver.getAllWindowHandles()).length > 1;
  if (!reacted) list.forEach((b) => Object.assign(b, { result: 'FAIL', reason: 'Nothing opens: href is only "#"' }));
}

// Tests a list of buttons and reloads the page after a click that changed something.
async function testButtons(driver, page, buttons, visible, shared) {
  if (visible) await testHashLinks(driver, page, buttons).catch(() => {}); // on a problem, each link is tested alone
  if (visible && buttons.some((b) => b.isHash && !b.result)) await open(driver, page.url);
  for (const button of buttons) {
    if (button.result) {
      if (button.key) shared.set(button.key, button);
      continue;
    }
    try {
      [button.result, button.reason] = await testButton(driver, page, button, visible);
      // Not sure? Reload, wait longer and test once more, because slow JavaScript can give a wrong result.
      if (visible && !button.isHash && !button.disabled && !button.isField && ['FAIL', 'WARN'].includes(button.result)) {
        await open(driver, page.url, 2000);
        const fresh = (await driver.executeScript(readPage, BUTTONS)).buttons[button.index];
        button.hasAction = fresh?.hasAction ?? button.hasAction;
        [button.result, button.reason] = await testButton(driver, page, button, visible);
      }
    } catch (error) {
      button.needsReload = true;
      [button.result, button.reason] = ['WARN', `Could not be tested (${error.name})`];
    }
    if (button.key && !button.isCurrentPage) shared.set(button.key, button);
    if (button.needsReload) await open(driver, page.url);
  }
}

// Main function: checks one page and saves everything in the page object.
export async function checkPage(driver, page, pages, shared) {
  Object.assign(page, { title: '', ids: [], links: [], images: [], buttons: [], jsErrors: [] });
  if (page.status === undefined) {
    const { status, ms, error } = await download(page.url);
    Object.assign(page, { status, ms, error });
  }
  if (page.status === 0 || page.status >= 400) return; // page is broken, nothing to test

  try {
    await driver.manage().logs().get(logging.Type.BROWSER); // clears errors of the previous page
    await open(driver, page.url);
    await driver.executeScript(scrollThrough);
    Object.assign(page, await driver.executeScript(readPage, BUTTONS));
    page.jsErrors = (await driver.manage().logs().get(logging.Type.BROWSER)).map((entry) => entry.message);
    page.links.forEach((link) => addPage(pages, link.url, page.url));

    // A header/footer button that was already tested on another page is not tested again.
    const waiting = [];
    for (const button of page.buttons) {
      if (!button.place.startsWith('Section') && button.place !== 'Page content') button.key = `${button.place}|${button.tag}|${button.label}|${button.visible}`;
      const done = !button.isCurrentPage && shared.get(button.key);
      if (done) Object.assign(button, { result: done.result, reason: done.reason });
      else waiting.push(button);
    }

    // 1. Visible on desktop. 2. Visible only on a phone. 3. Hidden, for example inside a menu.
    await testButtons(driver, page, waiting.filter((b) => b.visible), true, shared);
    let hidden = waiting.filter((b) => !b.visible);
    await setMobile(driver, true);
    try {
      await open(driver, page.url);
      page.isWide = await driver.executeScript('return document.documentElement.scrollWidth > 395'); // phone screen is 390 wide
      if (hidden.length) {
        await driver.executeScript(scrollThrough);
        const phone = (await driver.executeScript(readPage, BUTTONS)).buttons;
        const onPhone = hidden.filter((b) => phone[b.index]?.visible && !b.isHash);
        await testButtons(driver, page, onPhone, true, shared);
        hidden = hidden.filter((b) => !onPhone.includes(b));
      }
    } finally {
      await setMobile(driver, false);
    }
    if (hidden.length) {
      await open(driver, page.url);
      await testButtons(driver, page, hidden, false, shared);
    }
  } catch (error) {
    page.error = `Browser problem: ${error.message.split('\n')[0]}`;
  }
}
