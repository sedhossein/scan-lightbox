import {test, expect, start, loaded, openFolder, item} from './helpers.js';

test('the first page only offers to open', async ({page}) => {
  await start(page);
  await expect(page.locator('button:visible')).toHaveText(
    ['?', /Open a folder/, /Open files/]);
});

test('opens everything of a hospital folder', async ({page, data}) => {
  await start(page);
  await openFolder(page, data.folder);
  await expect(page.locator('.item')).toHaveCount(5);
  await expect(item(page, 'Knee detail')).toContainText('90 slices');
  await expect(item(page, 'Knee soft tissue')).toContainText('40 slices');
  await expect(item(page, 'report.pdf')).toContainText('PDF report');
  await expect(page.locator('.thumbnail canvas')).toHaveCount(4);

  await item(page, 'report.pdf').click();
  await expect(page.locator('#pdf')).toBeVisible();
  await expect(page.locator('#pdf-open')).toHaveAttribute('href', /^blob:/);
});

test('reads the folder of the system folder window', async ({page}) => {
  await page.goto('/');
  // a real folder handle, from the private storage of the browser
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('Picked', {create: true});
    const sub = await folder.getDirectoryHandle('sub', {create: true});
    const file = await sub.getFileHandle('note.pdf', {create: true});
    const writer = await file.createWritable();
    await writer.write('%PDF-1.4');
    await writer.close();
    window.showDirectoryPicker = async () => folder;
  });
  await page.locator('#empty [data-open="folder"]').click();
  await expect(item(page, 'note.pdf')).toBeVisible();
});

test('opens one file, then a ZIP in its place', async ({page, data}) => {
  await start(page);
  await page.locator('#files-input').setInputFiles(data.xray);
  await loaded(page);
  await expect(page.locator('.item')).toHaveText(/Knee front/);

  await page.locator('#files-input').setInputFiles(data.zip);
  await loaded(page);
  await expect(page.locator('.item')).toHaveText(/Knee side/);
});

test('a broken file does not stop the others', async ({page, data}) => {
  await start(page);
  await page.locator('#files-input')
    .setInputFiles([data.brokenZip, data.xray]);
  await expect(page.locator('#status')).toHaveText('1 file could not be read');
  await expect(page.locator('.item')).toHaveCount(1);
});

test('says when there is nothing to show', async ({page, data}) => {
  await start(page);
  await page.locator('#files-input').setInputFiles(data.brokenZip);
  await expect(page.locator('#status')).toContainText('No scan or report');
  await expect(page.locator('#empty .choice').first()).toBeVisible();
});

test('a second folder opened at once wins', async ({page, data}) => {
  await start(page);
  await page.locator('#folder-input').setInputFiles(data.folder);
  await page.locator('#files-input').setInputFiles(data.xray);
  await loaded(page);
  await page.waitForTimeout(1500);
  await expect(page.locator('.item')).toHaveCount(1);
  await expect(page.locator('#info')).toContainText('Knee front');
});

for (const [name, source] of [['files', 'xray'], ['a folder', 'folder']]) {
  test(`opens ${name} dropped on the page`, async ({page, data}) => {
    await start(page);
    const session = await page.context().newCDPSession(page);
    const drag = {items: [], files: [data[source]], dragOperationsMask: 1};
    for (const type of ['dragEnter', 'dragOver', 'drop']) {
      await session.send('Input.dispatchDragEvent',
        {type, x: 600, y: 500, data: drag});
    }
    await loaded(page);
    await expect(page.locator('.item')).toHaveCount(source === 'xray' ? 1 : 5);
  });
}

test('start over goes back to the first page', async ({page, data}) => {
  await start(page);
  await openFolder(page, data.folder);
  await page.locator('#start-over').click();
  await expect(page.locator('#empty .choice').first()).toBeVisible();
  await expect(page.locator('.item')).toHaveCount(0);
});
