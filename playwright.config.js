import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 60000,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5199',
    // the installed Chrome: nothing more to download
    channel: 'chrome',
    viewport: {width: 1400, height: 900},
    deviceScaleFactor: 2
  },
  webServer: {
    command: 'node scripts/start.js --no-open --port=5199',
    url: 'http://127.0.0.1:5199'
  }
});
