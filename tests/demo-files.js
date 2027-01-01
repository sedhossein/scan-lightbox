/**
 * Made-up scans of a leg like shape, to try the app without own files.
 * Nothing here comes from a real person.
 */

const encoder = new TextEncoder();
const LONG_VRS = ['OB', 'OW', 'SQ', 'UN'];

// one explicit VR little endian data element
function element(group, tag, vr, value) {
  let bytes;
  if (vr === 'US') {
    bytes = new Uint8Array(new Uint16Array([value]).buffer);
  } else if (typeof value === 'string') {
    bytes = encoder.encode(value);
  } else {
    bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  const length = bytes.length + bytes.length % 2;
  const long = LONG_VRS.includes(vr);
  const result = new Uint8Array((long ? 12 : 8) + length);
  const view = new DataView(result.buffer);
  view.setUint16(0, group, true);
  view.setUint16(2, tag, true);
  result.set(encoder.encode(vr), 4);
  if (long) {
    view.setUint32(8, length, true);
  } else {
    view.setUint16(6, length, true);
  }
  result.set(bytes, long ? 12 : 8);
  // text is padded with a space, except unique identifiers
  if (bytes.length % 2 && typeof value === 'string' && vr !== 'UI') {
    result[result.length - 1] = 32;
  }
  return result;
}

const root = '1.2.826.0.1.3680043.10.999';

// one run length encoded frame of 16 bit pixels: high bytes, then low bytes
function rle(pixels) {
  const segments = [1, 0].map((half) => {
    const bytes = new Uint8Array(pixels.buffer).filter(
      (_, i) => i % 2 === half);
    const runs = [];
    for (let i = 0; i < bytes.length; i += 128) {
      const run = bytes.subarray(i, i + 128);
      runs.push(run.length - 1, ...run);
    }
    return runs.length % 2 ? [...runs, 0] : runs;
  });
  const header = new Uint32Array(16);
  header.set([2, 64, 64 + segments[0].length]);
  return [...new Uint8Array(header.buffer), ...segments.flat()];
}

// an item of encapsulated pixel data
function item(tag, bytes = []) {
  const result = new Uint8Array(8 + bytes.length);
  const view = new DataView(result.buffer);
  view.setUint16(0, 0xFFFE, true);
  view.setUint16(2, tag, true);
  view.setUint32(4, bytes.length, true);
  result.set(bytes, 8);
  return result;
}

function compressedPixels(pixels) {
  const start = element(0x7FE0, 0x0010, 'OB', new Uint8Array(0));
  // unknown length, the items follow
  new DataView(start.buffer).setUint32(8, 0xFFFFFFFF, true);
  return [start, item(0xE000), item(0xE000, rle(pixels)), item(0xE0DD)];
}

// a report saved as a scan file
export function documentFile(name, title, content) {
  const uid = `${root}.77.1`;
  const meta = element(2, 0x0010, 'UI', '1.2.840.10008.1.2.1');
  return new File([
    new Uint8Array(128), encoder.encode('DICM'),
    element(2, 0x0000, 'UL', new Uint32Array([meta.length])), meta,
    element(8, 0x0018, 'UI', uid),
    element(8, 0x0060, 'CS', 'DOC'),
    element(0x20, 0x000D, 'UI', `${root}.1`),
    element(0x42, 0x0010, 'ST', title),
    element(0x42, 0x0011, 'OB', content)
  ], name, {type: 'application/dicom'});
}

export function dicomFile(name, info, columns, rows, pixels) {
  const uid = `${root}.${info.series}.${info.number}`;
  const imageClass = '1.2.840.10008.5.1.4.1.1.2';
  const meta = [
    element(2, 0x0002, 'UI', imageClass),
    element(2, 0x0003, 'UI', uid),
    element(2, 0x0010, 'UI',
      info.rle ? '1.2.840.10008.1.2.5' : '1.2.840.10008.1.2.1')
  ];
  const metaLength = meta.reduce((sum, item) => sum + item.length, 0);
  const text = (group, tag, vr, value) => element(group, tag, vr, value);
  const parts = [
    new Uint8Array(128), encoder.encode('DICM'),
    element(2, 0x0000, 'UL', new Uint32Array([metaLength])), ...meta,
    text(8, 0x0016, 'UI', imageClass),
    text(8, 0x0018, 'UI', uid),
    text(8, 0x0020, 'DA', '20250101'),
    text(8, 0x0060, 'CS', info.modality),
    text(8, 0x103E, 'LO', info.title),
    text(0x10, 0x0010, 'PN', 'Demo^Person'),
    text(0x10, 0x0020, 'LO', 'DEMO'),
    text(0x18, 0x0015, 'CS', 'KNEE'),
    text(0x20, 0x000D, 'UI', `${root}.${info.study}`),
    text(0x20, 0x000E, 'UI', `${root}.${info.series}`),
    text(0x20, 0x0013, 'IS', String(info.number)),
    text(0x20, 0x0032, 'DS', `0\\0\\${info.position}`),
    text(0x20, 0x0037, 'DS', '1\\0\\0\\0\\1\\0'),
    element(0x28, 0x0002, 'US', 1),
    text(0x28, 0x0004, 'CS', 'MONOCHROME2'),
    ...info.frames ? [text(0x28, 0x0008, 'IS', String(info.frames))] : [],
    element(0x28, 0x0010, 'US', rows),
    element(0x28, 0x0011, 'US', columns),
    text(0x28, 0x0030, 'DS', `${info.spacing}\\${info.spacing}`),
    element(0x28, 0x0100, 'US', 16),
    element(0x28, 0x0101, 'US', 16),
    element(0x28, 0x0102, 'US', 15),
    element(0x28, 0x0103, 'US', 1),
    text(0x28, 0x1050, 'DS', String(info.window[0])),
    text(0x28, 0x1051, 'DS', String(info.window[1])),
    ...info.rle
      ? compressedPixels(pixels)
      : [element(0x7FE0, 0x0010, 'OW', pixels)]
  ];
  return new File(parts, name, {type: 'application/dicom'});
}

// smooth pseudo random texture
const noise = (x, y, z) =>
  Math.sin(x * 0.31 + Math.sin(y * 0.17)) *
  Math.sin(y * 0.29 + Math.sin(z * 0.23)) * Math.sin(z * 0.19 + x * 0.07);

// what is at a point of the shape, x y from -1 to 1, z from 0 to 1
function tissue(x, y, z) {
  const width = 0.72 - 0.16 * Math.sin(z * Math.PI);
  const body = Math.hypot(x / width, y / (width * 0.95));
  if (body > 1) {
    return 'air';
  }
  const joint = Math.exp(-(((z - 0.5) / 0.17) ** 2));
  const big = Math.hypot((x + 0.06) / (0.2 + 0.2 * joint),
    (y - 0.02) / (0.18 + 0.13 * joint));
  const small = Math.hypot((x - 0.36) / 0.085, (y - 0.12) / 0.085);
  const gap = Math.abs(z - 0.5) < 0.022;
  if (!gap && (big < 1 || (z < 0.47 && small < 1))) {
    return big < 0.82 || small < 0.6 ? 'marrow' : 'bone';
  }
  const cap = Math.hypot((x + 0.04) / 0.15, (y + 0.37) / 0.08);
  if (cap < 1 && Math.abs(z - 0.56) < 0.09) {
    return cap < 0.7 ? 'marrow' : 'bone';
  }
  return body > 0.9 ? 'fat' : 'muscle';
}

const ctValues = {
  air: -1000, fat: -90, muscle: 45, marrow: 260, bone: 1300};
const mrValues = {
  air: 10, fat: 900, muscle: 320, marrow: 700, bone: 60};

function stack(info, values, size, count, grain) {
  const files = [];
  for (let k = 0; k < count; k++) {
    const pixels = new Int16Array(size * size);
    const z = k / (count - 1);
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const x = 2 * i / size - 1;
        const y = 2 * j / size - 1;
        const kind = tissue(x, y, z);
        pixels[j * size + i] = values[kind] +
          (kind === 'air' ? 0 : grain * noise(i, j, k * 5));
      }
    }
    files.push(dicomFile(`IM${String(k).padStart(4, '0')}`,
      {...info, number: k + 1, position: k * info.gap},
      size, size, pixels));
  }
  return files;
}

