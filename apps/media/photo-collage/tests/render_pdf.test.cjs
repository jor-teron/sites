const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { appDir, PhotoCollage } = require('./test_helpers.cjs');

test('applyZoom uses CSS zoom when supported and falls back to top-left transform scale', () => {
  const { createRenderer } = require(path.join(appDir, 'core', 'pc_render.js'));
  const zoomDom = {
    sheetsContainer: { style: { zoom: '1', transform: 'scale(1)', transformOrigin: 'top center' } },
    btnZoomReset: { textContent: '' }
  };
  const zoomRenderer = createRenderer({ state: { zoom: 0.65 }, dom: zoomDom });
  zoomRenderer.applyZoom();
  assert.equal(zoomDom.sheetsContainer.style.zoom, '0.65');
  assert.equal(zoomDom.sheetsContainer.style.transform, '');
  assert.equal(zoomDom.sheetsContainer.style.transformOrigin, '');
  assert.equal(zoomDom.btnZoomReset.textContent, '65%');

  const fallbackDom = {
    sheetsContainer: { style: { transform: '', transformOrigin: '' } },
    btnZoomReset: { textContent: '' }
  };
  const fallbackRenderer = createRenderer({ state: { zoom: 0.5 }, dom: fallbackDom });
  fallbackRenderer.applyZoom();
  assert.equal(fallbackDom.sheetsContainer.style.transform, 'scale(0.5)');
  assert.equal(fallbackDom.sheetsContainer.style.transformOrigin, 'top left');
  assert.equal(fallbackDom.btnZoomReset.textContent, '50%');
});

