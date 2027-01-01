import {getAsSimpleTagValues, luts} from 'dwv';
import {
  readFiles, createThumbnail, parseDicom, withPath
} from './library.js';
import {Viewer, shapes} from './viewer.js';
import {Panels, download, el} from './panels.js';
import './style.css';

const bodyParts = {KNIE: 'Knee', KNEE: 'Knee', POLS: 'Wrist',
  WHOLEBODY: 'Whole body'};
const modalities = {CR: 'X-ray', DX: 'X-ray', CT: 'CT', MR: 'MRI'};

const colourNames = {plain: 'Grey', invPlain: 'Inverted',
  rainbow: 'Rainbow', hot: 'Hot', hot_iron: 'Hot iron', pet: 'PET',
  hot_metal_blue: 'Hot metal', pet_20step: 'PET steps'};

// names of the contrast presets: 'WINDOW1', 'Default0'...
const presetName = (name) => {
  const fromFile = /^(window|default)(\d*)$/i.exec(name);
  return fromFile
    ? `From the scan ${Number(fromFile[2] || 0) +
      (fromFile[1].toLowerCase() === 'default' ? 1 : 0)}`
    : name[0].toUpperCase() + name.slice(1);
};

const $ = (id) => document.getElementById(id);
const all = (selector) => document.querySelectorAll(selector);

const viewer = new Viewer($('stage'));
const panels = new Panels(viewer);

let items = [];
let selected;
let objectUrl;
let generation = 0;
let opening = 0;
// what to tell about the opened files
let notice = '';
let playing;
// closed at first on small screens
const startOpen = () => !matchMedia('(max-width: 700px)').matches;
let panelOpen = startOpen();
const defaults = new Map([...all('#panel input, #panel select')]
  .map((input) => [input, [input.value, input.checked]]));

const images = () => items.filter((item) =>
  item.type === 'images');
const isImage = () =>
  selected?.type === 'images' && viewer.dataId !== undefined;

function studyTitle(group) {
  const image = group.find((item) => item.type === 'images');
  if (!image) {
    return group.some((item) => item.type === 'picture')
      ? 'Pictures' : 'Documents';
  }
  const date = image.date.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3');
  return [bodyParts[image.bodyPart] ?? image.bodyPart,
    modalities[image.modality] ?? image.modality, date]
    .filter(Boolean).join(' · ');
}

function stopPlaying() {
  clearInterval(playing);
  playing = undefined;
  $('play').textContent = '▶';
}

function togglePlay() {
  if (playing) {
    stopPlaying();
  } else if (viewer.maximumSlice() > 0) {
    $('play').textContent = '❚❚';
    playing = setInterval(() => viewer.setSlice(
      (viewer.slice() + 1) % (viewer.maximumSlice() + 1)), 100);
  }
}

/** Refresh the overlay and the slice bar. */
function updatePosition(value) {
  if (!isImage()) {
    return;
  }
  const max = viewer.maximumSlice();
  const slice = viewer.slice();
  $('slices').hidden = max === 0;
  $('slice').max = max;
  $('slice').value = slice;
  $('slice-text').textContent = `${slice + 1} / ${max + 1}`;
  const controller = viewer.controller();
  const wl = controller?.getWindowLevel?.();
  const lines = [selected.title];
  if (max > 0) {
    lines.push(`Slice ${slice + 1} / ${max + 1}`);
  }
  if (wl) {
    lines.push(`Level ${Math.round(wl.center)}  Width ${Math.round(wl.width)}`);
  }
  if (value !== undefined) {
    lines.push(`Value ${Math.round(value * 100) / 100}`);
  }
  $('info').textContent = lines.join('\n');
  $('zoom-level').textContent = `${Math.round(viewer.zoomLevel() * 100)}%`;
}

