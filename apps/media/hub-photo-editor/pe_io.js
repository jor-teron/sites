/*
 * Hub Photo Editor — pe_io.js
 * Open (file picker, drag & drop, paste) and Save (full-size JPEG or PNG).
 * A photo is only downscaled when it is above the configured canvas limit.
 */
(function (PE) {
  'use strict';

  const IO = PE.io = { lastSave: null };
  const S = PE.state, T = PE.transform;
  let input, busy = false;

  const toast = (m, ms) => PE.ui.toast(m, ms);
  const nextFrame = () => new Promise((r) => setTimeout(r, 0));
  const stamp = () => {
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  };

  IO.init = () => {
    input = document.getElementById('file-in');
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      input.value = '';
      if (f) IO.load(f, f.name);
    });
    window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
    window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      document.body.classList.remove('dragging');
      const files = e.dataTransfer ? Array.from(e.dataTransfer.files || []) : [];
      const f = files.find((x) => (x.type && x.type.startsWith('image/')) || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(x.name || ''));
      if (f) IO.load(f, f.name); else if (files.length) toast('That is not an image');
    });
    window.addEventListener('paste', (e) => {
      const items = (e.clipboardData && e.clipboardData.items) || [];
      for (const it of items) {
        if (it.kind === 'file' && it.type.startsWith('image/')) {
          const f = it.getAsFile();
          if (f) { e.preventDefault(); IO.load(f, 'pasted-' + stamp()); return; }
        }
      }
    });
  };

  IO.pick = () => { if (input && !busy) input.click(); };
  IO.isBusy = () => busy;

  async function decode(blob) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (_) { /* fall back */ }
    }
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(blob), im = new Image();
      im.onload = () => { URL.revokeObjectURL(url); res(im); };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('decode failed')); };
      im.src = url;
    });
  }
  const dims = (img) => ({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });

  IO.limit = () => {
    const L = PE.config.limits;
    const touch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    return { px: touch ? L.maxPixelsTouch : L.maxPixelsDesktop, side: L.maxSide };
  };

  IO.freeBitmap = (bm) => {
    if (!bm) return;
    if (typeof bm.close === 'function') { try { bm.close(); } catch (_) { /* already closed */ } }
    else if (bm.tagName === 'CANVAS') { bm.width = 0; bm.height = 0; }
  };

  async function fitToLimit(img) {
    const d = dims(img), L = IO.limit();
    const k = Math.min(1, Math.sqrt(L.px / (d.w * d.h)), L.side / Math.max(d.w, d.h));
    if (k >= 1) return { img: img, w: d.w, h: d.h, scaled: false };
    const w = Math.max(1, Math.floor(d.w * k)), h = Math.max(1, Math.floor(d.h * k));
    let out = null;
    if (window.createImageBitmap) {
      try { out = await createImageBitmap(img, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); } catch (_) { out = null; }
    }
    if (!out) {
      out = document.createElement('canvas'); out.width = w; out.height = h;
      const x = out.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
    }
    IO.freeBitmap(img);
    return { img: out, w: w, h: h, scaled: true };
  }

  IO.load = async (blob, name) => {
    if (!blob || (blob.type && !blob.type.startsWith('image/'))) { toast('That is not an image'); return; }
    if (busy) return;
    busy = true; PE.ui.busy('Opening…');
    try {
      const img = await decode(blob);
      const o = dims(img);
      if (!o.w || !o.h) throw new Error('empty image');
      const r = await fitToLimit(img);
      if (PE.crop.active) PE.crop.cancel();
      const old = S.photo;
      S.setPhoto({ bitmap: r.img, w: r.w, h: r.h, origW: o.w, origH: o.h, scaled: r.scaled, name: name || 'photo', type: blob.type || '' });
      if (old && old.bitmap && old.bitmap !== r.img) IO.freeBitmap(old.bitmap);
      PE.ui.busy(false);
      if (r.scaled) toast('Large photo: working at ' + r.w + '×' + r.h, 3200);
    } catch (err) {
      PE.ui.busy(false);
      toast('Could not open that image');
      // (before PE-R2) console.warn('[photo-editor-v2] open failed', err);
      console.warn('[hub-photo-editor] open failed', err);
    } finally { busy = false; }
  };

  IO.defaultFormat = () => {
    const f = PE.config.save.defaultFormat;
    if (f !== 'auto') return f;
    return S.photo && S.photo.type === 'image/png' ? 'png' : 'jpeg';
  };

  IO.fileName = (fmt) => {
    const raw = (S.photo && S.photo.name) || 'photo';
    const base = raw.replace(/\.[^.\/]+$/, '').replace(/[^\w.\- ]+/g, '_').trim() || 'photo';
    return base + PE.config.save.suffix + '.' + (fmt === 'png' ? 'png' : 'jpg');
  };

  // Colour (lut) and sharpen (amount > 0) on the whole canvas, strip by strip, so memory stays
  // small. Sharpen needs one row above and below each strip: the row above is kept from the
  // previous strip before it was sharpened, the row below is read fresh.
  // HPS3: mask (optional, PE.view.adjustMask) keeps the result only inside the mask, strip by strip.
  async function processFull(x, W, H, lut, amount, rows, mask) {
    let tYield = performance.now(), prevRow = null, mc = null;
    const W4 = W * 4;
    try {
      for (let y = 0; y < H; y += rows) {
        const hh = Math.min(rows, H - y);
        const orig = mask ? x.getImageData(0, y, W, hh) : null;   // HPS3: untouched strip (null for Hub Photo Editor)
        if (!amount) {
          const id = x.getImageData(0, y, W, hh);
          PE.adjust.process(id.data, lut);
          x.putImageData(id, 0, y);
        } else {
          const top = Math.max(0, y - 1), bot = Math.min(H, y + hh + 1), n = bot - top;
          const id = x.getImageData(0, top, W, n), d = id.data;
          if (top < y) {
            if (lut) PE.adjust.process(d.subarray(W4), lut);
            d.set(prevRow, 0);                         // unsharpened, already coloured
          } else if (lut) PE.adjust.process(d, lut);
          const last = (y + hh - 1 - top) * W4;
          prevRow = d.slice(last, last + W4);
          const out = new ImageData(W, n);
          PE.adjust.sharpen(d, out.data, W, n, y - top, y - top + hh, amount);
          x.putImageData(out, 0, top, 0, y - top, W, hh);
        }
        if (orig) {                                    // HPS3: blend back outside the mask
          if (!mc) mc = document.createElement('canvas');
          if (mc.width !== W || mc.height !== hh) { mc.width = W; mc.height = hh; }
          const mx = mc.getContext('2d', { willReadFrequently: true });
          if (!mask(mx, W, H, y)) mask = null;
          else {
            const a = mx.getImageData(0, 0, W, hh).data, r = x.getImageData(0, y, W, hh), d = r.data, o = orig.data;
            for (let i = 0; i < d.length; i += 4) {
              const k = a[i + 3];
              if (k === 255) continue;
              if (k === 0) { d[i] = o[i]; d[i + 1] = o[i + 1]; d[i + 2] = o[i + 2]; continue; }
              const f = k / 255;
              d[i] = o[i] + (d[i] - o[i]) * f; d[i + 1] = o[i + 1] + (d[i + 1] - o[i + 1]) * f; d[i + 2] = o[i + 2] + (d[i + 2] - o[i + 2]) * f;
            }
            x.putImageData(r, 0, y);
          }
        }
        if (performance.now() - tYield > 50) { await nextFrame(); tYield = performance.now(); }
      }
    } finally {
      if (mc) { mc.width = 0; mc.height = 0; mc = null; }
    }
  }

  // Render the edits on the full-size photo (strip by strip) and download it.
  // onBlob (optional): receive the rendered blob instead of downloading it (used by Print).
  IO.save = async (fmt, onBlob) => {
    if (!S.photo || busy) return;
    fmt = fmt === 'png' ? 'png' : (fmt === 'jpeg' ? 'jpeg' : IO.defaultFormat());
    if (PE.crop.active) PE.crop.apply();
    busy = true; PE.ui.busy('Saving…');
    await nextFrame();
    const t0 = performance.now();
    let c = null;
    try {
      const P = S.photo, e = S.edits, O = T.outputSize(), B = T.baseSize(), cs = PE.config.save;
      const resized = O.w !== B.w || O.h !== B.h;
      // 1. crop + orientation at the photo's own resolution
      c = document.createElement('canvas'); c.width = B.w; c.height = B.h;
      let x = c.getContext('2d', { willReadFrequently: !resized });
      if (fmt === 'jpeg') { x.fillStyle = cs.jpegBackground; x.fillRect(0, 0, B.w, B.h); }
      PE.view.drawPhoto(x, P, e.crop, e.m, B.w, B.h, 1);   // HPS2 hook (default = drawOriented)
      // 2. PE5 resize: halving / doubling steps with high-quality smoothing
      if (resized) {
        await nextFrame();
        const r = PE.resize.resample(c, O.w, O.h);
        if (r !== c) { c.width = 0; c.height = 0; c = r; }
        x = c.getContext('2d', { willReadFrequently: true });
      }
      // 3. colour + sharpen at full output resolution, in strips
      const eff = PE.adjust.effective(e);
      const lut = PE.adjust.isIdentity(eff) ? null : PE.adjust.build(eff);
      // legacy (PE5): if (lut || eff.sh) await processFull(x, O.w, O.h, lut, eff.sh ? PE.adjust.sharpenAmount(eff.sh) : 0, cs.stripRows);
      if (lut || eff.sh) await processFull(x, O.w, O.h, lut, eff.sh ? PE.adjust.sharpenAmount(eff.sh) : 0, cs.stripRows, PE.view.adjustMask || null);
      const mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise((res) => c.toBlob(res, mime, fmt === 'png' ? undefined : cs.jpegQuality));
      if (!blob) throw new Error('encode failed');
      if (onBlob) { PE.ui.busy(false); onBlob(blob); return; }
      const name = IO.fileName(fmt);
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      IO.lastSave = { name: name, w: O.w, h: O.h, bytes: blob.size, mime: mime, ms: Math.round(performance.now() - t0) };
      PE.ui.busy(false);
      toast('Saved ' + name + ' · ' + O.w + '×' + O.h, 2600);
    } catch (err) {
      PE.ui.busy(false);
      toast('Save failed (photo too large for this device?)', 3200);
      // (before PE-R2) console.warn('[photo-editor-v2] save failed', err);
      console.warn('[hub-photo-editor] save failed', err);
    } finally {
      if (c) { c.width = 0; c.height = 0; }
      busy = false;
    }
  };
})(window.PE);
