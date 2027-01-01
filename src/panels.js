import {
  AnnotationGroupFactory,
  ChangeSegmentColourCommand,
  DeleteSegmentCommand,
  DicomWriter,
  DrawController,
  MaskFactory,
  MaskSegmentHelper,
  MaskSegmentViewHelper,
  RtStructFactory,
  SurfaceSegmentationFactory,
  getSegmentationCode,
  getUID,
  hexToRgb,
  rgbToHex
} from 'dwv';

/**
 * Lists of the measures and painted segments of the displayed series,
 * with their edition and saving.
 */

const COLOURS = ['#ff4d4f', '#40a9ff', '#73d13d', '#ffd666', '#b37feb',
  '#ff9c6e', '#5cdbd3', '#ff85c0'];

export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, attributes);
  node.append(...children);
  return node;
}

export function download(blob, name) {
  const link = el('a', {href: URL.createObjectURL(blob), download: name});
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function dicomBlob(elements) {
  return new Blob([new DicomWriter().getBuffer(elements)],
    {type: 'application/dicom'});
}

const newUids = () => {
  const uid = getUID();
  return {
    MediaStorageSOPInstanceUID: uid,
    SOPInstanceUID: uid,
    SeriesInstanceUID: getUID(),
    SeriesNumber: '1'
  };
};

const units = {'unit.mm': 'mm', 'unit.cm2': 'cm²', 'unit.degree': '°',
  'unit.mm.detector': 'mm (detector)', 'unit.cm2.detector': 'cm² (detector)'};

// 'stdDev' -> 'std dev'
const words = (name) => name.replace(/([A-Z])/g, ' $1').toLowerCase();

// default labels are templates such as '{length}'
const isTemplate = (text) => /\{\w+\}/.test(text ?? '');

function describe(annotation) {
  return Object.entries(annotation.quantification ?? {})
    .map(([name, item]) => {
      const number = typeof item?.value === 'number'
        ? item.value.toFixed(1) : item?.value;
      return number === undefined ? '' :
        `${words(name)} ${number} ${units[item.unit] ?? item.unit ?? ''}`;
    }).filter(Boolean).join(', ');
}

export class Panels {

  // what was drawn or painted and not saved yet
  #unsaved = {measures: false, paint: false};
  segment = 1;
  #viewer;
  #hidden = new Map();

  constructor(viewer) {
    this.#viewer = viewer;
    viewer.addEventListener('dataadd', (event) => this.#onData(event));
    for (const [kind, types] of [
      ['measures',
        ['annotationadd', 'annotationupdate', 'annotationremove']],
      ['paint', ['brushdraw', 'brushremove']]
    ]) {
      types.forEach((type) =>
        viewer.addEventListener(type, () => this.#unsaved[kind] = true));
    }
    for (const type of ['annotationadd', 'annotationupdate',
      'annotationremove', 'brushdraw', 'brushremove', 'labelschanged',
      'undo', 'redo']) {
      viewer.addEventListener(type, () => this.render());
    }
  }

  get dirty() {
    return this.#unsaved.measures || this.#unsaved.paint;
  }

  clear() {
    this.#unsaved = {measures: false, paint: false};
    this.segment = 1;
    this.#hidden.clear();
  }

  #ofType(key) {
    return this.#viewer.derivedIds.filter((id) => {
      const data = this.#viewer.data.get(id);
      return key === 'mask' ? data.image?.isMask() : data[key];
    });
  }

  get maskId() {
    return this.#ofType('mask').at(-1);
  }

  #newSegment(number) {
    return {
      number,
      algorithmType: 'MANUAL',
      algorithmName: undefined,
      label: `Area ${number}`,
      displayRGBValue: hexToRgb(COLOURS[(number - 1) % COLOURS.length]),
      displayValue: undefined,
      propertyCategoryCode: getSegmentationCode(),
      propertyTypeCode: getSegmentationCode(),
      trackingId: undefined,
      trackingUid: undefined
    };
  }

  // a mask was created by the brush: give it its first segment
  #onData(event) {
    const id = event.detail.dataid;
    const image = this.#viewer.data.get(id)?.image;
    if (!image?.isMask()) {
      return;
    }
    const helper = new MaskSegmentHelper(image);
    if (helper.getNumberOfSegments() === 0) {
      helper.addSegment(this.#newSegment(this.segment));
      this.#viewer.addDerived(id);
      this.useSegment(this.segment, id);
    }
    this.render();
  }

  /** Select the segment the brush paints. */
  useSegment(number, maskId = this.maskId) {
    this.segment = number;
    if (maskId) {
      const helper =
        new MaskSegmentHelper(this.#viewer.data.get(maskId).image);
      if (!helper.hasSegment(number)) {
        helper.addSegment(this.#newSegment(number));
      }
    }
    this.#viewer.app.setToolFeatures({
      selectedSegmentNumber: number,
      maskDataId: maskId,
      createMask: !maskId
    });
    this.render();
  }

  addSegment() {
    const numbers = this.#segments().map((item) => item.number);
    this.useSegment(Math.max(0, ...numbers) + 1);
  }

  #segments(id = this.maskId) {
    return id
      ? this.#viewer.data.get(id).image.getMeta().custom?.segments ?? [] : [];
  }

  #layers(kind, id) {
    const stage = this.#viewer.app.getStageController();
    return kind === 'draw'
      ? stage.getDrawLayersByDataId(id) : stage.getViewLayersByDataId(id);
  }

  #redraw(maskId) {
    for (const layer of this.#layers('view', maskId)) {
      layer.getViewController().setMaskViewHelper(this.#hidden.get(maskId));
    }
  }

  #addToUndo = (command) =>
    this.#viewer.app.getUndoController().addToUndoStack(command);

  // run an edit of the painted areas
  #edit(command) {
    command.execute();
    this.#addToUndo(command);
    this.#unsaved.paint = true;
  }

  #segmentRow(maskId, segment) {
    const image = this.#viewer.data.get(maskId).image;
    if (!this.#hidden.has(maskId)) {
      this.#hidden.set(maskId, new MaskSegmentViewHelper());
    }
    const helper = this.#hidden.get(maskId);
    const colour = el('input', {type: 'color', title: 'Colour',
      value: rgbToHex(segment.displayRGBValue)});
    colour.onchange = () => {
      this.#edit(new ChangeSegmentColourCommand(
        image, segment, hexToRgb(colour.value)));
    };
    const name = el('button', {className: 'name', textContent: segment.label,
      title: 'Paint this segment'});
    name.onclick = () => this.useSegment(segment.number, maskId);
    const show = el('input', {type: 'checkbox', title: 'Show',
      checked: !helper.isHidden(segment.number)});
    show.onchange = () => {
      if (show.checked) {
        helper.removeFromHidden(segment.number);
      } else {
        helper.addToHidden(segment.number);
      }
      this.#redraw(maskId);
    };
    const remove = el('button', {textContent: '✕', title: 'Delete'});
    remove.onclick = () => {
      this.#edit(new DeleteSegmentCommand(image, segment));
      this.render();
    };
    return el('li',
      {className: segment.number === this.segment ? 'active' : ''},
      show, colour, name, remove);
  }

  #annotationRow(id, annotation) {
    const group = this.#viewer.data.get(id).annotationGroup;
    const controller = new DrawController(group);
    const original = annotation.textExpr;
    const name = el('input', {type: 'text',
      value: isTemplate(original) ? '' : original ?? '',
      placeholder: 'Add a label', title: 'Label shown on the image'});
    name.onchange = () => controller.updateAnnotationWithCommand(
      annotation.trackingUid, {textExpr: original},
      {textExpr: name.value || original}, this.#addToUndo);
    const show = el('input', {type: 'checkbox', title: 'Show', checked: true});
    show.onchange = () => this.#layers('draw', id).forEach((layer) =>
      layer.setAnnotationVisibility(annotation.trackingUid, show.checked));
    const remove = el('button', {textContent: '✕', title: 'Delete'});
    remove.onclick = () => controller.removeAnnotationWithCommand(
      annotation.trackingUid, this.#addToUndo);
    return el('li', {}, show, name, remove,
      el('small', {textContent: describe(annotation)}));
  }

  saveAnnotations() {
    for (const [i, id] of this.#ofType('annotationGroup').entries()) {
      const group = this.#viewer.data.get(id).annotationGroup;
      if (group.getList().length === 0) {
        continue;
      }
      download(dicomBlob(new AnnotationGroupFactory().toDicom(group, {
        ...newUids(), SeriesDescription: 'Annotations'
      })), `annotations-${i + 1}.dcm`);
    }
    this.#unsaved.measures = false;
  }

  saveSegmentation(format) {
    const factories = {
      seg: MaskFactory,
      rtstruct: RtStructFactory,
      surface: SurfaceSegmentationFactory
    };
    const mask = this.#viewer.data.get(this.maskId).image;
    const source = this.#viewer.data.get(this.#viewer.dataId).image;
    download(dicomBlob(new factories[format]().toDicom(
      mask, this.#segments(), source, newUids())), `${format}.dcm`);
    this.#unsaved.paint = false;
  }

  render() {
    const annotations = document.getElementById('annotations');
    const segments = document.getElementById('segments');
    // do not rebuild a field being typed in
    if (annotations.contains(document.activeElement) &&
      document.activeElement.type === 'text') {
      return;
    }
    annotations.replaceChildren(...this.#ofType('annotationGroup')
      .flatMap((id) => this.#viewer.data.get(id).annotationGroup.getList()
        .map((item) => this.#annotationRow(id, item))));
    const maskId = this.maskId;
    segments.replaceChildren(...this.#segments()
      .map((item) => this.#segmentRow(maskId, item)));
    document.getElementById('save-annotations').disabled =
      annotations.childElementCount === 0;
    for (const button of document.querySelectorAll('[data-save]')) {
      button.disabled = segments.childElementCount === 0;
    }
  }

} // class Panels
