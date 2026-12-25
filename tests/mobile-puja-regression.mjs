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
  await page.locator('#darshanPlacesToggle').click();
  const selector = page.locator('#unifiedJyotirlingaSelect');
  await selector.waitFor({ state: 'visible', timeout: 10000 });
  let meshChecks = [];
  if (await selector.count() && await selector.isVisible()) {
    const options = await selector.locator('option').evaluateAll(opts => opts.map(o => o.value).filter(v => v !== ''));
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

  // Simulate a complete digital puja on each of the 12 Jyotirlinga models.
  const pujaRounds = [];
  const coreOfferings = ['संकल्प','जलाभिषेक','बेलपत्र','पुष्प','चंदन','धूप','आरती'];
  for (const value of options.slice(0, 12)) {
    await selector.selectOption(value);
    await page.waitForTimeout(100);
    await page.locator('#shivdarshan .shivdarshanTabs [data-main-tab="sadhna"]').click();
    await page.waitForFunction(() => document.querySelector('#shivdarshan')?.dataset.mainTab === 'sadhna');
    for (const id of coreOfferings) {
      const offering = page.locator('#puja .item').filter({ has: page.locator('span', { hasText: new RegExp('^' + id + '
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

  console.log(JSON.stringify({ result: 'PASS', viewport: initial.viewport, initial, touch: { cameraBefore, cameraAfter, touchCameraMoved }, scrolled, categoryResults, tabReachability, samagriBounds, meshChecks, pujaRounds, materialCount, materialResults, sceneModeResults, avatarResults, rudraResults, panchaResults, prayerResults, havanChoiceCount, accordionCount, accordionBounds, finalCounts, runtimeErrors: failures }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ result: 'FAIL', message: error.message, runtimeErrors: failures }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
) }) }).first();
      // data-id is the stable key; use an exact attribute selector to avoid matching similar labels.
      const exact = page.locator('#puja .item[data-id="' + id + '"]');
      if (await exact.count() !== 1) throw new Error('Missing digital puja offering "' + id + '" for Jyotirlinga option ' + value);
      await exact.click();
    }
    const selectedOfferings = await page.locator('#puja .item.selected').count();
    if (selectedOfferings < 1) throw new Error('Digital puja did not mark an offering for Jyotirlinga option ' + value);
    pujaRounds.push({ jyotirlinga: value, offerings: coreOfferings.length, selectedOfferings });
    await page.locator('#shivdarshan .shivdarshanTabs [data-main-tab="darshan"]').click();
    await page.waitForFunction(() => document.querySelector('#shivdarshan')?.dataset.mainTab === 'darshan');
  }

  // Test every material tile once, not just the category tabs.
  await page.locator('#shivdarshan .shivdarshanTabs [data-main-tab="sadhna"]').click();
  await page.waitForFunction(() => document.querySelector('#shivdarshan')?.dataset.mainTab === 'sadhna');
  await page.locator('#puja .samagriTabs [data-cat="all"]').click();
  const materialCount = await page.locator('#puja .samagriItems .item').count();
  const materialResults = [];
  for (let i = 0; i < materialCount; i++) {
    const item = page.locator('#puja .samagriItems .item').nth(i);
    const id = await item.getAttribute('data-id');
    await item.scrollIntoViewIfNeeded();
    await item.click();
    if (!(await item.evaluate(el => el.classList.contains('selected')))) {
      throw new Error('Puja material did not become selected: ' + id);
    }
    materialResults.push(id);
  }
  if (materialResults.length < 20) throw new Error('Expected a full puja material library; found only ' + materialResults.length);

  // All nine unified Darshan destinations must be reachable through the main dropdown.
  const sceneModes = ['templeMode','kailashMode','gangaMode','jyotirMode','panchaMode','amarnathMode','avatarMode','rudraMode','familyMode'];
  const sceneModeResults = [];
  await page.locator('#shivdarshan .shivdarshanTabs [data-main-tab="darshan"]').click();
  await page.waitForFunction(() => document.querySelector('#shivdarshan')?.dataset.mainTab === 'darshan');
  for (const mode of sceneModes) {
    await page.locator('#darshanHubSelect').selectOption(mode);
    await page.waitForTimeout(220);
    const status = await page.evaluate(() => ({
      canvas: document.querySelectorAll('#stage canvas').length,
      selectedHub: document.querySelector('#darshanHubSelect')?.value,
      modeButton: document.getElementById(document.querySelector('#darshanHubSelect')?.value)?.classList.contains('active') || false,
    }));
    if (status.canvas !== 1 || status.selectedHub !== mode) {
      throw new Error('Darshan destination failed to activate: ' + mode + ' ' + JSON.stringify(status));
    }
    sceneModeResults.push({ mode, ...status });
  }

  // Visit and select every Shiva avatar and every Rudra card.
  await page.locator('#avatarMode').click();
  const avatarCards = page.locator('#shivaAvatarGrid .avatarCard');
  const avatarCount = await avatarCards.count();
  if (avatarCount < 1) throw new Error('No Shiva Avatar cards were rendered');
  const avatarResults = [];
  for (let i = 0; i < avatarCount; i++) {
    const card = avatarCards.nth(i);
    await card.scrollIntoViewIfNeeded();
    await card.click();
    avatarResults.push((await card.locator('b').innerText()).trim());
    if (await page.locator('#stage canvas').count() !== 1) throw new Error('Canvas lost while selecting Shiva Avatar ' + i);
  }
  await page.locator('#rudraMode').click();
  const rudraCards = page.locator('#rudraGrid .rudraCard');
  const rudraCount = await rudraCards.count();
  if (rudraCount !== 11) throw new Error('Expected 11 Rudra cards, found ' + rudraCount);
  const rudraResults = [];
  for (let i = 0; i < rudraCount; i++) {
    const card = rudraCards.nth(i);
    await card.scrollIntoViewIfNeeded();
    await card.click();
    if (!(await card.evaluate(el => el.classList.contains('active')))) throw new Error('Rudra selection did not activate at index ' + i);
    rudraResults.push((await card.locator('b').innerText()).trim());
  }

  // Panchatattva, Amarnath, and family destinations must retain a live 3D scene.
  await page.locator('#panchaMode').click();
  const panchaCards = page.locator('#panchaGrid button');
  const panchaCount = await panchaCards.count();
  if (panchaCount < 5) throw new Error('Panchatattva selector has fewer than five options: ' + panchaCount);
  const panchaResults = [];
  for (let i = 0; i < panchaCount; i++) {
    const card = panchaCards.nth(i);
    await card.scrollIntoViewIfNeeded();
    await card.click();
    panchaResults.push((await card.innerText()).trim().slice(0, 80));
  }
  for (const mode of ['amarnathMode','familyMode','gangaMode','kailashMode','templeMode']) {
    await page.locator('#' + mode).click();
    await page.waitForTimeout(120);
    if (await page.locator('#stage canvas').count() !== 1) throw new Error('3D scene disappeared in destination ' + mode);
  }

  // Prayer library tabs must each reveal their matching pane.
  await page.locator('#shivdarshan .shivdarshanTabs [data-main-tab="sadhna"]').click();
  await page.waitForFunction(() => document.querySelector('#shivdarshan')?.dataset.mainTab === 'sadhna');
  const prayerTabs = page.locator('.prayerTab');
  const prayerCount = await prayerTabs.count();
  const prayerResults = [];
  for (let i = 0; i < prayerCount; i++) {
    const tab = prayerTabs.nth(i);
    const prayer = await tab.getAttribute('data-prayer');
    await tab.scrollIntoViewIfNeeded();
    await tab.click();
    if (!(await page.locator('#prayer-' + prayer).isVisible())) throw new Error('Prayer tab did not open its pane: ' + prayer);
    prayerResults.push(prayer);
  }

  // Test the guided puja sequence, mala counter, and completion/reset actions.
  const guide = page.locator('#puja .pujaGuide button').first();
  if (await guide.count()) {
    for (let i = 0; i < 9; i++) {
      await guide.click();
      await page.waitForTimeout(30);
    }
  }
  await page.locator('#malaNext').click();
  await page.locator('#malaNext').click();
  if ((await page.locator('#malaCount').innerText()).trim() !== '2') throw new Error('Mala counter did not increment twice');
  await page.locator('#malaMantra').selectOption({ index: 1 });
  await page.locator('#malaReset').click();
  if ((await page.locator('#malaCount').innerText()).trim() !== '0') throw new Error('Mala reset did not clear the counter');

  // Test Havan item selection, ignition, one ahuti, and safe stop.
  const havanChoices = page.locator('[data-havan-item]');
  const havanChoiceCount = await havanChoices.count();
  for (let i = 0; i < havanChoiceCount; i++) await havanChoices.nth(i).click();
  await page.locator('#havanStart').click();
  await page.locator('#havanAhuti').click();
  if (!(await page.locator('#havanCount').innerText()).includes('1')) throw new Error('Havan ahuti counter did not increment');
  await page.locator('#havanStop').click();

  // Exercise environmental and accessibility controls.
  await page.locator('#weather').selectOption('rain');
  await page.locator('#weather').selectOption('snow');
  await page.locator('#weather').selectOption('petals');
  await page.locator('#weather').selectOption('clear');
  await page.locator('#dayNight').click();
  await page.locator('#dayNight').click();
  await page.locator('#walkToggle').click();
  await page.waitForTimeout(100);
  await page.locator('#walkToggle').click();
  await page.locator('#camera').click();
  await page.locator('#bell').click();
  await page.locator('#testBell').click();
  await page.locator('#gangaAartiVisual').click();
  await page.locator('#gangaAartiSound').click();
  await page.locator('#gangaAartiStop').click();
  await page.locator('#playAmritVani').click();
  await page.locator('#stopAmritVani').click();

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