test('Clear button uses custom #confirm-modal without native window confirm()', () => {
  const html = fs.readFileSync(path.join(appDir, 'photo-collage.html'), 'utf8');
  const mainJs = fs.readFileSync(path.join(appDir, 'photo_collage.js'), 'utf8');
  const printCss = fs.readFileSync(path.join(appDir, 'ui', 'pc_print.css'), 'utf8');
  const modalCss = fs.readFileSync(path.join(appDir, 'ui', 'pc_confirm_modal.css'), 'utf8');

  assert.match(html, /ui\/pc_confirm_modal\.css/);
  assert.match(html, /core\/pc_confirm_modal\.js/);
  assert.match(html, /id="confirm-modal"/);
  assert.match(html, /id="btn-confirm-cancel"/);
  assert.match(html, /id="btn-confirm-ok"/);
  assert.match(printCss, /#confirm-modal/);
  assert.match(modalCss, /\.confirm-modal\[hidden\]/);
  assert.doesNotMatch(mainJs, /\bconfirm\s*\(/);
});

test('createConfirmModalController handles confirm, cancel, backdrop click, and Escape', () => {
  const { createConfirmModalController } = require(path.join(appDir, 'core', 'pc_confirm_modal.js'));
  function makeStubEl() {
    const handlers = {};
    return {
      hidden: true,
      textContent: '',
      className: '',
      focused: false,
      addEventListener(type, fn) { handlers[type] = fn; },
      dispatch(type, extra) {
        if (handlers[type]) handlers[type](Object.assign({ target: this, preventDefault() {} }, extra));
      },
      focus() { this.focused = true; }
    };
  }

  const docHandlers = {};
  const fakeDoc = {
    activeElement: null,
    addEventListener(type, fn) { docHandlers[type] = fn; }
  };
  const dom = {
    confirmModal: makeStubEl(),
    confirmTitle: makeStubEl(),
    confirmMessage: makeStubEl(),
    btnConfirmClose: makeStubEl(),
    btnConfirmCancel: makeStubEl(),
    btnConfirmOk: makeStubEl()
  };

  const ctrl = createConfirmModalController({ dom, doc: fakeDoc });
  ctrl.attachConfirmModalEvents();

  let confirmed = 0;
  let canceled = 0;
  ctrl.open({
    title: 'Clear Collage?',
    message: 'Clear all photos?',
    onConfirm() { confirmed += 1; },
    onCancel() { canceled += 1; }
  });
  assert.equal(dom.confirmModal.hidden, false);
  assert.equal(ctrl.isOpen(), true);
  assert.equal(dom.confirmTitle.textContent, 'Clear Collage?');
  assert.equal(dom.btnConfirmCancel.focused, true);

  // Cancel closes without calling onConfirm
  dom.btnConfirmCancel.dispatch('click');
  assert.equal(dom.confirmModal.hidden, true);
  assert.equal(confirmed, 0);
  assert.equal(canceled, 1);

  // Backdrop click closes without calling onConfirm
  ctrl.open({ onConfirm() { confirmed += 1; }, onCancel() { canceled += 1; } });
  dom.confirmModal.dispatch('click', { target: dom.confirmModal });
  assert.equal(ctrl.isOpen(), false);
  assert.equal(confirmed, 0);
  assert.equal(canceled, 2);

  // Escape closes without calling onConfirm
  ctrl.open({ onConfirm() { confirmed += 1; }, onCancel() { canceled += 1; } });
  docHandlers.keydown({ key: 'Escape', preventDefault() {} });
  assert.equal(ctrl.isOpen(), false);
  assert.equal(confirmed, 0);
  assert.equal(canceled, 3);

  // Confirm button closes and calls onConfirm
  ctrl.open({ onConfirm() { confirmed += 1; }, onCancel() { canceled += 1; } });
  dom.btnConfirmOk.dispatch('click');
  assert.equal(ctrl.isOpen(), false);
  assert.equal(confirmed, 1);
  assert.equal(canceled, 3);
});


test('Filled slots allow direct drag-and-drop photo swapping without a Swap button', () => {
  const { createRenderer } = require(path.join(appDir, 'core', 'pc_render.js'));

  function makeClassList() {
    const set = new Set();
    return {
      add(c) { set.add(c); },
      remove(c) { set.delete(c); },
      contains(c) { return set.has(c); }
    };
  }

  function makeDomEl(tag) {
    const el = {
      tagName: String(tag).toUpperCase(),
      className: '',
      children: [],
      attrs: {},
      handlers: {},
      innerHTML: '',
      textContent: '',
      style: {
        setProperty() {}
      },
      classList: makeClassList(),
      clientWidth: 200,
      clientHeight: 200,
      offsetWidth: 200,
      offsetHeight: 200,
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      contains(target) {
        if (target === this) return true;
        return this.children.some((c) => c.contains(target));
      },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k]; },
      addEventListener(type, fn) { this.handlers[type] = fn; },
      dispatch(type, extra) {
        if (this.handlers[type]) {
          this.handlers[type](Object.assign({
            target: this,
            preventDefault() {},
            stopPropagation() {}
          }, extra));
        }
      },
      getBoundingClientRect() { return { width: 200, height: 200 }; }
    };
    return el;
  }

  const prevDocument = global.document;
  const prevRaf = global.requestAnimationFrame;
  global.document = {
    createElement: makeDomEl,
    getElementById: () => null,
    head: makeDomEl('head')
  };
  global.requestAnimationFrame = () => {};

  try {
    const sheetsContainer = makeDomEl('div');
    const state = {
      layout: '4-grid',
      orientation: 'portrait',
      paper: 'a4',
      margin: 'small',
      bgColor: '#ffffff',
      zoom: 1,
      manualPages: 1,
      photos: [
        { src: 'data:image/png;base64,A', name: 'first.png', rotation: 0, fit: 'cover' },
        { src: 'data:image/png;base64,B', name: 'second.png', rotation: 0, fit: 'cover' }
      ]
    };
    let historyPushes = 0;
    let saveCalls = 0;

    const renderer = createRenderer({
      state,
      dom: { sheetsContainer, statusText: makeDomEl('div') },
      pushHistory() { historyPushes += 1; },
      scheduleAutoSave() { saveCalls += 1; },
      getFileLoader: () => null,
      openCropModal() {}
    });

    renderer.renderSheets();

    const pageWrapper = sheetsContainer.children[0];
    const sheetPage = pageWrapper.children[1];
    const grid = sheetPage.children[0];
    const slot0 = grid.children[0];
    const slot1 = grid.children[1];
    const slot2 = grid.children[2];

    const imgContainer0 = slot0.children.find((c) => c.className === 'photo-img-container');
    const controls0 = slot0.children.find((c) => c.className === 'slot-controls');

    assert.ok(imgContainer0, 'Filled slot should render .photo-img-container');
    assert.equal(imgContainer0.getAttribute('draggable'), 'true');
    assert.equal(
      controls0.children.some((btn) => /slot-drag-handle/.test(btn.className) || /\bSwap\b/.test(btn.innerHTML)),
      false,
      'Duplicate Swap button should be removed from slot controls'
    );

    const transferData = {};
    const dt = {
      effectAllowed: '',
      setData(k, v) { transferData[k] = v; },
      getData(k) { return transferData[k] || ''; }
    };

    imgContainer0.dispatch('dragstart', { dataTransfer: dt });
    assert.equal(slot0.classList.contains('dragging'), true);
    assert.equal(dt.effectAllowed, 'move');
    assert.equal(transferData['application/x-photo-collage-slot'], '0');

    slot1.dispatch('dragover', { dataTransfer: dt });
    assert.equal(slot1.classList.contains('dragover'), true);
    slot1.dispatch('drop', { dataTransfer: dt });
    assert.equal(slot1.classList.contains('dragover'), false);

    assert.equal(state.photos[0].name, 'second.png');
    assert.equal(state.photos[1].name, 'first.png');
    assert.equal(historyPushes, 1);
    assert.equal(saveCalls, 1);

    imgContainer0.dispatch('dragend');
    assert.equal(slot0.classList.contains('dragging'), false);

    // Dragging a filled photo onto an empty slot moves it cleanly
    const dtMove = {
      setData(k, v) { transferData[k] = v; },
      getData(k) { return k === 'application/x-photo-collage-slot' ? '1' : ''; }
    };
    slot2.dispatch('drop', { dataTransfer: dtMove });
    assert.equal(state.photos[1], null);
    assert.equal(state.photos[2].name, 'first.png');
  } finally {
    global.document = prevDocument;
    global.requestAnimationFrame = prevRaf;
  }
});

