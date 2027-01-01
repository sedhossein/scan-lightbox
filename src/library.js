import {
  App,
  AppOptions,
  DicomParser,
  demoCreateImage,
  demoCreateView,
  getReferencedSeriesUID,
  getReferencedSeriesUIDFromRTStruct,
  getSRContent,
  hasDicomPrefix,
  Index
} from 'dwv';
import JSZip from 'jszip';

/**
 * Reads the opened files and sorts them into items: image series, pictures
 * and reports.
 */

const value = (elements, key) =>
  String(elements[key]?.value?.[0] ?? '').trim();

const extension = (name) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();

export async function parseDicom(file) {
  const ext = extension(file.name);
  const hasPrefix = file.size >= 132 &&
    hasDicomPrefix(await file.slice(0, 132).arrayBuffer());
  // some old files have no prefix
  if (!hasPrefix && ext !== 'dcm' && ext !== 'ima') {
    return undefined;
  }
  const parser = new DicomParser();
  parser.parse(await file.arrayBuffer());
  return parser.getDicomElements();
}

const asDicomFile = (file) =>
  new File([file], file.name, {type: 'application/dicom'});

/** Path of a file inside the opened folder. */
export const pathOf = (file) =>
  file.relativePath || file.webkitRelativePath || file.name;

/** Remember the path of a file found in a folder. */
export const withPath = (file, path) =>
  Object.defineProperty(file, 'relativePath', {value: path});

// hidden files that macOS and Windows add next to the real ones
const isJunk = (path) =>
  /(^|\/)(__MACOSX\/|\._|\.DS_Store$|Thumbs\.db$)/.test(path);

async function unzip(file) {
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files)
    .filter((entry) => !entry.dir && !isJunk(entry.name));
  return Promise.all(entries.map(async (entry) =>
    withPath(new File([await entry.async('uint8array')],
      entry.name.split('/').pop()), `${pathOf(file)}/${entry.name}`)));
}

// slices of one stack share their size and direction: a series can mix
// several, which cannot be displayed together
function seriesKey(elements) {
  const orientation = (elements['00200037']?.value ?? [])
    .map((item) => Number(item).toFixed(1).replace('-0.0', '0.0'));
  const localizer =
    elements['00080008']?.value?.includes('LOCALIZER') ? 'loc' : '';
  return [value(elements, '0020000E'), value(elements, '00280010'),
    value(elements, '00280011'), orientation.join(), localizer].join('|');
}

