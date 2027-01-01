import {
  App,
  AppOptions,
  ToolConfig,
  ViewConfig,
  Point2D,
  Matrix33,
  Orientation
} from 'dwv';
import Konva from 'konva';

/**
 * Wrapper around the dwv application: keeps the loaded series, displays
 * them in the chosen layout and handles sharp rendering and smooth zoom.
 */

// one canvas pixel per screen pixel: dwv sizes its canvases in layout
// pixels, so layer groups are laid out enlarged and then scaled down.
// (capped: phones with a ratio of 3 run out of canvas memory)
const ratio = Math.min(window.devicePixelRatio || 1, 2);
Konva.pixelRatio = 1;

export const shapes = {
  Ruler: 'Ruler',
  Arrow: 'Arrow',
  Rectangle: 'Rectangle',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  Protractor: 'Angle',
  Roi: 'Region',
  Bidimensional: 'Length and width'
};

export const filters = {Sharpen: 'Sharpen', Sobel: 'Edges',
  Threshold: 'Threshold'};

// max number of series kept in memory, the edited ones are always kept
const CACHE_SIZE = 3;

export class Viewer extends EventTarget {

  app = new App();
  stageDiv;
  // loaded series: item id -> {dataId, derived: Set of data ids}
  #cache = new Map();
  #current;
  #layout = 'single';
  #tool = 'Scroll';
  #smoothing = true;
  #zoom = new Map();
  #queue = Promise.resolve();
  // changes each time everything is forgotten
  #session = 0;
  #sync = true;
  #resizeObserver;

  constructor(stageDiv) {
    super();
    this.stageDiv = stageDiv;
    stageDiv.style.setProperty('--ratio', ratio);
    const options = new AppOptions();
    options.tools = {
      Scroll: new ToolConfig(),
      ZoomAndPan: new ToolConfig(),
      WindowLevel: new ToolConfig(),
      Opacity: new ToolConfig(),
      Draw: new ToolConfig(Object.keys(shapes)),
      Brush: new ToolConfig(),
      Floodfill: new ToolConfig(),
      Livewire: new ToolConfig(),
      Filter: new ToolConfig(Object.keys(filters))
    };
    options.viewOnFirstLoadItem = false;
    this.app.init(options);

    // keep annotations readable on high density screens
    const style = Object.getPrototypeOf(this.app.getStyle());
    const strokeWidth = style.getStrokeWidth;
    style.getStrokeWidth = function () {
      return strokeWidth.call(this) * ratio;
    };
    style.applyZoomScale = function (size) {
      const scale = this.getZoomScale();
      return {x: size * ratio / scale.x, y: size * ratio / scale.y};
    };

    for (const type of ['positionchange', 'wlchange', 'zoomchange',
      'dataadd', 'dataremove', 'annotationadd', 'annotationupdate',
      'annotationremove', 'brushdraw', 'brushremove', 'labelschanged',
      'undoadd', 'undo', 'redo']) {
      this.app.addEventListener(type, (event) => {
        this.dispatchEvent(
          new CustomEvent(type, {detail: event.detail ?? event}));
      });
    }
    this.#resizeObserver = new ResizeObserver(() => this.#resize());
    this.#resizeObserver.observe(stageDiv);
    this.#wheel();
    this.#touch();
  }

