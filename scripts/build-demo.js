/**
 * Turns the built site into the online demo, which opens example scans by
 * itself. Run after `npm run build`; the app on your computer never does.
 */
import {readFile, writeFile} from 'fs/promises';
import JSZip from 'jszip';
// downloads the example scans into examples/
import './get-examples.js';

const from = (name) => new URL(`../${name}`, import.meta.url);

// a visitor waits for the download: only the slices around the knee joint
const CT_SLICES = 60;

const list = JSON.parse(await readFile(from('scripts/examples.json')));
const zip = new JSZip();
for (const {folder, files} of list) {
  // the files of the CT are listed from top to bottom
  const first = folder === 'knee-ct'
    ? Math.floor((files.length - CT_SLICES) / 2) : 0;
  const wanted = folder === 'knee-ct'
    ? files.slice(first, first + CT_SLICES) : files;
  for (const file of wanted) {
    const name = `${folder}/${file}.dcm`;
    zip.file(name, await readFile(from(`examples/${name}`)));
  }
}
const content = await zip.generateAsync(
  {type: 'nodebuffer', compression: 'DEFLATE'});
await writeFile(from('dist/demo.zip'), content);

// tells the page to open it
const page = from('dist/index.html');
const html = await readFile(page, 'utf8');
await writeFile(page, html.replace('</head>',
  '  <meta name="demo" content="demo.zip">\n</head>'));
console.log(`Demo scans: ${(content.length / 1e6).toFixed(0)} MB`);