// a projection of the shape, as an x-ray
function xray(info, side) {
  const columns = 600;
  const rows = 900;
  const pixels = new Int16Array(columns * rows);
  const density = {air: 0, fat: 8, muscle: 12, marrow: 34, bone: 95};
  for (let j = 0; j < rows; j++) {
    const z = 1 - j / (rows - 1);
    for (let i = 0; i < columns; i++) {
      const across = 2 * i / columns - 1;
      let sum = 0;
      for (let d = -40; d < 40; d++) {
        const depth = d / 40;
        const kind = side
          ? tissue(depth, across, z) : tissue(across, depth, z);
        sum += density[kind];
      }
      pixels[j * columns + i] = sum + 12 * noise(i, j, 3);
    }
  }
  return dicomFile(side ? 'XR2' : 'XR1', info, columns, rows, pixels);
}

// a one page PDF with a few lines of text
function report() {
  const lines = ['Demo report', '',
    'These are made-up pictures, not a real person.',
    'Use them to try zooming, measuring and painting.'];
  const content = lines.map((line, i) =>
    `BT /F1 ${i ? 13 : 22} Tf 60 ${760 - i * 28} Td (${line}) Tj ET`)
    .join('\n');
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R' +
      '/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const start = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\n` +
    `startxref\n${start}\n%%EOF`;
  return new File([pdf], 'demo-report.pdf', {type: 'application/pdf'});
}

export function demoFiles() {
  const ct = {study: 1, modality: 'CT', spacing: 0.7, gap: 2,
    window: [300, 1500]};
  const mr = {study: 2, modality: 'MR', spacing: 0.7, gap: 3,
    window: [500, 1100]};
  const cr = {study: 3, modality: 'CR', spacing: 0.3, gap: 1,
    window: [1600, 3200], number: 1, position: 0};
  return [
    xray({...cr, series: 31, title: 'Knee front'}, false),
    xray({...cr, series: 32, title: 'Knee side'}, true),
    ...stack({...ct, series: 11, title: 'Knee detail'}, ctValues, 256, 90, 35),
    ...stack({...mr, series: 21, title: 'Knee soft tissue'},
      mrValues, 256, 40, 70),
    report()
  ];
}
