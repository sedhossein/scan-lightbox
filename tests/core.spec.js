import {test, expect, start, loaded, openFolder, item} from './helpers.js';
import {dicomFile, documentFile} from './demo-files.js';

const upload = async (file) => ({name: file.name,
  mimeType: 'application/dicom',
  buffer: Buffer.from(await file.arrayBuffer())});

const picture = (page) => page.locator('#stage canvas').first()
  .evaluate((canvas) => canvas.toDataURL());

const show = async (page, title) => {
  await item(page, title).click();
  await expect(page.locator('#info')).toContainText(title);
  await loaded(page);
};

const drag = async (page, dx, dy) => {
  const box = await page.locator('#stage .view').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x - dx / 2, y - dy / 2);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, {steps: 5});
  await page.mouse.up();
};

test.beforeEach(async ({page}) => {
  await start(page);
});

test('shows compressed scans, with their small picture', async ({page}) => {
  const pixels = new Int16Array(64 * 64)
    .map((_, i) => (i % 64) * 20);
  const file = dicomFile('packed', {series: 98, study: 9, number: 1,
    modality: 'CT', title: 'Packed', position: 0, spacing: 1,
    window: [600, 1200], rle: true}, 64, 64, pixels);
  await page.locator('#files-input').setInputFiles(await upload(file));
  await loaded(page);
  await expect(page.locator('.thumbnail canvas')).toHaveCount(1);
  // the ramp goes from dark to light: the pixels were decoded
  const shades = await page.locator('.thumbnail canvas')
    .evaluate((canvas) => new Set(canvas.getContext('2d')
      .getImageData(0, canvas.height / 2, canvas.width, 1).data).size);
  expect(shades).toBeGreaterThan(20);
});

test('shows a report saved inside a scan file', async ({page}) => {
  const file = documentFile('doc', 'Doctor letter',
    new TextEncoder().encode('%PDF-1.4\n'));
  await page.locator('#files-input').setInputFiles(await upload(file));
  await expect(item(page, 'Doctor letter')).toContainText('PDF report');
  await expect(page.locator('#pdf')).toHaveAttribute('src', /^blob:/);
});

test('shows a picture when there is no scan', async ({page}) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 20;
    return canvas.toDataURL().split(',')[1];
  });
  await page.locator('#files-input').setInputFiles(
    {name: 'photo.png', mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64')});
  await expect(page.locator('#picture')).toBeVisible();
});

test('compares first with a scan of the same exam', async ({page}) => {
  const scan = (series, study, title) => dicomFile(title,
    {series, study, number: 1, modality: 'CT', title, position: 0,
      spacing: 1, window: [100, 200]}, 8, 8, new Int16Array(64));
  await page.locator('#files-input').setInputFiles(await Promise.all([
    scan(1, 1, 'A first'), scan(2, 2, 'B other exam'), scan(3, 1, 'C same')
  ].map(upload)));
  await show(page, 'A first');
  await expect(page.locator('#other option').first()).toHaveText('1. C same');
});

test.describe('with a hospital folder', () => {

  test.beforeEach(async ({page, data}) => {
    await openFolder(page, data.folder);
  });

  test('undoes, redoes and deletes a measure', async ({page}) => {
    await show(page, 'Knee front');
    await page.locator('[data-tool="Draw"]').click();
    await drag(page, 120, 40);
    const marks = page.locator('#annotations li');
    await expect(marks).toHaveCount(1);
    await page.locator('#undo').click();
    await expect(marks).toHaveCount(0);
    await page.locator('#redo').click();
    await expect(marks).toHaveCount(1);
    await marks.getByTitle('Delete').click();
    await expect(marks).toHaveCount(0);
  });

  test('changes brightness by dragging', async ({page}) => {
    await show(page, 'Knee detail');
    await page.locator('[data-tool="WindowLevel"]').click();
    await expect(page.locator('#info')).toContainText('Level 300');
    await drag(page, 100, 100);
    await expect(page.locator('#info')).not.toContainText('Level 300 ');
  });

  test('moves a zoomed picture', async ({page}) => {
    await show(page, 'Knee front');
    await page.locator('#zoom-in').click();
    await page.waitForTimeout(500);
    const before = await picture(page);
    await page.locator('[data-tool="ZoomAndPan"]').click();
    await drag(page, 150, 80);
    await expect.poll(() => picture(page)).not.toBe(before);
  });

  test('goes through slices with keys and play', async ({page}) => {
    await show(page, 'Knee detail');
    const slice = page.locator('#slice-text');
    await page.keyboard.press('ArrowDown');
    await expect(slice).toHaveText('46 / 90');
    await page.keyboard.press('ArrowUp');
    await expect(slice).toHaveText('45 / 90');
    await page.locator('#play').click();
    await expect(slice).not.toHaveText('45 / 90');
    await page.locator('#play').click();
  });

  test('rotates a volume and restores it', async ({page}) => {
    await show(page, 'Knee detail');
    await page.locator('[data-rotate="x"]').click();
    await expect(page.locator('#slice-text')).not.toContainText('/ 90');
    await page.locator('[data-rotate=""]').click();
    await expect(page.locator('#slice-text')).toContainText('/ 90');
  });

  test('saves the view as a picture', async ({page}) => {
    await show(page, 'Knee front');
    const download = page.waitForEvent('download');
    await page.locator('#export').click();
    expect((await download).suggestedFilename()).toBe('scan.png');
  });

});
