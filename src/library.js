import {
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

async function unzip(file) {
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  return Promise.all(entries.map(async (entry) =>
    new File([await entry.async('uint8array')],
      entry.name.split('/').pop())));
}

const pathOf = (file) => file.webkitRelativePath || file.name;

export async function readFiles(input, onProgress) {
  const files = [];
  for (const file of input) {
    if (extension(file.name) === 'zip') {
      onProgress(`Unzipping ${file.name}`);
      files.push(...await unzip(file));
    } else {
      files.push(file);
    }
  }
  files.sort((a, b) => pathOf(a).localeCompare(pathOf(b)));

  const series = new Map();
  const reports = [];
  const extras = [];
  const pictures = [];
  const pdfs = [];
  const studies = new Set();
  let failed = 0;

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
      const elements = await parseDicom(file);
      if (!elements || file.name.toUpperCase() === 'DICOMDIR') {
        continue;
      }
      const study = value(elements, '0020000D');
      const uid = value(elements, '00080018');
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
        const seriesUid = value(elements, '0020000E');
        const localizer =
          elements['00080008']?.value?.includes('LOCALIZER') ? '-loc' : '';
        const key = `${seriesUid}${localizer}`;
        let item = series.get(key);
        if (!item) {
          item = {
            id: key, type: 'images', study, seriesUid, modality,
            title: value(elements, '0008103E') || 'Images',
            bodyPart: value(elements, '00180015'),
            date: value(elements, '00080020'),
            files: [], extras: [], numbers: new Map()
          };
          series.set(key, item);
        }
        if (!item.numbers.has(uid)) {
          const dicomFile = asDicomFile(file);
          item.numbers.set(uid, Number(value(elements, '00200013')));
          item.numbers.set(dicomFile, item.numbers.get(uid));
          item.files.push(dicomFile);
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
  for (const file of pdfs) {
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
  return {items: [...items, ...reports], failed};
}

export async function createThumbnail(item) {
  let source;
  if (item.type === 'picture') {
    source = await createImageBitmap(item.blob);
  } else {
    const elements =
      await parseDicom(item.files[Math.floor(item.files.length / 2)]);
    const image = demoCreateImage(elements);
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
