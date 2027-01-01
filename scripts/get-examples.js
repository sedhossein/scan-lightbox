/**
 * Downloads real example scans into examples/ (about 85 MB): the knees of
 * the Visible Human Project, from people who gave their bodies to science.
 * Courtesy of the U.S. National Library of Medicine.
 */
import {mkdir, readFile, rename, stat, writeFile} from 'fs/promises';
import path from 'path';
import {fileURLToPath} from 'url';

// the public copy of NCI Imaging Data Commons
const BUCKET = 'https://idc-open-data.s3.amazonaws.com';

const NOTICE = `Visible Human Project
Courtesy of the U.S. National Library of Medicine.
Terms: https://www.nlm.nih.gov/databases/download/terms_and_conditions.html
These copies come from NCI Imaging Data Commons and may not be the most
current or accurate data available from NLM. NLM does not endorse this app.
`;

const root = fileURLToPath(new URL('../examples', import.meta.url));
const list = JSON.parse(
  await readFile(new URL('examples.json', import.meta.url), 'utf8'));

const jobs = list.flatMap(({folder, series, files}) => files.map((file) => ({
  url: `${BUCKET}/${series}/${file}.dcm`,
  target: path.join(root, folder, `${file}.dcm`)
})));

let done = 0;
async function download({url, target}) {
  // already there from an earlier run
  if (!await stat(target).catch(() => undefined)) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`${response.status} for ${url}`);
    }
    await mkdir(path.dirname(target), {recursive: true});
    // a stopped download leaves no half file behind
    await writeFile(`${target}.part`,
      Buffer.from(await response.arrayBuffer()));
    await rename(`${target}.part`, target);
  }
  process.stdout.write(`\rExample scans: ${++done} / ${jobs.length}`);
}

let next = 0;
const worker = async () => {
  while (next < jobs.length) {
    await download(jobs[next++]);
  }
};
await Promise.all(Array.from({length: 8}, worker));
await writeFile(path.join(root, 'CREDITS.txt'), NOTICE);
console.log('\nCourtesy of the U.S. National Library of Medicine.');
