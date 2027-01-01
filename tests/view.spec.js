import {test, expect, start, loaded, openFolder, item} from './helpers.js';
import {readFile} from 'fs/promises';
import path from 'path';
import {dicomFile} from './demo-files.js';

const zoom = async (page) =>
  parseInt(await page.locator('#zoom-level').textContent(), 10);

const wheel = async (page, delta) => {
  await page.locator('#stage .view').first().hover();
  await page.mouse.wheel(0, delta);
};

test.beforeEach(async ({page, data}) => {
  await start(page);
  await openFolder(page, data.folder);
});

const show = async (page, title) => {
  await item(page, title).click();
  await expect(page.locator('#info')).toContainText(title);
  await loaded(page);
};

test('draws at the resolution of the screen', async ({page}) => {
  await show(page, 'Knee front');
  const sizes = await page.locator('#stage canvas').first()
    .evaluate((canvas) =>
      [canvas.width, canvas.getBoundingClientRect().width]);
  expect(sizes[0]).toBeGreaterThanOrEqual(Math.floor(sizes[1] * 2) - 2);
});

test('the wheel zooms a single picture', async ({page}) => {
  await show(page, 'Knee front');
  await wheel(page, -200);
  await expect.poll(() => zoom(page)).toBeGreaterThan(120);
  await page.locator('#fit').click();
  await expect.poll(() => zoom(page)).toBe(100);
  await page.locator('#zoom-in').click();
  await expect.poll(() => zoom(page)).toBe(135);
});

test('the wheel goes through the slices of a stack', async ({page}) => {
  await show(page, 'Knee detail');
  await expect(page.locator('#slice-text')).toHaveText('45 / 90');
  await wheel(page, 100);
  await expect(page.locator('#slice-text')).not.toHaveText('45 / 90');
  expect(await zoom(page)).toBe(100);
});

test('shows the other layouts', async ({page}) => {
  await show(page, 'Knee detail');
  for (const [layout, views] of [['mpr', 3], ['side', 2], ['overlay', 1]]) {
    await page.locator('#layout').selectOption(layout);
    await expect(page.locator('#stage .view')).toHaveCount(views);
    await loaded(page);
  }
});

test('keeps saved measures, and warns about the others',
  async ({page, data}) => {
    await show(page, 'Knee front');
    await page.locator('[data-tool="Draw"]').click();
    const box = await page.locator('#stage .view').boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x - 60, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 30, {steps: 5});
    await page.mouse.up();
    await expect(page.locator('#annotations li')).toHaveCount(1);

    let warned = 0;
    page.on('dialog', (dialog) => {
      warned++;
      dialog.dismiss();
    });
    await page.locator('#start-over').click();
    expect(warned).toBe(1);

    const download = page.waitForEvent('download');
    await page.locator('#save-annotations').click();
    const saved = path.join(data.root, 'annotations.dcm');
    await (await download).saveAs(saved);
    await page.locator('#start-over').click();
    expect(warned).toBe(1);

    // the saved file, next to its scan
    const asUpload = async (file, name) => ({
      name, mimeType: 'application/dicom', buffer: await readFile(file)
    });
    await page.locator('#files-input').setInputFiles([
      await asUpload(data.xray, 'XR1'),
      await asUpload(saved, 'annotations.dcm')
    ]);
    await loaded(page);
    await expect(page.locator('#annotations li')).toHaveCount(1);
    await page.locator('#start-over').click();
    await expect(page.locator('.item')).toHaveCount(0);
    expect(warned).toBe(1);
  });

test('paints an area and saves it', async ({page}) => {
  await show(page, 'Knee detail');
  await page.locator('[data-tool="Brush"]').click();
  const box = await page.locator('#stage .view').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x - 30, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y, {steps: 5});
  await page.mouse.up();
  await expect(page.locator('#segments li')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await page.locator('[data-save="seg"]').click();
  expect((await download).suggestedFilename()).toBe('seg.dcm');
});

test('changes the look, and a new scan starts plain', async ({page}) => {
  await show(page, 'Knee front');
  const picture = () => page.locator('#stage canvas').first()
    .evaluate((canvas) => canvas.toDataURL());
  const plain = await picture();
  await page.locator('#invert').click();
  await expect.poll(picture).not.toBe(plain);
  await page.locator('[data-filter="Sharpen"]').click();
  await show(page, 'Knee side');
  await expect(page.locator('#colourmap')).toHaveValue('plain');
});

test('shows the details written in a file', async ({page}) => {
  await show(page, 'Knee front');
  await page.locator('#show-tags').click();
  await page.locator('#tag-search').fill('Modality');
  await expect(page.locator('#tag-rows tr:visible')).toContainText('CR');
});

test('moves both compared scans together', async ({page}) => {
  await show(page, 'Knee detail');
  await page.locator('#layout').selectOption('side');
  await expect(page.locator('#stage .view')).toHaveCount(2);
  await loaded(page);
  const second = page.locator('#stage canvas').last();
  const before = await second.evaluate((canvas) => canvas.toDataURL());
  await page.locator('#zoom-in').click();
  await expect.poll(() => second.evaluate((canvas) => canvas.toDataURL()))
    .not.toBe(before);
});

test('plays the frames of a recording', async ({page}) => {
  const frames = 5;
  const pixels = new Int16Array(64 * 64 * frames)
    .map((_, i) => Math.floor(i / (64 * 64)) * 200);
  const file = dicomFile('cine', {series: 99, study: 9, number: 1,
    modality: 'XA', title: 'Recording', position: 0, spacing: 1,
    window: [400, 900], frames}, 64, 64, pixels);
  await page.locator('#files-input').setInputFiles({name: 'cine',
    mimeType: 'application/dicom',
    buffer: Buffer.from(await file.arrayBuffer())});
  await expect(page.locator('.item')).toContainText('5 frames');
  await expect(page.locator('#slice-text')).toHaveText('3 / 5');
  await wheel(page, 100);
  await expect(page.locator('#slice-text')).toHaveText('4 / 5');
  // it plays fast: note every frame shown, a slow machine could miss one
  await page.locator('#slice-text').evaluate((output) => {
    window.shown = [];
    new MutationObserver(() => window.shown.push(output.textContent))
      .observe(output, {childList: true, characterData: true, subtree: true});
  });
  await page.locator('#play').click();
  // after the last frame it starts over
  await expect.poll(() => page.evaluate(() => window.shown))
    .toEqual(expect.arrayContaining(['5 / 5', '1 / 5']));
});

test('two fingers zoom and one drags, on a phone', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.locator('#list-toggle').click();
  await show(page, 'Knee front');
  const box = await page.locator('#stage .view').boundingBox();
  const session = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const touch = (type, spread) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints: spread === undefined ? []
      : [{x: x - spread, y, id: 0}, {x: x + spread, y, id: 1}]
  });
  await touch('touchStart', 30);
  for (let spread = 40; spread <= 100; spread += 10) {
    await touch('touchMove', spread);
  }
  await touch('touchEnd');
  await expect.poll(() => zoom(page)).toBeGreaterThan(150);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBe(0);
});