test('Remove Page button prompts confirm dialog before deleting populated or empty pages', () => {
  const { createRenderer } = require(path.join(appDir, 'core', 'pc_render.js'));

  function makeDomEl(tag) {
    return {
      tagName: String(tag).toUpperCase(),
      className: '',
      children: [],
      attrs: {},
      handlers: {},
      innerHTML: '',
      textContent: '',
      style: { setProperty() {} },
      classList: { add() {}, remove() {}, contains() { return false; } },
      clientWidth: 200,
      clientHeight: 200,
      offsetWidth: 200,
      offsetHeight: 200,
      appendChild(child) { this.children.push(child); return child; },
      contains(target) { return target === this || this.children.some((c) => c.contains(target)); },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k]; },
      addEventListener(type, fn) { this.handlers[type] = fn; },
      dispatch(type, extra) {
        if (this.handlers[type]) {
          this.handlers[type](Object.assign({ target: this, preventDefault() {}, stopPropagation() {} }, extra));
        }
      },
      getBoundingClientRect() { return { width: 200, height: 200 }; }
    };
  }

  const prevDocument = global.document;
  const prevRaf = global.requestAnimationFrame;
  global.document = { createElement: makeDomEl, getElementById: () => null, head: makeDomEl('head') };
  global.requestAnimationFrame = () => {};

  try {
    const sheetsContainer = makeDomEl('div');
    const state = {
      layout: '2-split',
      orientation: 'portrait',
      paper: 'a4',
      margin: 'small',
      bgColor: '#ffffff',
      zoom: 1,
      manualPages: 2,
      photos: [
        { src: 'data:image/png;base64,A', name: 'p1.png', rotation: 0, fit: 'cover' },
        null,
        { src: 'data:image/png;base64,B', name: 'p3.png', rotation: 0, fit: 'cover' }
      ]
    };
    let historyPushes = 0;
    let saveCalls = 0;
    const modalPrompts = [];

    const renderer = createRenderer({
      state,
      dom: { sheetsContainer, statusText: makeDomEl('div') },
      pushHistory() { historyPushes += 1; },
      scheduleAutoSave() { saveCalls += 1; },
      openConfirmModal(opts) { modalPrompts.push(opts); },
      getFileLoader: () => null,
      openCropModal() {}
    });

    renderer.renderSheets();
    assert.equal(sheetsContainer.children.length, 2);

    const page1RemoveBtn = sheetsContainer.children[0].children[0].children[0];
    assert.equal(page1RemoveBtn.textContent, '✕ Remove Page');

    // Clicking Remove Page opens prompt without mutating state
    page1RemoveBtn.dispatch('click');
    assert.equal(modalPrompts.length, 1);
    assert.equal(modalPrompts[0].title, 'Remove Page 1?');
    assert.match(modalPrompts[0].message, /1 photo/);
    assert.equal(state.photos.length, 3);
    assert.equal(state.manualPages, 2);
    assert.equal(historyPushes, 0);

    // Confirming removes Page 1 and shifts Page 2's photo up
    modalPrompts[0].onConfirm();
    assert.equal(historyPushes, 1);
    assert.equal(saveCalls, 1);
    assert.equal(state.manualPages, 1);
    assert.equal(state.photos.length, 1);
    assert.equal(state.photos[0].name, 'p3.png');

    // Empty page message check
    state.manualPages = 2;
    renderer.renderSheets();
    const emptyPageBtn = sheetsContainer.children[1].children[0].children[0];
    emptyPageBtn.dispatch('click');
    assert.equal(modalPrompts.length, 2);
    assert.equal(modalPrompts[1].title, 'Remove Page 2?');
    assert.match(modalPrompts[1].message, /empty Page 2/);
  } finally {
    global.document = prevDocument;
    global.requestAnimationFrame = prevRaf;
  }
});

