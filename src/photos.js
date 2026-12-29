// PURPOSE: Takes screenshots of every problem with a red box around the exact item.
// The design (CSS), fonts and images are fully loaded before each screenshot.
import { open, openMenu, setMobile } from './checkPage.js';
import { scrollThrough } from './pageScripts.js';

const MAX_PHOTOS = 8; // for one problem with a long list of items

// Runs in the page: scrolls to an item. Returns false when it is hidden.
function scrollToItem({ selector, index }, useParent) {
  let el = document.querySelectorAll(selector)[index];
  while (useParent && el && el !== document.body && !window.__isVisible(el)) el = el.parentElement;
  if (!el || el === document.body || !window.__isVisible(el)) return false;
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  window.__parent = useParent ? el : null;
  return true;
}

// Runs in the page: true when fonts and all images on the screen are loaded.
function isLoaded() {
  const onScreen = [...document.images].filter((img) => {
    const box = img.getBoundingClientRect();
    return box.width && box.bottom > 0 && box.top < innerHeight;
  });
  return document.readyState === 'complete' && document.fonts.status === 'loaded' && onScreen.every((img) => img.complete);
}

// Runs in the page: draws a red box around every item on the screen.
// Returns which items are in the picture, and how the report should crop it.
function drawBoxes(items, number) {
  const found = [];
  items.forEach((item, i) => {
    const el = window.__parent ?? document.querySelectorAll(item.selector)[item.index];
    if (!el || !window.__isVisible(el)) return;
    const box = el.getBoundingClientRect();
    if (box.left >= innerWidth || box.right <= 0 || box.bottom <= 0 || box.top >= innerHeight) return;
    // Items cut by the screen edge or under a fixed header go into the next picture. The first item is always drawn.
    const onTop = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    const isClear = box.top >= 0 && box.bottom <= innerHeight && onTop && (el.contains(onTop) || onTop.contains(el));
    if (i === 0 || isClear) found.push({ i, box });
  });
  found.forEach(({ box }, i) => {
    const mark = document.createElement('div');
    mark.className = '__mark';
    mark.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;border:4px solid #e00000;border-radius:4px;
      left:${Math.max(0, box.left - 7)}px;top:${Math.max(0, box.top - 7)}px;width:${Math.min(innerWidth, box.width + 14)}px;height:${Math.min(innerHeight, box.height + 14)}px`;
    if (i === 0) {
      const tag = document.createElement('div');
      tag.textContent = number;
      tag.style.cssText = `position:absolute;left:-4px;${box.top > 45 ? 'bottom:100%' : 'top:100%'};background:#e00000;color:#fff;font:bold 20px/30px Arial;padding:0 11px`;
      mark.append(tag);
    }
    document.documentElement.append(mark);
  });
  if (!found.length) return null;

  const top = Math.min(...found.map(({ box }) => box.top));
  const bottom = Math.max(...found.map(({ box }) => box.bottom));
  const strip = innerWidth * 0.42; // height of the cropped picture
  const full = innerWidth < 700 || bottom - top > strip - 80;
  const position = Math.round(Math.min(1, Math.max(0, ((top + bottom - strip) / 2) / (innerHeight - strip))) * 100);
  return { drawn: found.map(({ i }) => i), full, position };
}

// Takes pictures of one problem until every item was shown.
async function takePhotos(driver, problem, number, useParent = false) {
  const photos = [];
  let left = [...problem.items];
  await open(driver, problem.pageUrl);
  await driver.executeScript(scrollThrough);
  while (left.length && photos.length < MAX_PHOTOS) {
    const isVisible = await driver.executeScript(scrollToItem, left[0], useParent)
      || (!useParent && await openMenu(driver, left[0].selector, left[0].index));
    if (!isVisible) {
      left.shift();
      continue;
    }
    await driver.sleep(900); // lets animations finish
    await driver.wait(() => driver.executeScript(isLoaded), 8000).catch(() => {});
    const result = await driver.executeScript(drawBoxes, left, number);
    if (result) {
      const { data } = await driver.sendAndGetDevToolsCommand('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
      photos.push({ data, full: result.full, position: result.position });
      await driver.executeScript('document.querySelectorAll(".__mark").forEach((mark) => mark.remove())');
    }
    left = useParent ? [] : left.filter((item, i) => i !== 0 && !result?.drawn.includes(i));
  }
  return photos;
}

// Main function: tries desktop, then phone, then the closest visible area. Browsers share the work.
export async function addPhotos(browsers, problems) {
  let next = 0;
  await Promise.all(browsers.map(async (driver) => {
    while (next < problems.length) {
      const number = ++next;
      const problem = problems[number - 1];
      try {
        problem.photos = await takePhotos(driver, problem, number);
        if (!problem.photos.length) {
          await setMobile(driver, true);
          problem.photos = await takePhotos(driver, problem, number);
          problem.onPhone = problem.photos.length > 0;
          await setMobile(driver, false);
        }
        if (!problem.photos.length) {
          problem.photos = await takePhotos(driver, problem, number, true);
          problem.isHidden = true;
        }
      } catch (error) {
        console.error(`No screenshot for problem ${number}: ${error.message}`);
        await setMobile(driver, false).catch(() => {});
      }
    }
  }));
}
