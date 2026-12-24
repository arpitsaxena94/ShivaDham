import { chromium, devices } from 'playwright';

const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({
  ...devices['iPhone 13'],
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
});
const page = await context.newPage();
const failures = [];
page.on('pageerror', error => failures.push({ message: error.message, stack: error.stack }));
page.on('console', message => { if (message.type() === 'error') failures.push({ console: message.text() }); });

try {
  const response = await page.goto('http://127.0.0.1:4173/?qa=1', { waitUntil: 'domcontentloaded', timeout: 30000 });
  if (!response?.ok()) throw new Error('App did not return HTTP 200');
  await page.waitForSelector('#stage', { timeout: 15000 });
  await page.waitForFunction(() => !!document.querySelector('#stage canvas') && !!window.__shivaDhamQa, { timeout: 60000 });

  const initial = await page.evaluate(() => ({
    viewport: { width: innerWidth, height: innerHeight },
    stageCount: document.querySelectorAll('#stage').length,
    canvasCount: document.querySelectorAll('#stage canvas').length,
  }));
  if (initial.viewport.width !== 390 || initial.viewport.height !== 844) throw new Error('Mobile viewport was not applied');
  if (initial.stageCount !== 1 || initial.canvasCount !== 1) throw new Error('Expected exactly one stage and one WebGL canvas at startup');

  // Verify a real touch gesture reaches OrbitControls and changes the 3D camera.
  const cameraBefore = await page.evaluate(() => window.__shivaDhamQa.cameraPosition());
  const canvasRect = await page.locator('#stage canvas').boundingBox();
  if (!canvasRect) throw new Error('3D canvas has no touchable bounds');
  const cdp = await context.newCDPSession(page);
  const tx = Math.round(canvasRect.x + canvasRect.width * 0.48);
  const ty = Math.round(canvasRect.y + canvasRect.height * 0.48);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tx + 62, y: ty + 24, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(500);
  const cameraAfter = await page.evaluate(() => window.__shivaDhamQa.cameraPosition());
  const touchCameraMoved = Math.hypot(cameraAfter.x-cameraBefore.x, cameraAfter.y-cameraBefore.y, cameraAfter.z-cameraBefore.z) > 0.015;
  if (!touchCameraMoved) throw new Error('Touch drag did not move the 3D camera through OrbitControls');

  await page.locator('#shivdarshan .shivdarshanTabs [data-main-tab="sadhna"]').click();
  await page.waitForFunction(() => document.querySelector('#shivdarshan')?.dataset.mainTab === 'sadhna');
  await page.waitForTimeout(500);

  const samagri = page.locator('#puja .samagriItems');
  await samagri.waitFor({ state: 'visible', timeout: 15000 });
  await samagri.evaluate(el => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll', { bubbles: true })); });
  await page.waitForTimeout(350);

  const scrolled = await page.evaluate(() => {
    const stage = document.querySelector('#stage');
    const list = document.querySelector('#puja .samagriItems');
    const stageRect = stage.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    const css = getComputedStyle(stage);
    return {
      stagePosition: css.position,
      stageVisible: stageRect.bottom > 0 && stageRect.top < innerHeight && stageRect.width > 0 && stageRect.height > 0,
      stageRect: { top: stageRect.top, bottom: stageRect.bottom, height: stageRect.height },
      listRect: { top: listRect.top, bottom: listRect.bottom },
      listScrollTop: list.scrollTop,
      listScrollHeight: list.scrollHeight,
      stageCount: document.querySelectorAll('#stage').length,
      canvasCount: document.querySelectorAll('#stage canvas').length,
    };
  });
  if (scrolled.listScrollHeight > 0 && scrolled.listScrollTop <= 0) throw new Error('Puja Samagri list did not scroll');
  if (!scrolled.stageVisible) throw new Error('3D stage disappeared during Puja Samagri scrolling');
  if (scrolled.stagePosition !== 'fixed') throw new Error('Pinned stage is not fixed during mobile Sadhna/Puja');
  if (scrolled.stageRect.bottom > scrolled.listRect.top + 2) throw new Error('Pinned stage overlaps Puja Samagri list');
  if (scrolled.stageCount !== 1 || scrolled.canvasCount !== 1) throw new Error('Duplicate stage/canvas detected after scrolling');

  // Exercise every existing Samagri category and horizontal tab-strip reachability.
  const categories = await page.locator('#puja .samagriTabs [data-cat]').evaluateAll(nodes => nodes.map(n => n.dataset.cat));
  const categoryResults = [];
  for (const category of categories) {
    await page.locator('#puja .samagriTabs [data-cat="' + category + '"]').click();
    const visibleItems = await page.locator('#puja .samagriItems .item:visible').count();
    if (!visibleItems) throw new Error('Samagri category has no visible items: ' + category);
    categoryResults.push({ category, visibleItems });
  }
  const tabStrip = page.locator('#puja .samagriTabs');
  await page.locator('#puja .samagriTabs [data-cat="lok"]').scrollIntoViewIfNeeded();
  const tabReachability = await tabStrip.evaluate(el => {
    const last = el.querySelector('[data-cat="lok"]').getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { scrollLeft: el.scrollLeft, lastTabVisible: last.right <= r.right + 1 && last.left >= r.left - 1, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
  });
  if (!tabReachability.lastTabVisible) throw new Error('Last Samagri category tab cannot be brought fully into view');
  const samagriBounds = await page.evaluate(() => {
    const p = document.querySelector('#puja').getBoundingClientRect();
    const list = document.querySelector('#puja .samagriItems').getBoundingClientRect();
    return { panel: { left:p.left,right:p.right }, list: { left:list.left,right:list.right }, documentScrollWidth:document.documentElement.scrollWidth };
  });
  if (samagriBounds.list.left < samagriBounds.panel.left - 1 || samagriBounds.list.right > samagriBounds.panel.right + 1) {
    throw new Error('Samagri item grid is clipped horizontally by its panel');
  }
  if (samagriBounds.documentScrollWidth > 391) throw new Error('Mobile page has horizontal overflow after Samagri category navigation');

  // The Jyotirlinga selector belongs to Darshan; verify scene meshes are rebuilt, not accumulated.
  await page.locator('#shivdarshan .shivdarshanTabs [data-main-tab="darshan"]').click();
  await page.waitForFunction(() => document.querySelector('#shivdarshan')?.dataset.mainTab === 'darshan');
  const experienceAccordion = page.locator('#experience').locator('xpath=..');
  const experienceSummary = experienceAccordion.locator(':scope > summary');
  if (!(await experienceAccordion.evaluate(el => el.open))) await experienceSummary.click();
  await page.locator('#darshanPlacesToggle').click();
  const selector = page.locator('#unifiedJyotirlingaSelect');
  await selector.waitFor({ state: 'visible', timeout: 10000 });
  if (await selector.count() && await selector.isVisible()) {
    const options = await selector.locator('option').evaluateAll(opts => opts.map(o => o.value).filter(v => v !== ''));
    const meshChecks = [];
    for (const value of options.slice(0, 12)) {
      await selector.selectOption(value);
      await page.waitForTimeout(80);
      const first = await page.evaluate(() => window.__shivaDhamQa.jyotirModelStats());
      await selector.selectOption(value);
      await page.waitForTimeout(80);
      const repeated = await page.evaluate(() => window.__shivaDhamQa.jyotirModelStats());
      if (first.meshCount < 1 || first.meshCount !== repeated.meshCount || first.childCount !== repeated.childCount) {
        throw new Error('Jyotirlinga scene mesh count changed on repeated render for option ' + value + ': ' + JSON.stringify({ first, repeated }));
      }
      meshChecks.push({ value, meshCount: first.meshCount, childCount: first.childCount });
    }
    if (meshChecks.length < 12) throw new Error('Expected all 12 Jyotirlinga options for scene-level duplicate check');
  } else {
    throw new Error('Jyotirlinga selector is not visible in Darshan');
  }

  // Open every existing Darshan accordion and test content against its own clipping box.
  const accordionSummaries = page.locator('#darshanPlacesOptions .darshanAccordion > summary');
  const accordionCount = await accordionSummaries.count();
  for (let i=0;i<accordionCount;i++) {
    const summary = accordionSummaries.nth(i);
    await summary.scrollIntoViewIfNeeded();
    if (!(await summary.isVisible())) throw new Error('Darshan dropdown summary is not visible at index ' + i);
    const details = summary.locator('xpath=..');
    if (!(await details.evaluate(el => el.open))) await summary.click();
  }
  const accordionBounds = await page.evaluate(() => [...document.querySelectorAll('#darshanPlacesOptions .darshanAccordion[open]')].map(d => {
    const r=d.getBoundingClientRect(), content=d.querySelector(':scope > .panel')?.getBoundingClientRect();
    return { label:d.querySelector(':scope > summary')?.textContent, left:r.left,right:r.right,contentLeft:content?.left,contentRight:content?.right,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth };
  }));
  const clippedAccordion = accordionBounds.find(x => x.contentLeft < x.left - 1 || x.contentRight > x.right + 1 || x.scrollWidth > x.clientWidth + 1);
  if (clippedAccordion) throw new Error('Darshan accordion content clips horizontally: ' + JSON.stringify(clippedAccordion));
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  if (pageWidth > 391) throw new Error('Darshan dropdowns introduce horizontal page overflow: ' + pageWidth);

  await page.locator('#shivdarshan .shivdarshanTabs [data-main-tab="sadhna"]').click();
  await page.waitForFunction(() => document.querySelector('#shivdarshan')?.dataset.mainTab === 'sadhna');
  const finalCounts = await page.evaluate(() => ({
    stage: document.querySelectorAll('#stage').length,
    canvas: document.querySelectorAll('#stage canvas').length,
    canvases: document.querySelectorAll('canvas').length,
  }));
  if (finalCounts.stage !== 1 || finalCounts.canvas !== 1 || finalCounts.canvases !== 1) {
    throw new Error('Repeated Darshan/Sadhna/selector switching created duplicate stage or canvas nodes');
  }
  if (failures.length) throw new Error('Browser runtime errors: ' + failures.join(' | '));

  console.log(JSON.stringify({ result: 'PASS', viewport: initial.viewport, initial, touch: { cameraBefore, cameraAfter, touchCameraMoved }, scrolled, categoryResults, tabReachability, samagriBounds, meshChecks, accordionCount, accordionBounds, finalCounts, runtimeErrors: failures }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ result: 'FAIL', message: error.message, runtimeErrors: failures }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
