import {expect, test as base} from '@playwright/test';
import {mkdtemp, mkdir, rm, writeFile} from 'fs/promises';
import {tmpdir} from 'os';
import path from 'path';
import JSZip from 'jszip';
import {demoFiles} from './demo-files.js';

const bytes = async (file) => Buffer.from(await file.arrayBuffer());

// made-up scans, laid out as a hospital download
async function createHospitalFolder() {
  const root = await mkdtemp(path.join(tmpdir(), 'scans-'));
  const folder = path.join(root, 'Hospital');
  const write = async (name, data) => {
    const target = path.join(folder, name);
    await mkdir(path.dirname(target), {recursive: true});
    await writeFile(target, data);
    return target;
  };
  const files = demoFiles();
  const xray = await write('DICOM/XR/XR1', await bytes(files[0]));
  await write('DICOM/XR/XR2', await bytes(files[1]));
  for (const [i, file] of files.slice(2, -1).entries()) {
    const series = i < 90 ? 'CT' : 'MR';
    await write(`DICOM/${series}/${file.name}`, await bytes(file));
  }
  const pdf = await write('REPORT/report.pdf', await bytes(files.at(-1)));
  await write('DICOMDIR', 'an index, not a scan');
  await write('DICOM/XR/preview.jpg', 'not used next to scans');
  await write('._hidden', 'added by macOS');

  const zip = new JSZip();
  zip.file('a/XR2', await bytes(files[1]));
  const zipPath = path.join(root, 'one.zip');
  await writeFile(zipPath, await zip.generateAsync({type: 'nodebuffer'}));
  const brokenZip = path.join(root, 'broken.zip');
  await writeFile(brokenZip, 'this is not a zip');
  return {root, folder, xray, pdf, zip: zipPath, brokenZip};
}

export const test = base.extend({
  // playwright wants the braces
  // eslint-disable-next-line no-empty-pattern
  data: [async ({}, use) => {
    const data = await createHospitalFolder();
    await use(data);
    await rm(data.root, {recursive: true, force: true});
  }, {scope: 'worker'}],
  // any error of the page fails the test
  page: async ({page}, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });
    await use(page);
    expect(errors).toEqual([]);
  }
});

export {expect};

export async function start(page) {
  // the system folder window cannot be driven by a test
  await page.addInitScript(() => delete window.showDirectoryPicker);
  await page.goto('/');
}

/** Wait for the image to be displayed. */
export async function loaded(page) {
  await expect(page.locator('#toolbar')).toBeVisible();
  await expect(page.locator('#stage canvas').first()).toBeVisible();
  await expect(page.locator('#status')).toHaveText('');
}

export async function openFolder(page, folder) {
  await page.locator('#folder-input').setInputFiles(folder);
  await loaded(page);
}

export const item = (page, title) =>
  page.locator('.item', {hasText: title});