function updateControls() {
  const image = isImage();
  for (const id of ['toolbar', 'stage', 'info']) {
    $(id).hidden = !image;
  }
  $('panel').hidden = !image || !panelOpen;
  document.body.classList.toggle('has-panel', image && panelOpen);
  $('panel-toggle').setAttribute('aria-pressed', panelOpen);
  if (!image) {
    $('slices').hidden = true;
    return;
  }
  const stack = viewer.maximumSlice() > 0;
  for (const button of all('[data-tool]')) {
    const tool = button.dataset.tool;
    button.classList.toggle('active', tool === viewer.tool);
    button.disabled = (tool === 'Scroll' && !stack) ||
      (tool === 'Opacity' && viewer.layout !== 'overlay');
  }
  for (const box of all('[data-for]')) {
    box.hidden = box.dataset.for !== viewer.tool;
  }
  const controller = viewer.controller();
  const presets = controller.getWindowLevelPresetsNames?.() ?? [];
  $('preset').replaceChildren(...presets.map(
    (name) => new Option(presetName(name), name)));
  $('preset').value = controller.getCurrentWindowPresetName?.() ?? '';
  const single = images().length < 2;
  for (const option of $('layout').options) {
    option.disabled = (option.value === 'mpr' && viewer.depth() < 3) ||
      (['side', 'overlay'].includes(option.value) && single);
  }
  $('layout').value = viewer.layout;
  const two = ['side', 'overlay'].includes(viewer.layout);
  $('other-label').hidden = !two;
  $('sync-label').hidden = viewer.layout !== 'side';
  // marks would not follow a rotated volume
  const marked = viewer.derivedIds.length > 0;
  for (const button of all('[data-rotate]')) {
    button.disabled = viewer.depth() < 3 || marked;
  }
  $('colourmap').value = controller.getColourMap?.() ?? 'plain';
  updatePosition();
  panels.render();
}

function setTool(name) {
  viewer.setTool(name);
  if (name === 'Draw') {
    viewer.app.setToolFeatures({
      shapeName: $('shape').value, shapeColour: $('shape-colour').value});
  } else if (name === 'Brush') {
    viewer.app.setToolFeatures({
      brushMode: $('brush-mode').value,
      brushSize: Number($('brush-size').value)});
    panels.useSegment(panels.segment);
  } else if (name === 'Floodfill') {
    viewer.app.setToolFeatures({shapeColour: $('shape-colour').value});
  }
  if (['Draw', 'Brush', 'Floodfill', 'Livewire'].includes(name)) {
    panelOpen = startOpen();
  }
  updateControls();
}

/** Display the selected series in the wanted layout. */
async function showImages(layout) {
  const item = selected;
  const current = ++generation;
  stopPlaying();
  const other = ['side', 'overlay'].includes(layout)
    ? images().find((entry) => entry.id === $('other').value) : undefined;
  $('status').textContent = 'Loading…';
  try {
    await viewer.show(item, layout, other, (percent) => {
      if (current === generation && percent < 100) {
        $('status').textContent = `Loading ${Math.round(percent)}%`;
      }
    });
    if (current !== generation) {
      return;
    }
    $('status').textContent = notice;
    $('threshold').value = 0;
    updateControls();
    const stack = viewer.maximumSlice() > 0;
    if (stack) {
      viewer.setSlice(Math.floor(viewer.maximumSlice() / 2));
    }
    setTool(stack ? 'Scroll' : 'ZoomAndPan');
  } catch (error) {
    console.error(error);
    if (current === generation) {
      $('status').textContent = `Could not open this scan: ${error.message}`;
    }
  }
}

function select(item) {
  document.body.classList.remove('list-open');
  selected = item;
  generation++;
  stopPlaying();
  for (const button of all('.item')) {
    button.classList.toggle('active', button.item === item);
  }
  URL.revokeObjectURL(objectUrl);
  objectUrl = item.blob ? URL.createObjectURL(item.blob) : undefined;
  $('empty').hidden = true;
  $('status').textContent = notice;
  $('pdf').hidden = item.type !== 'pdf';
  $('picture').hidden = item.type !== 'picture';
  $('text').hidden = item.type !== 'text';
  $('text').textContent = item.text ?? '';
  $('pdf').src = item.type === 'pdf' ? objectUrl : 'about:blank';
  // phones do not show a pdf inside a page
  $('pdf-open').hidden = item.type !== 'pdf';
  if (item.type === 'pdf') {
    $('pdf-open').href = objectUrl;
  }
  if (item.type === 'picture') {
    $('picture').src = objectUrl;
  }
  if (item.type === 'images') {
    for (const id of ['toolbar', 'panel']) {
      $(id).hidden = true;
    }
    $('stage').hidden = false;
    // scans of the same exam first: they share positions, others may not
    const others = images().filter((entry) => entry !== item).sort((a, b) =>
      (b.study === item.study) - (a.study === item.study));
    $('other').replaceChildren(...others
      .map((entry, i) => new Option(`${i + 1}. ${entry.title}`, entry.id)));
    showImages('single');
  } else {
    updateControls();
  }
}