test('Top row #status-text omits drop hint, paper size, and orientation labels', () => {
  const html = fs.readFileSync(path.join(appDir, 'photo-collage.html'), 'utf8');
  const renderJs = fs.readFileSync(path.join(appDir, 'core', 'pc_render.js'), 'utf8');
  const statusMatch = html.match(/id="status-text">([\s\S]*?)<\/div>/);
  assert.ok(statusMatch);
  assert.doesNotMatch(statusMatch[1], /Drop photos anywhere|portrait|landscape|\bA4\b/i);
  assert.doesNotMatch(renderJs, /Drop photos anywhere/);

  const { createRenderer } = require(path.join(appDir, 'core', 'pc_render.js'));
  function makeStub(tag) {
    return {
      tagName: String(tag).toUpperCase(),
      className: '',
      children: [],
      _innerHTML: '',
      get innerHTML() { return this._innerHTML; },
      set innerHTML(v) {
        this._innerHTML = v;
        if (v === '') this.children = [];
      },
      textContent: '',
      style: { setProperty() {} },
      classList: { add() {}, remove() {}, contains() { return false; } },
      appendChild(c) { this.children.push(c); return c; },
      contains(t) { return t === this || this.children.some((c) => c.contains(t)); },
      setAttribute() {},
      addEventListener() {},
      getBoundingClientRect() { return { width: 200, height: 200 }; }
    };
  }
  const prevDoc = global.document;
  const prevRaf = global.requestAnimationFrame;
  global.document = { createElement: makeStub, getElementById: () => null, head: makeStub('head') };
  global.requestAnimationFrame = () => {};
  try {
    const statusText = makeStub('div');
    const renderer = createRenderer({
      state: {
        layout: '4-grid',
        orientation: 'portrait',
        paper: 'a4',
        margin: 'small',
        bgColor: '#ffffff',
        zoom: 1,
        manualPages: 1,
        photos: [
          { src: 'data:image/png;base64,A', name: 'a.png', rotation: 0, fit: 'cover' },
          { src: 'data:image/png;base64,B', name: 'b.png', rotation: 0, fit: 'cover' }
        ]
      },
      dom: { sheetsContainer: makeStub('div'), statusText },
      pushHistory() {},
      scheduleAutoSave() {},
      getFileLoader: () => null,
      openCropModal() {}
    });
    renderer.renderSheets();
    assert.equal(statusText.textContent, '2 photos • 1 page');
  } finally {
    global.document = prevDoc;
    global.requestAnimationFrame = prevRaf;
  }
});

