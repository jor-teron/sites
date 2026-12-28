/* ============================================================
   FILE: modules/writer-zip.js
   DF25: was modules/draftly-zip.js (global Draftly is now Writer).
   PROJECT: Writer
   ROLE: Tiny ZIP writer (method 0 = stored, no compression) for "Export all".
         DOCX files are already compressed, so storing them costs nothing.
   API:  Writer.zip.build([{ name, data: Uint8Array | ArrayBuffer, flags? }]) → Blob
         flags defaults to 0x0800 (UTF-8 names). Pass 0 for an ODT mimetype entry.
         Writer.zip.crc32(Uint8Array) → unsigned int
   Names are written as UTF-8 (flag bit 11). Up to 65535 files, < 4 GB.
   No DOM, no storage. Works from file://.
   ============================================================ */

/* (before DF25) var Draftly = window.Draftly || {}; window.Draftly = Draftly; */
var Writer = window.Writer || {};
window.Writer = Writer;

Writer.zip = {};

Writer.zip.table = (function () {
  var t = new Uint32Array(256), n, k, c;
  for (n = 0; n < 256; n++) {
    c = n;
    for (k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

Writer.zip.crc32 = function crc32(bytes) {
  var c = 0xFFFFFFFF, t = Writer.zip.table, i;
  for (i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
};

/* MS-DOS date / time of "now". */
Writer.zip.dosStamp = function dosStamp(d) {
  d = d || new Date();
  var year = Math.max(1980, d.getFullYear());
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  };
};

Writer.zip.build = function build(entries) {
  var MAX_U16 = 65535, MAX_U32 = 0xFFFFFFFF;
  var enc = new TextEncoder(), parts = [], central = [], offset = 0, stamp = Writer.zip.dosStamp();
  if (entries.length > MAX_U16) throw new Error('Too many files for a ZIP');
  entries.forEach(function (e) {
    var data = e.data instanceof Uint8Array ? e.data : new Uint8Array(e.data);
    var name = enc.encode(e.name);
    if (name.length > MAX_U16) throw new Error('ZIP entry name too long');
    if (offset + 30 + name.length + data.length > MAX_U32) throw new Error('ZIP archive too large');
    var crc = Writer.zip.crc32(data);
    var lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);              /* version needed */
    /* (before DW8) lh.setUint16(6, 0x0800, true); */
    /* DW8: mimetype in an .odt must be stored with flags 0 and no extra field. */
    var flags = e.flags != null ? e.flags : 0x0800;   /* default: UTF-8 names */
    lh.setUint16(6, flags, true);
    lh.setUint16(8, 0, true);               /* stored */
    lh.setUint16(10, stamp.time, true);
    lh.setUint16(12, stamp.date, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true);
    lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true);
    lh.setUint16(28, 0, true);
    parts.push(lh.buffer, name, data);
    var ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);              /* version made by */
    ch.setUint16(6, 20, true);
    /* (before DW8) ch.setUint16(8, 0x0800, true); */
    ch.setUint16(8, flags, true);
    ch.setUint16(10, 0, true);
    ch.setUint16(12, stamp.time, true);
    ch.setUint16(14, stamp.date, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true);
    ch.setUint32(24, data.length, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(ch.buffer, name);
    offset += 30 + name.length + data.length;
  });
  var cdSize = 0;
  central.forEach(function (c) { cdSize += c.byteLength !== undefined ? c.byteLength : c.length; });
  if (offset + cdSize + 22 > MAX_U32) throw new Error('ZIP archive too large');
  var end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  return new Blob(parts.concat(central, [end.buffer]), { type: 'application/zip' });
};
