/**
 * Vite plugin: gives the page the files of one folder of this computer, so
 * that `npm start -- <folder>` opens it without any question of the browser.
 * Only this computer can ask for them.
 */
import {createReadStream} from 'fs';
import {readdir} from 'fs/promises';
import path from 'path';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

// links are not followed: nothing outside the folder is read
export async function listFiles(folder, inside = '') {
  const entries = await readdir(path.join(folder, inside),
    {withFileTypes: true});
  const files = [];
  for (const entry of entries) {
    const name = path.join(inside, entry.name);
    if (entry.name.startsWith('.')) {
      continue;
    }
    if (entry.isDirectory()) {
      files.push(...await listFiles(folder, name));
    } else if (entry.isFile()) {
      files.push(name);
    }
  }
  return files;
}

// refuse other computers and other web sites
export function isLocal(headers) {
  const host = (headers.host ?? '').replace(/:\d+$/, '');
  const from = headers['sec-fetch-site'];
  return LOCAL_HOSTS.includes(host) &&
    (from === undefined || from === 'same-origin' || from === 'none');
}

export function localFolder(folder) {
  const root = path.resolve(folder);
  let files = [];
  return {
    name: 'local-folder',
    transformIndexHtml: () => [{
      tag: 'meta', attrs: {name: 'local-folder'}, injectTo: 'head'
    }],
    configureServer(server) {
      server.middlewares.use('/__local__', async (req, res) => {
        const end = (status, text = '') => {
          res.statusCode = status;
          res.end(text);
        };
        if (!isLocal(req.headers)) {
          return end(403);
        }
        res.setHeader('Cache-Control', 'no-store');
        try {
          if (req.url === '/files') {
            files = await listFiles(root);
            const base = path.basename(root);
            res.setHeader('Content-Type', 'application/json');
            return end(200, JSON.stringify(files.map((name) =>
              [base, ...name.split(path.sep)].join('/'))));
          }
          // files are asked by number, never by path
          const name = files[/^\/file\/(\d+)$/.exec(req.url)?.[1]];
          if (name === undefined) {
            return end(404);
          }
          createReadStream(path.join(root, name))
            .on('error', () => end(500))
            .pipe(res);
        } catch {
          end(500);
        }
      });
    }
  };
}