export async function readFiles(input, onProgress = () => {}) {
  const files = [];
  let failed = 0;
  for (const file of input) {
    if (isJunk(pathOf(file))) {
      continue;
    }
    if (extension(file.name) !== 'zip') {
      files.push(file);
      continue;
    }
    onProgress(`Unzipping ${file.name}`);
    try {
      files.push(...await unzip(file));
    } catch (error) {
      failed++;
      console.warn('Unreadable ZIP', error);
    }
  }
  files.sort((a, b) => pathOf(a).localeCompare(pathOf(b)));

  const series = new Map();
  const reports = [];
  const extras = [];
  const pictures = [];
  const pdfs = [];
  const studies = new Set();

  for (const [i, file] of files.entries()) {
    if (i % 10 === 0) {
      onProgress(`Reading ${i + 1} / ${files.length}`);
    }
    const ext = extension(file.name);
    if (ext === 'pdf') {
      pdfs.push(file);
      continue;
    }
    if (['jpg', 'jpeg', 'png', 'gif'].includes(ext)) {
      pictures.push(file);
      continue;
    }
    try {
      if (file.name.toUpperCase() === 'DICOMDIR') {
        continue;
      }
      const elements = await parseDicom(file);
      if (!elements) {
        continue;
      }
      const study = value(elements, '0020000D');
      const uid = value(elements, '00080018') || pathOf(file);
      const modality = value(elements, '00080060');
      const document = elements['00420011']?.value;
      if (document) {
        reports.push({
          id: uid, type: 'pdf', study,
          title: value(elements, '00420010') || 'Report',
          blob: new Blob(Array.isArray(document) ? document : [document],
            {type: 'application/pdf'})
        });
      } else if (modality === 'SEG') {
        extras.push({file, ref: getReferencedSeriesUID(elements)});
      } else if (modality === 'RTSTRUCT') {
        extras.push({file, ref: getReferencedSeriesUIDFromRTStruct(elements)});
      } else if (elements['7FE00010']) {
        const key = seriesKey(elements);
        let item = series.get(key);
        if (!item) {
          item = {
            id: key, type: 'images', study, modality,
            seriesUid: value(elements, '0020000E'),
            title: value(elements, '0008103E') || 'Images',
            bodyPart: value(elements, '00180015'),
            date: value(elements, '00080020'),
            files: [], extras: [], slices: 0,
            uids: new Set(), numbers: new Map()
          };
          series.set(key, item);
        }
        // the same image can be there twice, for ex in a folder and a ZIP
        if (!item.uids.has(uid)) {
          const dicomFile = asDicomFile(file);
          item.uids.add(uid);
          item.numbers.set(dicomFile, Number(value(elements, '00200013')));
          item.files.push(dicomFile);
          item.slices += Number(value(elements, '00280008')) || 1;
        }
      } else if (modality === 'SR') {
        // measurement reports hold annotations, others are text
        const template = elements['0040A504']?.value?.[0]?.['0040DB00'];
        if (template?.value?.[0] === '1500') {
          const evidence = elements['0040A375']?.value?.[0];
          const ref = evidence?.['00081115']?.value?.[0]?.['0020000E'];
          extras.push({file, ref: ref?.value?.[0]});
        } else {
          reports.push({
            id: uid, type: 'text', study,
            title: value(elements, '0008103E') || 'Text report',
            text: getSRContent(elements).toString()
          });
        }
      } else {
        continue;
      }
      studies.add(study);
    } catch (error) {
      failed++;
      console.warn('Unreadable file', error);
    }
  }

  const items = [...series.values()];
  for (const item of items) {
    item.files.sort((a, b) => item.numbers.get(a) - item.numbers.get(b));
  }
  for (const {file, ref} of extras) {
    const target = items.find((item) => item.seriesUid === ref);
    target?.extras.push(asDicomFile(file));
  }
  // loose files go with the study if there is only one
  const study = studies.size === 1 ? [...studies][0] : 'other';
  const copies = new Set();
  for (const file of pdfs) {
    const copy = `${file.name} ${file.size}`;
    if (copies.has(copy)) {
      continue;
    }
    copies.add(copy);
    reports.push({
      id: pathOf(file), type: 'pdf', study, title: file.name,
      blob: new Blob([file], {type: 'application/pdf'})
    });
  }
  // next to medical images, pictures are only previews of them
  if (items.length === 0) {
    for (const file of pictures) {
      items.push({
        id: pathOf(file), type: 'picture', study: 'other',
        title: file.name, blob: file
      });
    }
  }
  const unique = new Map(reports.map((report) => [report.id, report]));
  return {items: [...items, ...unique.values()], failed};
}

// transfer syntaxes whose pixels can be read as they are
const PLAIN_PIXELS = ['1.2.840.10008.1.2', '1.2.840.10008.1.2.1',
  '1.2.840.10008.1.2.1.99', '1.2.840.10008.1.2.2'];

let decoder;

// compressed pixels need the loader of dwv and its decoders
function decodeImage(file) {
  if (!decoder) {
    decoder = new App();
    const options = new AppOptions();
    options.viewOnFirstLoadItem = false;
    decoder.init(options);
  }
  const data = decoder.getDataController();
  return new Promise((resolve, reject) => {
    const end = () => {
      decoder.removeEventListener('loadend', end);
      const [id] = data.getDataIds();
      const image = id === undefined ? undefined : data.get(id).image;
      data.getDataIds().forEach((item) => data.remove(item));
      if (image) {
        resolve(image);
      } else {
        reject(new Error(`Cannot decode ${file.name}`));
      }
    };
    decoder.addEventListener('loadend', end);
    decoder.loadFiles([file]);
  });
}

/** Small picture of an item. Call one at a time. */
export async function createThumbnail(item) {
  let source;
  if (item.type === 'picture') {
    source = await createImageBitmap(item.blob);
  } else {
    const file = item.files[Math.floor(item.files.length / 2)];
    const elements = await parseDicom(file);
    const syntax = value(elements, '00020010') || PLAIN_PIXELS[0];
    const image = PLAIN_PIXELS.includes(syntax)
      ? demoCreateImage(elements) : await decodeImage(file);
    const size = image.getGeometry().getSize();
    source = document.createElement('canvas');
    source.width = size.get(0);
    source.height = size.get(1);
    const context = source.getContext('2d');
    const data = context.createImageData(source.width, source.height);
    demoCreateView(elements, image)
      .generateImageData(data, new Index([0, 0, 0]));
    context.putImageData(data, 0, 0);
  }
  const canvas = document.createElement('canvas');
  const scale = 144 / Math.max(source.width, source.height);
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
