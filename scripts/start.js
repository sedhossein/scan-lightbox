/**
 * Starts the app: npm start [-- <folder to open>] [--no-open] [--port=5173]
 */
import {stat} from 'fs/promises';
import {homedir} from 'os';
import path from 'path';
import {fileURLToPath} from 'url';
import {createServer} from 'vite';
import {localFolder} from './local-folder.js';

const args = process.argv.slice(2);
const port = args.find((arg) => arg.startsWith('--port='))?.slice(7);
let folder = args.find((arg) => !arg.startsWith('--'));

if (folder) {
  // windows and quoted paths keep the ~
  folder = path.resolve(folder.replace(/^~(?=$|[/\\])/, homedir()));
  const info = await stat(folder).catch(() => undefined);
  if (!info?.isDirectory()) {
    console.error(`Not a folder: ${folder}`);
    process.exit(1);
  }
}

const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  configFile: fileURLToPath(new URL('../vite.config.js', import.meta.url)),
  plugins: folder ? [localFolder(folder)] : [],
  server: {
    ...port && {port: Number(port), strictPort: true},
    ...args.includes('--no-open') && {open: false}
  }
});
await server.listen();
server.printUrls();
if (folder) {
  console.log(`  Opening:  ${folder}`);
}