async function showList(session) {
  const groups = new Map();
  for (const item of items) {
    const key = item.study;
    groups.set(key, [...groups.get(key) ?? [], item]);
  }
  const pending = [];
  $('list').replaceChildren(...[...groups.values()].flatMap((group) => [
    el('h2', {textContent: studyTitle(group)}),
    ...group.map((item) => {
      const picture = el('span', {className: 'thumbnail'});
      const detail = {
        pdf: 'PDF report', text: 'Text report', picture: 'Picture'
      }[item.type] ??
        (item.slices === 1 ? '1 image' : `${item.slices} ${
          item.files.length === 1 ? 'frames' : 'slices'}`);
      const button = el('button', {className: 'item', item}, picture,
        el('span', {}, item.title, el('small', {textContent: detail})));
      button.onclick = () => select(item);
      if (item.type === 'images' || item.type === 'picture') {
        pending.push([item, picture]);
      } else {
        picture.textContent = item.type === 'pdf' ? 'PDF' : 'TXT';
      }
      return button;
    })
  ]));
  return async () => {
    for (const [item, picture] of pending) {
      if (session !== items) {
        return;
      }
      try {
        picture.replaceChildren(await createThumbnail(item));
      } catch (error) {
        console.warn('No thumbnail', error);
        picture.textContent = item.modality ?? '?';
      }
    }
  };
}

/** Forget the opened files, the edits and the settings. */
function reset() {
  generation++;
  opening++;
  notice = '';
  stopPlaying();
  viewer.clear();
  panels.clear();
  items = [];
  selected = undefined;
  panelOpen = startOpen();
  for (const [input, [value, checked]] of defaults) {
    input.value = value;
    input.checked = checked;
  }
  URL.revokeObjectURL(objectUrl);
  $('list').replaceChildren();
  $('tags').close();
  for (const id of ['pdf', 'picture', 'text', 'pdf-open', 'credit']) {
    $(id).hidden = true;
  }
  $('pdf').src = 'about:blank';
  $('empty').hidden = false;
  document.body.classList.add('start');
  $('status').textContent = '';
  updateControls();
}

/** Open new files in place of everything. */
async function open(files) {
  if (files.length === 0 || (panels.dirty && !confirm(
    'Unsaved measures or paint will be lost. Open the new files?'))) {
    return;
  }
  reset();
  // something else may be opened while this is read
  const session = opening;
  const status = (text) => {
    if (session === opening) {
      $('status').textContent = text;
    }
  };
  document.body.classList.remove('start');
  $('empty').hidden = true;
  try {
    const result = await readFiles(files, status);
    if (session !== opening) {
      return;
    }
    items = result.items;
    const skipped = result.failed === 1
      ? '1 file could not be read'
      : `${result.failed} files could not be read`;
    notice = result.failed ? skipped : '';
    status(notice);
    if (items.length === 0) {
      reset();
      $('status').textContent = 'No scan or report found there' +
        (result.failed ? `, ${skipped}` : '');
      return;
    }
    const thumbnails = await showList(items);
    select(images()[0] ?? items[0]);
    await thumbnails();
  } catch (error) {
    console.error(error);
    status(`Could not read the files: ${error.message}`);
  }
}

// files of a dropped folder
async function walkEntry(entry, path, result) {
  if (entry.isFile) {
    const file = await new Promise((ok, ko) => entry.file(ok, ko));
    result.push(withPath(file, path + file.name));
  } else {
    const reader = entry.createReader();
    let children;
    do {
      children = await new Promise((ok, ko) => reader.readEntries(ok, ko));
      for (const child of children) {
        await walkEntry(child, `${path}${entry.name}/`, result);
      }
    } while (children.length > 0);
  }
}

// files of a chosen folder
async function walkHandle(folder, path, result) {
  for await (const entry of folder.values()) {
    if (entry.kind === 'file') {
      result.push(
        withPath(await entry.getFile(), `${path}${entry.name}`));
    } else {
      await walkHandle(entry, `${path}${entry.name}/`, result);
    }
  }
}

// files found while searching a folder or a drop
async function openFound(find) {
  $('status').textContent = 'Looking for files…';
  try {
    const files = await find();
    $('status').textContent =
      files.length === 0 ? 'There are no files there' : '';
    await open(files);
  } catch (error) {
    console.error(error);
    $('status').textContent = `Could not read the folder: ${error.message}`;
  }
}