test('Transparent background option works in HTML, CSS, renderer, persistence, and PDF export', () => {
  const html = fs.readFileSync(path.join(appDir, 'photo-collage.html'), 'utf8');
  const sheetsCss = fs.readFileSync(path.join(appDir, 'ui', 'pc_sheets.css'), 'utf8');
  const printCss = fs.readFileSync(path.join(appDir, 'ui', 'pc_print.css'), 'utf8');

  assert.match(html, /<option value="#ffffff" selected>White<\/option>/);
  assert.match(html, /<option value="transparent">Transparent<\/option>/);
  assert.match(sheetsCss, /\.sheet-page\.bg-transparent\s*\{[\s\S]*?background-color:\s*transparent;/);
  assert.match(printCss, /\.sheet-page\.bg-transparent\s*\{[\s\S]*?background-image:\s*none\s*!important;/);

  const restored = { layout: '4-grid', orientation: 'portrait', paper: 'a4', margin: 'small', bgColor: '#ffffff', manualPages: 1, photos: [] };
  assert.equal(PhotoCollage.deserializeState({ bgColor: 'transparent' }, restored), true);
  assert.equal(restored.bgColor, 'transparent');

  const { createRenderer } = require(path.join(appDir, 'core', 'pc_render.js'));
  const { createPdfExporter } = require(path.join(appDir, 'core', 'pc_pdf.js'));

  const fillRectCalls = [];
  const toDataUrlCalls = [];
  const pdfImages = [];

  function makeStub(tag) {
    return {
      tagName: String(tag).toUpperCase(),
      className: '',
      children: [],
      _innerHTML: '',
      get innerHTML() { return this._innerHTML; },
      set innerHTML(v) {
        this._innerHTML = v;
        if (v === '') this.children = [];
      },
      textContent: '',
      width: 0,
      height: 0,
      style: { setProperty() {} },
      classList: { add() {}, remove() {}, contains() { return false; } },
      appendChild(c) { this.children.push(c); return c; },
      contains(t) { return t === this || this.children.some((c) => c.contains(t)); },
      setAttribute() {},
      addEventListener() {},
      getBoundingClientRect() { return { width: 200, height: 200 }; },
      getContext() {
        return {
          fillStyle: '',
          fillRect(x, y, w, h) { fillRectCalls.push({ x, y, w, h, fillStyle: this.fillStyle }); }
        };
      },
      toDataURL(mime) {
        toDataUrlCalls.push(mime);
        return 'data:' + mime + ';base64,MOCK';
      }
    };
  }

  const prevDoc = global.document;
  const prevRaf = global.requestAnimationFrame;
  global.document = { createElement: makeStub, getElementById: () => null, head: makeStub('head') };
  global.requestAnimationFrame = () => {};

  try {
    const sheetsContainer = makeStub('div');
    const state = {
      layout: '4-grid',
      orientation: 'portrait',
      paper: 'a4',
      margin: 'small',
      bgColor: 'transparent',
      zoom: 1,
      manualPages: 1,
      photos: []
    };
    const renderer = createRenderer({
      state,
      dom: { sheetsContainer },
      pushHistory() {},
      scheduleAutoSave() {},
      getFileLoader: () => null,
      openCropModal() {}
    });
    renderer.renderSheets();
    const sheetPage = sheetsContainer.children[0].children[1];
    assert.match(sheetPage.className, /\bbg-transparent\b/);
    assert.equal(sheetPage.style.backgroundColor, 'transparent');

    state.bgColor = '#ffffff';
    renderer.renderSheets();
    const whitePage = sheetsContainer.children[0].children[1];
    assert.doesNotMatch(whitePage.className, /\bbg-transparent\b/);

    function FakeJsPdf() {}
    FakeJsPdf.prototype.addPage = () => {};
    FakeJsPdf.prototype.addImage = (data, fmt) => { pdfImages.push({ data, fmt }); };
    FakeJsPdf.prototype.save = () => {};

    const exporter = createPdfExporter({ state, dom: {} });
    // Synchronous page render on empty sheet works immediately
    state.bgColor = 'transparent';
    exporter.renderPageToCanvas(0, 210, 297, 4, () => {});
    assert.equal(fillRectCalls.length, 0);

    state.bgColor = '#ffffff';
    exporter.renderPageToCanvas(0, 210, 297, 4, () => {});
    assert.equal(fillRectCalls.length, 1);

    // Export using PNG for transparent and JPEG for opaque
    const prevSetTimeout = global.setTimeout;
    global.setTimeout = (fn) => fn();
    try {
      state.bgColor = 'transparent';
      exporter.exportToPdfWith(FakeJsPdf);
      assert.equal(toDataUrlCalls[0], 'image/png');
      assert.equal(pdfImages[0].fmt, 'PNG');

      state.bgColor = '#ffffff';
      exporter.exportToPdfWith(FakeJsPdf);
      assert.equal(toDataUrlCalls[1], 'image/jpeg');
      assert.equal(pdfImages[1].fmt, 'JPEG');
    } finally {
      global.setTimeout = prevSetTimeout;
    }
  } finally {
    global.document = prevDoc;
    global.requestAnimationFrame = prevRaf;
  }
});

test('Optional Label & Stamp footer is OFF by default, persists labels, updates dimensions, and prints/exports cleanly', () => {
  const html = fs.readFileSync(path.join(appDir, 'photo-collage.html'), 'utf8');
  const slotsCss = fs.readFileSync(path.join(appDir, 'ui', 'pc_slots.css'), 'utf8');
  const printCss = fs.readFileSync(path.join(appDir, 'ui', 'pc_print.css'), 'utf8');

  assert.match(html, /<select id="slot-footer-select"[^>]*>[\s\S]*?<option value="off" selected>Off<\/option>[\s\S]*?<option value="on">On<\/option>/);
  assert.equal(PhotoCollage.getState().showSlotFooter, false);
  assert.match(slotsCss, /\.slot-footer\s*\{[\s\S]*?grid-template-columns:\s*1fr;[\s\S]*?grid-template-rows:\s*1fr 1\.5fr;/);
  assert.match(printCss, /\.slot-footer\s*\{[\s\S]*?height:\s*22mm\s*!important;[\s\S]*?grid-template-rows:\s*8mm 1fr\s*!important;/);
  assert.match(slotsCss, /\.slot-stamp-area::after\s*\{[\s\S]*?content:\s*'Stamp';/);
  assert.match(printCss, /\.slot-stamp-area::after\s*\{[\s\S]*?content:\s*none\s*!important;/);
  assert.match(printCss, /\.slot-label-input::placeholder\s*\{[\s\S]*?color:\s*transparent\s*!important;/);

  const dimsWithoutFooter = PhotoCollage.calcPrintSlotDimensions('a4', 'portrait', '4-grid', 'small', false);
  const dimsWithFooter = PhotoCollage.calcPrintSlotDimensions('a4', 'portrait', '4-grid', 'small', true);
  assert.equal(dimsWithoutFooter.footerH, 0);
  assert.equal(dimsWithFooter.footerH, PhotoCollage.SLOT_FOOTER_MM);
  assert.ok(Math.abs((dimsWithoutFooter.slotH - PhotoCollage.SLOT_FOOTER_MM) - dimsWithFooter.slotH) < 0.001);

  const item = PhotoCollage.createPhotoItem('data:image/png;base64,ABC', 'test.png');
  assert.equal(item.label, '');
  item.label = 'Specimen 12';
  const snap = PhotoCollage.serializeState({
    layout: '1-full',
    orientation: 'portrait',
    paper: 'a4',
    margin: 'small',
    bgColor: '#ffffff',
    showSlotFooter: true,
    manualPages: 1,
    photos: [item]
  });
  const restored = { layout: '4-grid', orientation: 'portrait', paper: 'a4', margin: 'small', bgColor: '#ffffff', showSlotFooter: false, manualPages: 1, photos: [] };
  assert.equal(PhotoCollage.deserializeState(snap, restored), true);
  assert.equal(restored.showSlotFooter, true);
  assert.equal(restored.photos[0].label, 'Specimen 12');

  const { createRenderer } = require(path.join(appDir, 'core', 'pc_render.js'));
  const { createPdfExporter } = require(path.join(appDir, 'core', 'pc_pdf.js'));

  const drawCalls = [];
  const textCalls = [];
  function makeStub(tag) {
    const el = {
      tagName: String(tag).toUpperCase(),
      className: '',
      value: '',
      children: [],
      handlers: {},
      _innerHTML: '',
      get innerHTML() { return this._innerHTML; },
      set innerHTML(v) {
        this._innerHTML = v;
        if (v === '') this.children = [];
      },
      textContent: '',
      width: 0,
      height: 0,
      style: { setProperty() {} },
      classList: { add() {}, remove() {}, contains() { return false; } },
      appendChild(c) { this.children.push(c); return c; },
      querySelector(sel) {
        const cls = sel.replace(/^\./, '');
        for (const c of this.children) {
          if (c.className && c.className.split(/\s+/).includes(cls)) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
        return null;
      },
      querySelectorAll() { return []; },
      contains(t) { return t === this || this.children.some((c) => c.contains(t)); },
      setAttribute() {},
      addEventListener(type, fn) { this.handlers[type] = fn; },
      dispatch(type, extra) {
        if (this.handlers[type]) {
          this.handlers[type](Object.assign({ target: this, preventDefault() {}, stopPropagation() {} }, extra));
        }
      },
      getBoundingClientRect() { return { width: 200, height: 200 }; },
      getContext() {
        return {
          fillStyle: '',
          font: '',
          textBaseline: '',
          textAlign: '',
          save() {},
          restore() {},
          beginPath() {},
          rect() {},
          clip() {},
          translate() {},
          rotate() {},
          fillRect() {},
          measureText(t) { return { width: t.length * 8 }; },
          drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
            drawCalls.push({ dw, dh });
          },
          fillText(txt, x, y) {
            textCalls.push({ txt, x, y, fillStyle: this.fillStyle });
          }
        };
      }
    };
    return el;
  }

  const prevDoc = global.document;
  const prevRaf = global.requestAnimationFrame;
  const prevImg = global.Image;
  global.document = { createElement: makeStub, getElementById: () => null, head: makeStub('head') };
  global.requestAnimationFrame = () => {};
  global.Image = class FakeImage {
    constructor() { this.naturalWidth = 400; this.naturalHeight = 300; }
    set src(v) {
      this._src = v;
      if (this.onload) this.onload();
    }
  };

  try {
    const sheetsContainer = makeStub('div');
    const state = {
      layout: '4-grid',
      orientation: 'portrait',
      paper: 'a4',
      margin: 'small',
      bgColor: '#ffffff',
      showSlotFooter: false,
      zoom: 1,
      manualPages: 1,
      photos: [{ src: 'data:image/png;base64,A', name: 'a.png', rotation: 0, fit: 'cover', crop: null, label: '' }]
    };
    let historyCount = 0;
    let saveCount = 0;
    let fileClicks = 0;
    const renderer = createRenderer({
      state,
      dom: { sheetsContainer, slotFileInput: { click() { fileClicks += 1; } } },
      pushHistory() { historyCount += 1; },
      scheduleAutoSave() { saveCount += 1; },
      getFileLoader: () => null,
      openCropModal() {}
    });

    // OFF by default: no .slot-footer rendered
    renderer.renderSheets();
    const slotOff = sheetsContainer.children[0].children[1].children[0].children[0];
    assert.equal(slotOff.querySelector('.slot-footer'), null);

    // ON: .slot-footer rendered on filled and empty slots; label edits update state & history once per focus
    state.showSlotFooter = true;
    renderer.renderSheets();
    const gridOn = sheetsContainer.children[0].children[1].children[0];
    const filledSlot = gridOn.children[0];
    const emptySlot = gridOn.children[1];
    const footer = filledSlot.querySelector('.slot-footer');
    const labelInput = filledSlot.querySelector('.slot-label-input');
    const stampArea = filledSlot.querySelector('.slot-stamp-area');
    assert.ok(footer, 'Filled slot should render .slot-footer when enabled');
    assert.ok(labelInput, 'Filled slot should render .slot-label-input');
    assert.ok(stampArea, 'Filled slot should render .slot-stamp-area');
    assert.ok(emptySlot.querySelector('.slot-footer'), 'Empty slot should reserve .slot-footer height');
    assert.equal(fileClicks, 0);

    labelInput.dispatch('focus');
    labelInput.value = 'Photo 1';
    labelInput.dispatch('input');
    labelInput.value = 'Photo 1 Note';
    labelInput.dispatch('input');
    assert.equal(state.photos[0].label, 'Photo 1 Note');
    assert.equal(historyCount, 1);
    assert.equal(saveCount, 2);

    // PDF canvas reserves footer height and draws label only when non-empty
    const exporter = createPdfExporter({ state, dom: {} });
    state.showSlotFooter = false;
    exporter.renderPageToCanvas(0, 210, 297, 4, () => {});
    const fullDrawH = drawCalls[0].dh;

    state.showSlotFooter = true;
    exporter.renderPageToCanvas(0, 210, 297, 4, () => {});
    const footerDrawH = drawCalls[1].dh;
    assert.ok(footerDrawH < fullDrawH, 'Photo draw height should shrink when Label & Stamp is enabled');
    assert.equal(textCalls.length, 1);
    assert.equal(textCalls[0].txt, 'Photo 1 Note');

    // Empty label leaves both label and stamp area completely blank in PDF
    state.photos[0].label = '   ';
    exporter.renderPageToCanvas(0, 210, 297, 4, () => {});
    assert.equal(textCalls.length, 1);
  } finally {
    global.document = prevDoc;
    global.requestAnimationFrame = prevRaf;
    global.Image = prevImg;
  }
});
