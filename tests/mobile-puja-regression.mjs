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
  const response = await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  if (!response?.ok()) throw new Error('App did not return HTTP 200');
  await page.waitForSelector('#stage', { timeout: 15000 });
  await page.waitForFunction(() => !!document.querySelector('#stage canvas'), { timeout: 60000 });

  const initial = await page.evaluate(() => ({
    viewport: { width: innerWidth, height: innerHeight },
    stageCount: document.querySelectorAll('#stage').length,
    canvasCount: document.querySelectorAll('#stage canvas').length,
  }));
  if (initial.viewport.width !== 390 || initial.viewport.height !== 844) throw new Error('Mobile viewport was not applied');
  if (initial.stageCount !== 1 || initial.canvasCount !== 1) throw new Error('Expected exactly one stage and one WebGL canvas at startup');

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

  await page.locator('#shivdarshan .shivdarshanTabs [data-main-tab="darshan"]').click();
  await page.waitForFunction(() => document.querySelector('#shivdarshan')?.dataset.mainTab === 'darshan');

  // The Jyotirlinga selector belongs to Darshan; it is intentionally hidden in Sadhna.
  const selector = page.locator('#unifiedJyotirlingaSelect');
  if (await selector.count() && await selector.isVisible()) {
    const options = await selector.locator('option').evaluateAll(opts => opts.map(o => o.value).filter(v => v !== ''));
    for (const value of options.slice(0, 12)) {
      await selector.selectOption(value);
      await page.waitForTimeout(80);
    }
  }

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

  console.log(JSON.stringify({ result: 'PASS', viewport: initial.viewport, initial, scrolled, finalCounts, runtimeErrors: failures }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ result: 'FAIL', message: error.message, runtimeErrors: failures }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