// the folder picker of Chrome and Edge reads the files in place, the folder
// field of other browsers calls it an upload
async function chooseFolder() {
  if (!window.showDirectoryPicker) {
    $('folder-input').click();
    return;
  }
  let folder;
  try {
    folder = await window.showDirectoryPicker();
  } catch (error) {
    // not allowed in some embedded pages
    if (error.name !== 'AbortError') {
      $('folder-input').click();
    }
    return;
  }
  await openFound(async () => {
    const files = [];
    await walkHandle(folder, `${folder.name}/`, files);
    return files;
  });
}

// a folder given to `npm start`, served by the local server
async function openLocalFolder() {
  await openFound(async () => {
    const paths = await (await fetch('__local__/files')).json();
    const files = [];
    let next = 0;
    const worker = async () => {
      while (next < paths.length) {
        const index = next++;
        const response = await fetch(`__local__/file/${index}`);
        if (!response.ok) {
          throw new Error(`cannot read ${paths[index]}`);
        }
        files[index] = withPath(new File([await response.blob()],
          paths[index].split('/').pop()), paths[index]);
        $('status').textContent = `Reading ${index + 1} / ${paths.length}`;
      }
    };
    await Promise.all(Array.from({length: 6}, worker));
    return files;
  });
}

// the online demo starts with example scans, until the visitor opens others
async function openDemo(url) {
  const session = opening;
  $('status').textContent = 'Loading example scans…';
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`${response.status} for ${url}`);
    }
    const blob = await response.blob();
    // the visitor may have opened something meanwhile
    if (session !== opening) {
      return;
    }
    const opened = open([new File([blob], 'example.zip')]);
    $('credit').hidden = false;
    await opened;
  } catch (error) {
    console.warn('No example scans', error);
    if (session === opening) {
      $('status').textContent = '';
    }
  }
}

function filter(name, args = {}) {
  const tool = viewer.tool;
  viewer.setTool('Filter');
  viewer.app.setToolFeatures({
    filterName: name, runArgs: {dataId: viewer.dataId, ...args}, run: true});
  viewer.setTool(tool);
  updateControls();
}

async function showTags() {
  const elements = await parseDicom(selected.files[0]);
  // the pixels are not a detail, and large
  delete elements['7FE00010'];
  const rows = Object.entries(getAsSimpleTagValues(elements))
    .map(([name, value]) => el('tr', {},
      el('td', {textContent: name}),
      el('td', {textContent: JSON.stringify(value)?.slice(0, 200) ?? ''})));
  $('tag-rows').replaceChildren(...rows);
  $('tag-search').value = '';
  $('tags').showModal();
}

