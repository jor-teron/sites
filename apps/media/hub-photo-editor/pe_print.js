/*
 * Hub Photo Editor — print (pe_print.js). "Print 🖨" in the Save menu: renders the CURRENT
 * edits full-size (same path as Save, via PE.io.save(fmt, onBlob)) and hands that image
 * alone to the browser's own print dialog.
 */
(function (PE) {
  'use strict';
  // Hand one image/PDF blob alone to the browser's own print dialog (same approach as hub/viewer/hub_viewer.js):
  // PDF → hidden iframe with the blob URL; image → srcdoc iframe fitting the image to the page.
  // Fallback: open the blob in a new tab (the browser's own viewer prints it).
  let frame = null;
  function printBlob(blob, kind, opt) {
    const rawPg = opt && opt.page;   // HPS5 (Photo Studio): { wIn, hIn } = print at that true paper size, no margin
    const pg = rawPg && Number.isFinite(rawPg.wIn) && rawPg.wIn > 0 && Number.isFinite(rawPg.hIn) && rawPg.hIn > 0 ? rawPg : null;
    const url = URL.createObjectURL(blob);
    if (frame) frame.remove();
    const f = frame = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    const fire = () => {
      try { f.contentWindow.focus(); f.contentWindow.print(); }
      catch (_) { window.open(url, '_blank'); }
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    };
    const fail = () => {
      URL.revokeObjectURL(url);
      if (f === frame) frame = null;
      f.remove();
      if (PE.ui && PE.ui.toast) PE.ui.toast('Could not load image for printing', 2600);
    };
    if (kind === 'pdf') { f.onload = fire; f.src = url; }
    else {
      f.onload = () => {
        const im = f.contentDocument && f.contentDocument.querySelector('img');
        if (!im) { fail(); return; }
        if (!im.complete) { im.onload = fire; im.onerror = fail; }
        else if (im.naturalWidth > 0) fire();
        else fail();
      };
      f.srcdoc = pg ? '<!doctype html><html><head><style>@page{size:' + pg.wIn + 'in ' + pg.hIn + 'in;margin:0}html,body{margin:0}' +
        'img{display:block;width:' + pg.wIn + 'in;height:' + pg.hIn + 'in}</style></head><body><img src="' + url + '" alt=""></body></html>' :
        '<!doctype html><html><head><style>@page{margin:10mm}html,body{margin:0;height:100%}' +
        'body{display:flex;align-items:center;justify-content:center}' +
        'img{max-width:100%;max-height:100vh;object-fit:contain}</style></head><body><img src="' + url + '" alt=""></body></html>';
    }
    document.body.appendChild(f);
  }
  PE.printBlob = printBlob;      // HPS5: Photo Studio prints blank pages with { page }
  PE.print = () => PE.io.save('jpeg', (blob) => printBlob(blob, 'image'));
})(window.PE);