  // one finger works as the mouse, two fingers zoom. (dwv reads touch
  // positions in screen pixels, which the enlarged layers do not use)
  #touch() {
    let target;
    let spread;
    const send = (type, touch) => target?.dispatchEvent(new MouseEvent(type, {
      bubbles: true, cancelable: true, button: 0,
      buttons: type === 'mouseup' ? 0 : 1,
      clientX: touch.clientX, clientY: touch.clientY
    }));
    const handle = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const [first, second] = event.touches;
      if (event.type === 'touchstart' && event.touches.length === 1) {
        target = event.target;
        send('mousedown', first);
      } else if (second) {
        // end the drag of the first finger
        send('mouseup', first);
        const element = target ?? event.target;
        target = undefined;
        const distance = Math.hypot(first.clientX - second.clientX,
          first.clientY - second.clientY);
        if (spread && event.type === 'touchmove') {
          const rect = element.closest('.view').getBoundingClientRect();
          this.zoomBy(distance / spread, {
            element,
            x: ((first.clientX + second.clientX) / 2 - rect.left) * ratio,
            y: ((first.clientY + second.clientY) / 2 - rect.top) * ratio
          });
        }
        spread = distance;
      } else if (event.type === 'touchmove') {
        send('mousemove', first);
      } else if (event.touches.length === 0) {
        send('mouseup', event.changedTouches[0]);
        target = undefined;
        spread = undefined;
      }
    };
    for (const type of ['touchstart', 'touchmove', 'touchend',
      'touchcancel']) {
      this.stageDiv.addEventListener(type, handle,
        {capture: true, passive: false});
    }
  }

  get data() {
    return this.app.getDataController();
  }

  get layout() {
    return this.#layout;
  }

  get tool() {
    return this.#tool;
  }

  get sharpness() {
    return ratio;
  }

  // data of the displayed series
  get dataId() {
    return this.#current?.dataId;
  }

  get derivedIds() {
    return [...this.#current?.derived ?? []]
      .filter((id) => this.data.get(id));
  }

  /** Forget everything: data, edits and settings. */
  clear() {
    this.#session++;
    this.#queue = Promise.resolve();
    this.app.abortAllLoads();
    this.app.reset();
    this.app.getStageController().setDataViewConfigs({});
    this.stageDiv.replaceChildren();
    for (const id of this.data.getDataIds()) {
      this.data.remove(id);
    }
    this.#cache.clear();
    this.#current = undefined;
    this.#layout = 'single';
    this.#smoothing = true;
    this.#sync = true;
  }

  // load files as one data, resolves with the new data ids
  #loadFiles(files, onProgress) {
    return new Promise((resolve, reject) => {
      const before = new Set(this.data.getDataIds());
      let failure;
      const onError = (event) => failure = event.detail?.error ?? event.error;
      const progress = (event) =>
        onProgress?.(event.detail?.loaded ?? event.loaded);
      const end = () => {
        this.app.removeEventListener('error', onError);
        this.app.removeEventListener('loadprogress', progress);
        this.app.removeEventListener('loadend', end);
        const ids = this.data.getDataIds().filter((id) => !before.has(id));
        if (ids.length === 0) {
          reject(failure ?? new Error('Nothing could be loaded'));
        } else {
          resolve(ids);
        }
      };
      this.app.addEventListener('error', onError);
      this.app.addEventListener('loadprogress', progress);
      this.app.addEventListener('loadend', end);
      this.app.loadFiles(files);
    });
  }

  async #load(item, onProgress) {
    const session = this.#session;
    let entry = this.#cache.get(item.id);
    if (!entry) {
      let files = item.files;
      if (item.type === 'picture') {
        files = [item.blob];
      }
      const [dataId] = await this.#loadFiles(files, onProgress);
      entry = {dataId, derived: new Set()};
      for (const extra of item.extras ?? []) {
        try {
          for (const id of await this.#loadFiles([extra])) {
            entry.derived.add(id);
          }
        } catch (error) {
          console.warn('Could not load annotation file', error);
        }
      }
    }
    if (session !== this.#session) {
      return entry;
    }
    // most recently used last
    this.#cache.delete(item.id);
    this.#cache.set(item.id, entry);
    return entry;
  }

  // free the memory of the old unedited series
  #trim() {
    for (const [key, entry] of this.#cache) {
      if (this.#cache.size <= CACHE_SIZE) {
        break;
      }
      if (entry !== this.#current && entry.derived.size === 0) {
        this.data.remove(entry.dataId);
        this.#cache.delete(key);
      }
    }
  }

  /**
   * Display a series. Calls are run one after the other.
   *
   * @param {object} item The item.
   * @param {string} layout 'single', 'mpr', 'side' or 'overlay'.
   * @param {object} [other] The second item of side and overlay.
   * @param {Function} [onProgress] Load progress callback.
   * @returns {Promise} Resolved once displayed.
   */
  show(item, layout, other, onProgress) {
    const session = this.#session;
    const run = async () => {
      if (session !== this.#session) {
        return;
      }
      const entry = await this.#load(item, onProgress);
      const second = other ? await this.#load(other, onProgress) : undefined;
      if (session !== this.#session) {
        return;
      }
      this.#current = entry;
      this.#second = second;
      this.#layout = layout;
      this.#trim();
      this.#render();
    };
    this.#queue = this.#queue.then(run, run);
    return this.#queue;
  }

  #second;

  #divs() {
    if (this.#layout === 'mpr') {
      return ['axial', 'coronal', 'sagittal'];
    }
    return this.#layout === 'side' ? ['first', 'second'] : ['main'];
  }

  #render() {
    const divs = this.#divs();
    this.stageDiv.dataset.layout = this.#layout;
    this.app.getStageController().setDataViewConfigs({});
    this.stageDiv.replaceChildren(...divs.map((name) => {
      const wrap = document.createElement('div');
      wrap.className = 'view';
      const group = document.createElement('div');
      group.className = 'layers';
      group.id = `view-${name}`;
      wrap.append(group);
      return wrap;
    }));
    const configs = {};
    const add = (id, name) => {
      const config = new ViewConfig(`view-${name}`);
      if (this.#layout === 'mpr') {
        config.orientation = name;
      }
      (configs[id] ??= []).push(config);
    };
    const entries = [[this.#current, divs]];
    if (this.#layout === 'side') {
      entries[0][1] = ['first'];
      entries.push([this.#second, ['second']]);
    } else if (this.#layout === 'overlay') {
      entries.push([this.#second, divs]);
    }
    for (const [entry, names] of entries) {
      for (const id of [entry.dataId, ...entry.derived]) {
        if (this.data.get(id)) {
          names.forEach((name) => add(id, name));
        }
      }
    }
    const stage = this.app.getStageController();
    stage.setDataViewConfigs(configs);
    Object.keys(configs).forEach((id) => stage.render(id));
    stage.setImageSmoothing(this.#smoothing);
    this.setSync(this.#sync);
    this.#zoom.clear();
    this.setTool(this.#tool);
  }

  // layer group of the first view, or of the hovered one
  group(element) {
    const id = element?.closest?.('.view')?.firstChild.id ??
      this.stageDiv.querySelector('.layers')?.id;
    const group = id &&
      this.app.getStageController().getLayerGroupByDivId(id);
    return group && group.getBaseViewLayer() ? group : undefined;
  }

  controller() {
    return this.group()?.getBaseViewLayer().getViewController();
  }

  setTool(name) {
    this.#tool = name;
    if (!this.group()) {
      return;
    }
    if (['Draw', 'Floodfill', 'Livewire'].includes(name)) {
      this.addAnnotationGroup();
    }
    this.#activate(name);
    this.app.setTool(name);
    if (name === 'WindowLevel') {
      this.app.setToolFeatures({activeViewLayerOnly: false});
    }
  }

  // a tool gets the events of the active layer: drawing tools need the
  // drawing layer, fade the overlaid image, the others the image
  #activate(tool) {
    const draws = ['Draw', 'Floodfill', 'Livewire'].includes(tool);
    const annotations = this.derivedIds
      .find((id) => this.data.get(id).annotationGroup);
    for (const element of this.stageDiv.querySelectorAll('.layers')) {
      const group = this.app.getStageController()
        .getLayerGroupByDivId(element.id);
      const base = group?.getBaseViewLayer();
      if (!base) {
        continue;
      }
      if (draws && group.getDrawLayersByDataId(annotations).length) {
        group.setActiveLayerByDataId(annotations);
      } else if (tool === 'Opacity' && this.#layout === 'overlay') {
        group.setActiveLayerByDataId(this.#second.dataId);
      } else {
        group.setActiveLayerById(base.getId());
      }
    }
  }

  addAnnotationGroup() {
    const entry = this.#current;
    if (this.derivedIds.some((id) => this.data.get(id).annotationGroup)) {
      return;
    }
    const before = new Set(this.data.getDataIds());
    const divs = this.#divs();
    const first = `view-${this.#layout === 'side' ? 'first' : divs[0]}`;
    this.app.addAndRenderAnnotationData(
      this.app.createAnnotationData(entry.dataId), first, entry.dataId);
    const id = this.data.getDataIds().find((item) => !before.has(item));
    entry.derived.add(id);
    if (this.#layout === 'mpr') {
      this.#render();
    }
  }

  // called when the brush created a new mask
  addDerived(id) {
    this.#current?.derived.add(id);
    if (this.#layout === 'mpr') {
      // once the brush is done with its own view
      setTimeout(() => this.#render());
    }
  }

  // what the slider moves through: slices, or the frames of a recording
  #axis(element) {
    const helper = this.group(element)?.getPositionHelper();
    if (!helper) {
      return undefined;
    }
    const frames = helper.getMaximumScrollValue() === 0 &&
      helper.getMaximumDimValue(3) > 0;
    const dim = frames ? 3 : helper.getScrollDimIndex();
    return {helper, dim, max: helper.getMaximumDimValue(dim)};
  }

  maximumSlice(element) {
    return this.#axis(element)?.max ?? 0;
  }

  slice(element) {
    const axis = this.#axis(element);
    return axis?.helper.getCurrentPositionDimValue(axis.dim) ?? 0;
  }

  setSlice(index, element) {
    const axis = this.#axis(element);
    if (axis && index >= 0 && index <= axis.max) {
      axis.helper.setCurrentPosition(
        axis.helper.getCurrentPositionAtDimValue(axis.dim, index));
    }
  }

  /**
   * Zoom smoothly: the change is spread over a few frames.
   *
   * @param {number} factor The zoom factor, more than 1 to zoom in.
   * @param {object} [at] The fixed point as {element, x, y}.
   */
  zoomBy(factor, at) {
    const group = this.group(at?.element);
    if (!group) {
      return;
    }
    const div = group.getDivId();
    let state = this.#zoom.get(div);
    if (!state) {
      state = {level: 1, target: 1};
      this.#zoom.set(div, state);
    }
    const element = document.getElementById(div);
    const point = new Point2D(
      at?.x ?? element.offsetWidth / 2, at?.y ?? element.offsetHeight / 2);
    const layer = group.getBaseViewLayer();
    state.center = layer.getViewController().getPlanePositionFromPlanePoint(
      layer.displayToMainPlanePos(point));
    state.target = Math.min(40, Math.max(0.5, state.target * factor));
    if (!state.running) {
      state.running = true;
      const step = () => {
        if (this.#zoom.get(div) !== state) {
          return;
        }
        const left = state.target / state.level;
        const part = Math.abs(left - 1) < 0.005 ? left : left ** 0.35;
        group.addScale(part - 1, state.center);
        group.draw();
        state.level *= part;
        state.running = part !== left;
        if (state.running) {
          requestAnimationFrame(step);
        }
      };
      requestAnimationFrame(step);
    }
  }

  /** Number of slices of the displayed series, in its own direction. */
  depth() {
    return this.data.get(this.dataId)?.image?.getGeometry().getSize()
      .get(2) ?? 1;
  }

  /** Zoom level relative to the fitted image. */
  zoomLevel(element) {
    return this.#zoom.get(this.group(element)?.getDivId())?.target ?? 1;
  }

  fit() {
    this.#zoom.clear();
    this.app.getStageController().resetZoomPan();
  }

  // wheel and trackpad: pinch or ctrl/cmd zooms, else slices or zoom
  #wheel() {
    let scrolled = 0;
    this.stageDiv.addEventListener('wheel', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const element = event.target;
      const group = this.group(element);
      if (!group) {
        return;
      }
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
      const pinch = event.ctrlKey || event.metaKey;
      const max = this.maximumSlice(element);
      const stack = max > 0;
      if (pinch || !stack || this.#tool === 'ZoomAndPan') {
        const rect = element.closest('.view').getBoundingClientRect();
        const speed = event.ctrlKey && Math.abs(delta) < 50 ? 0.01 : 0.002;
        this.zoomBy(Math.exp(-delta * speed), {
          element,
          x: (event.clientX - rect.left) * ratio,
          y: (event.clientY - rect.top) * ratio
        });
      } else {
        scrolled += delta;
        const steps = Math.trunc(scrolled / 40);
        if (steps !== 0) {
          scrolled = 0;
          const next = this.slice(element) + Math.sign(steps) *
            Math.min(Math.abs(steps), 5);
          this.setSlice(Math.min(max, Math.max(0, next)), element);
        }
      }
    }, {capture: true, passive: false});
  }

  #resize() {
    if (this.group() && this.stageDiv.offsetWidth !== 0) {
      this.app.onResize();
      this.#zoom.clear();
    }
  }

  setSmoothing(flag) {
    this.#smoothing = flag;
    this.app.getStageController().setImageSmoothing(flag);
    for (const element of this.stageDiv.querySelectorAll('.layers')) {
      this.app.getStageController()
        .getLayerGroupByDivId(element.id)?.draw();
    }
  }

  setSync(flag) {
    this.#sync = flag;
    this.app.setLayerGroupsBinders(flag
      ? ['PositionBinder', 'ZoomBinder', 'OffsetBinder'] : []);
  }

  /** Rotate a volume by 90 degrees around an axis, or restore it. */
  rotate(axis) {
    const data = this.data;
    const getDataIds = data.getDataIds;
    // dwv cannot resample while there is data without an image (measures)
    data.getDataIds = () =>
      getDataIds.call(data).filter((id) => data.get(id).image);
    try {
      this.#resample(axis);
    } finally {
      data.getDataIds = getDataIds;
    }
    this.#zoom.clear();
    const slice = Math.floor(this.maximumSlice() / 2);
    this.setSlice(slice);
  }

  #resample(axis) {
    if (!axis) {
      this.app.revertResample(this.dataId);
      return;
    }
    const matrices = {
      x: [1, 0, 0, 0, 0, -1, 0, 1, 0],
      y: [0, 0, -1, 0, 1, 0, 1, 0, 0],
      z: [0, -1, 0, 1, 0, 0, 0, 0, 1]
    };
    const geometry = this.data.get(this.dataId).image.getGeometry();
    const orientation = geometry.getOrientation() ?? Orientation;
    this.app.resample(this.dataId,
      orientation.multiply(new Matrix33(matrices[axis])));
  }

  /** The displayed first view as a PNG. */
  snapshot() {
    const canvases = [...this.stageDiv.querySelector('.layers')
      .querySelectorAll('canvas')].filter((item) => item.width > 0);
    const result = document.createElement('canvas');
    result.width = canvases[0].width;
    result.height = canvases[0].height;
    const context = result.getContext('2d');
    context.fillRect(0, 0, result.width, result.height);
    for (const canvas of canvases) {
      context.drawImage(canvas, 0, 0, result.width, result.height);
    }
    return new Promise((resolve) => result.toBlob(resolve));
  }

} // class Viewer