function setup() {
  for (const input of [$('folder-input'), $('files-input')]) {
    input.addEventListener('change', () => {
      const files = [...input.files];
      input.value = '';
      open(files);
    });
  }
  for (const button of all('[data-open="folder"]')) {
    button.onclick = chooseFolder;
  }
  for (const button of all('[data-open="files"]')) {
    button.onclick = () => $('files-input').click();
  }
  $('help-button').onclick = () => $('help').showModal();
  $('list-toggle').onclick = () => document.body.classList.toggle('list-open');
  $('start-over').onclick = () => {
    if (!panels.dirty || confirm('Unsaved measures or paint will be lost.')) {
      reset();
    }
  };
  addEventListener('beforeunload', (event) => {
    if (panels.dirty) {
      event.preventDefault();
    }
  });

  const hasFiles = (event) => event.dataTransfer.types.includes('Files');
  addEventListener('dragover', (event) => {
    if (hasFiles(event)) {
      event.preventDefault();
      document.body.classList.add('dragging');
    }
  });
  addEventListener('dragleave', (event) => {
    if (!event.relatedTarget) {
      document.body.classList.remove('dragging');
    }
  });
  addEventListener('drop', (event) => {
    if (!hasFiles(event)) {
      return;
    }
    event.preventDefault();
    document.body.classList.remove('dragging');
    // the entries are only there during the event
    const entries = [...event.dataTransfer.items]
      .map((item) => item.webkitGetAsEntry()).filter(Boolean);
    openFound(async () => {
      const files = [];
      for (const entry of entries) {
        await walkEntry(entry, '', files);
      }
      return files;
    });
  });

  for (const button of all('[data-tool]')) {
    button.onclick = () => setTool(button.dataset.tool);
  }
  const zoom = (factor) => {
    viewer.zoomBy(factor);
    updatePosition();
  };
  $('zoom-in').onclick = () => zoom(1.35);
  $('zoom-out').onclick = () => zoom(1 / 1.35);
  $('fit').onclick = () => {
    viewer.fit();
    updatePosition();
  };
  $('reset').onclick = () => {
    viewer.fit();
    viewer.app.getStageController().resetViews();
    updateControls();
  };
  $('undo').onclick = () => viewer.app.getUndoController().undo();
  $('redo').onclick = () => viewer.app.getUndoController().redo();
  $('panel-toggle').onclick = () => {
    panelOpen = !panelOpen;
    updateControls();
  };

  $('shape').replaceChildren(...Object.entries(shapes)
    .map(([value, text]) => new Option(text, value)));
  defaults.set($('shape'), [$('shape').value]);
  for (const id of ['shape', 'shape-colour', 'brush-mode', 'brush-size']) {
    $(id).onchange = () => setTool(viewer.tool);
  }
  $('add-segment').onclick = () => panels.addSegment();

  $('layout').onchange = () => showImages($('layout').value);
  $('other').onchange = () => showImages(viewer.layout);
  $('sync').onchange = () => viewer.setSync($('sync').checked);
  $('preset').onchange = () => {
    viewer.controller().setWindowLevelPreset($('preset').value);
    updatePosition();
  };
  $('colourmap').replaceChildren(...Object.keys(luts)
    .map((name) => new Option(colourNames[name] ?? name, name)));
  defaults.set($('colourmap'), [$('colourmap').value]);
  $('colourmap').onchange = () =>
    viewer.controller().setColourMap($('colourmap').value);
  $('invert').onclick = () => {
    $('colourmap').value =
      $('colourmap').value === 'invPlain' ? 'plain' : 'invPlain';
    $('colourmap').onchange();
  };
  $('print').onclick = async () => {
    const url = URL.createObjectURL(await viewer.snapshot());
    $('print-image').onload = () => print();
    $('print-image').src = url;
  };
  $('smoothing').onchange = () => viewer.setSmoothing($('smoothing').checked);
  for (const button of all('[data-rotate]')) {
    button.onclick = () => {
      try {
        viewer.rotate(button.dataset.rotate);
        updateControls();
      } catch (error) {
        console.error(error);
        $('status').textContent = 'This scan cannot be rotated';
      }
    };
  }
  for (const button of all('[data-filter]')) {
    button.onclick = () => filter(button.dataset.filter);
  }
  $('threshold').onchange = () => {
    const image = viewer.data.get(viewer.dataId).image;
    const {min, max} = image.getRescaledDataRange();
    filter('Threshold',
      {min: min + (max - min) * $('threshold').value / 100, max});
  };

  $('save-annotations').onclick = () => panels.saveAnnotations();
  for (const button of all('[data-save]')) {
    button.onclick = () => {
      try {
        panels.saveSegmentation(button.dataset.save);
      } catch (error) {
        console.error(error);
        $('status').textContent = `Could not save: ${error.message}`;
      }
    };
  }
  $('export').onclick = async () =>
    download(await viewer.snapshot(), 'scan.png');
  $('show-tags').onclick = showTags;
  $('tag-search').oninput = () => {
    const text = $('tag-search').value.toLowerCase();
    for (const row of all('#tag-rows tr')) {
      row.hidden = !row.textContent.toLowerCase().includes(text);
    }
  };

  $('slice').oninput = () => viewer.setSlice(Number($('slice').value));
  $('play').onclick = togglePlay;

  viewer.addEventListener('positionchange',
    (event) => updatePosition(event.detail.value?.[2]));
  viewer.addEventListener('wlchange', () => updatePosition());
  viewer.addEventListener('zoomchange', () => updatePosition());

  addEventListener('keydown', (event) => {
    if (!isImage() || $('tags').open ||
      ['INPUT', 'SELECT'].includes(event.target.tagName) ||
      // space presses the focused button
      (event.key === ' ' && event.target.tagName === 'BUTTON')) {
      return;
    }
    const command = event.ctrlKey || event.metaKey;
    const actions = command ? {
      z: () => $(event.shiftKey ? 'redo' : 'undo').click(),
      y: () => $('redo').click()
    } : {
      ArrowUp: () => viewer.setSlice(viewer.slice() - 1),
      ArrowDown: () => viewer.setSlice(viewer.slice() + 1),
      '+': () => zoom(1.35),
      '=': () => zoom(1.35),
      '-': () => zoom(1 / 1.35),
      0: () => $('fit').click(),
      ' ': togglePlay
    };
    const action = actions[event.key.length === 1
      ? event.key.toLowerCase() : event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  });
}

setup();
if (document.querySelector('meta[name="local-folder"]')) {
  openLocalFolder();
}
const demo = document.querySelector('meta[name="demo"]');
if (demo) {
  openDemo(demo.content);
}
