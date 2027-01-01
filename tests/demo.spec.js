import {test, expect, loaded, item} from './helpers.js';
import {readFile} from 'fs/promises';

// the page as published online, with a small ZIP as its examples
async function online(page, data, answer) {
  await page.addInitScript(() => delete window.showDirectoryPicker);
  await page.addInitScript(() => {
    // added once the page is read, before its script runs
    document.addEventListener('readystatechange', () => {
      const meta = document.createElement('meta');
      meta.name = 'demo';
      meta.content = 'demo.zip';
      document.head.append(meta);
    }, {once: true});
  });
  await page.route('**/demo.zip', async (route) => {
    await answer;
    await route.fulfill({body: await readFile(data.zip)});
  });
  await page.goto('/');
}

test('the online demo opens its examples, until others are chosen',
  async ({page, data}) => {
    await online(page, data);
    await loaded(page);
    await expect(item(page, 'Knee side')).toBeVisible();
    await expect(page.locator('#credit')).toBeVisible();

    await page.locator('#files-input').setInputFiles(data.xray);
    await expect(item(page, 'Knee front')).toBeVisible();
    await expect(page.locator('.item')).toHaveCount(1);
    await expect(page.locator('#credit')).toBeHidden();
  });

test('files chosen while the examples load are kept',
  async ({page, data}) => {
    let arrive;
    await online(page, data, new Promise((resolve) => arrive = resolve));
    await page.locator('#files-input').setInputFiles(data.xray);
    await loaded(page);
    const response = page.waitForResponse('**/demo.zip');
    arrive();
    await response;
    await page.waitForTimeout(500);
    await expect(page.locator('.item')).toHaveText(/Knee front/);
    await expect(page.locator('#credit')).toBeHidden();
  });
