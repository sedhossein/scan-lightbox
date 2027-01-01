import {test, expect, loaded} from './helpers.js';
import {spawn} from 'child_process';
import {get} from 'http';
import {isLocal, listFiles} from '../scripts/local-folder.js';

test('only this computer may read the folder', () => {
  expect(isLocal({host: '127.0.0.1:5173'})).toBe(true);
  expect(isLocal({host: 'localhost', 'sec-fetch-site': 'same-origin'}))
    .toBe(true);
  expect(isLocal({host: '192.168.1.5:5173'})).toBe(false);
  expect(isLocal({host: 'evil.example'})).toBe(false);
  expect(isLocal({host: 'localhost', 'sec-fetch-site': 'cross-site'}))
    .toBe(false);
});

test('lists the files without the hidden ones', async ({data}) => {
  const files = await listFiles(data.folder);
  expect(files).toContain('DICOMDIR');
  expect(files.some((name) => name.includes('._'))).toBe(false);
});

// the path is sent as it is, dots included
const status = (port, path) => new Promise((resolve) =>
  get({host: '127.0.0.1', port, path},
    (response) => resolve(response.statusCode))
    .on('error', () => resolve(0)));

test('a folder given at start is open at once', async ({page, data}) => {
  const url = 'http://127.0.0.1:5198';
  const server = spawn(process.execPath,
    ['scripts/start.js', data.folder, '--no-open', '--port=5198']);
  try {
    await expect.poll(() => status(5198, '/')).toBe(200);
    await page.goto(url);
    await loaded(page);
    await expect(page.locator('.item')).toHaveCount(5);
    // nothing outside the list can be asked
    expect(await status(5198, '/__local__/file/99999')).toBe(404);
    expect(await status(5198, '/__local__/file/../../package.json'))
      .toBe(404);
  } finally {
    server.kill();
  }
});
