/* AI 3D Builder — a3_presets.js: verified parametric Sculta-Pipe archetypes. */

function n(v, digits) {
  const f = Math.pow(10, digits == null ? 4 : digits);
  return String(Math.round(Number(v) * f) / f);
}

function matClause(mat) {
  const c = (mat && mat.color) || [0.35, 0.56, 0.92];
  const metallic = mat && mat.metallic != null ? mat.metallic : 0.12;
  const roughness = mat && mat.roughness != null ? mat.roughness : 0.45;
  let s = 'mat("' + ((mat && mat.name) || 'surface') + '", color=(' +
    n(c[0], 3) + ', ' + n(c[1], 3) + ', ' + n(c[2], 3) + '), metallic=' +
    n(metallic, 2) + ', roughness=' + n(roughness, 2);
  if (mat && mat.transmission > 0.05) {
    s += ', transmission=' + n(mat.transmission, 2) + ', ior=1.45';
  }
  if (mat && mat.emissive) {
    s += ', emissive=(' + n(mat.emissive[0], 2) + ', ' + n(mat.emissive[1], 2) + ', ' + n(mat.emissive[2], 2) + '), emissive_strength=1.8';
  }
  return s + ')';
}

export const ARCHETYPES = {
  mug: {
    label: 'Coffee Mug',
    defaults: { radius: 0.045, height: 0.1, wall: 0.004, handleR: 0.032, bevel: 0.002, hollow: true, hole: false },
    sliders: [
      { key: 'radius', label: 'Radius (m)', min: 0.03, max: 0.08, step: 0.002 },
      { key: 'height', label: 'Height (m)', min: 0.06, max: 0.16, step: 0.005 },
      { key: 'wall', label: 'Wall (m)', min: 0.002, max: 0.01, step: 0.001 },
      { key: 'handleR', label: 'Handle Size', min: 0.018, max: 0.05, step: 0.002 }
    ],
    build: function (p, mat) {
      const m = matClause(mat);
      const bodyOps = p.hollow ? ' | shell(' + n(p.wall) + ', open_top=true)' : '';
      const bev = p.bevel > 0.0005 ? ' | bevel("top_rim", ' + n(Math.min(p.bevel, p.wall * 0.4)) + ')' : '';
      return [
        'mug = cyl(' + n(p.radius) + ', ' + n(p.height) + ', segs=36, z0=0)' + bodyOps + bev + ' | ' + m,
        'handle = arc_tube(center=(' + n(p.radius * 0.98) + ', 0, ' + n(p.height * 0.52) + '), rx=' +
          n(p.handleR * 0.8) + ', rz=' + n(p.handleR) + ', start=-75, end=75, r=' + n(Math.max(0.005, p.wall * 1.6)) + ') | ' + m
      ].join('\n');
    }
  },

  bowl: {
    label: 'Vase / Bowl',
    defaults: { radius: 0.08, height: 0.12, wall: 0.005, neck: 0.55, bevel: 0, hollow: true },
    sliders: [
      { key: 'radius', label: 'Belly Radius', min: 0.04, max: 0.16, step: 0.005 },
      { key: 'height', label: 'Height', min: 0.05, max: 0.28, step: 0.005 },
      { key: 'neck', label: 'Top Ratio', min: 0.3, max: 1.35, step: 0.05 },
      { key: 'wall', label: 'Wall', min: 0.003, max: 0.012, step: 0.001 }
    ],
    build: function (p, mat) {
      const r0 = p.radius * 0.58;
      const r1 = p.radius;
      const r2 = p.radius * p.neck;
      const sh = p.hollow ? ' | shell(' + n(p.wall) + ', open_top=true)' : '';
      return 'vessel = revolve([(' + n(r0) + ', 0), (' + n(r1) + ', ' + n(p.height * 0.42) + '), (' +
        n(r2 * 0.92) + ', ' + n(p.height * 0.78) + '), (' + n(r2) + ', ' + n(p.height) + ')], segs=36)' +
        sh + ' | ' + matClause(mat);
    }
  },

  gear: {
    label: 'Spur Gear',
    defaults: { teeth: 20, mod: 2.0, height: 8.0, bore: 6.0, bevel: 0.3 },
    sliders: [
      { key: 'teeth', label: 'Teeth', min: 8, max: 48, step: 1 },
      { key: 'mod', label: 'Module (mm)', min: 1.0, max: 4.0, step: 0.25 },
      { key: 'height', label: 'Thickness (mm)', min: 3.0, max: 24.0, step: 1.0 },
      { key: 'bore', label: 'Bore Dia (mm)', min: 0, max: 20.0, step: 1.0 }
    ],
    build: function (p, mat) {
      const gearMat = Object.assign({ name: 'steel', color: [0.64, 0.70, 0.78], metallic: 0.88, roughness: 0.26 }, mat || {});
      return [
        'units("mm")',
        'spur_gear = gear(' + Math.round(p.teeth) + ', module=' + n(p.mod, 2) + ', h=' + n(p.height, 2) +
          ', bore=' + n(p.bore, 2) + ', z0=0) | ' + matClause(gearMat)
      ].join('\n');
    }
  },

  bolt: {
    label: 'Hex Bolt',
    defaults: { radius: 5.0, length: 28.0, headH: 6.5, pitch: 1.5, bevel: 0.4 },
    sliders: [
      { key: 'radius', label: 'Shaft Radius (mm)', min: 3.0, max: 12.0, step: 0.5 },
      { key: 'length', label: 'Shaft Length (mm)', min: 12.0, max: 60.0, step: 2.0 },
      { key: 'headH', label: 'Head Height (mm)', min: 4.0, max: 14.0, step: 0.5 },
      { key: 'pitch', label: 'Thread Pitch (mm)', min: 1.0, max: 3.0, step: 0.25 }
    ],
    build: function (p, mat) {
      const m = matClause(Object.assign({ name: 'steel', color: [0.72, 0.75, 0.80], metallic: 0.9, roughness: 0.22 }, mat || {}));
      const turns = Math.max(2, Math.round((p.length * 0.72) / p.pitch));
      return [
        'units("mm")',
        'head = cyl(' + n(p.radius * 1.8, 2) + ', ' + n(p.headH, 2) + ', segs=6, z0=0) | bevel("top_rim", ' + n(p.bevel, 2) + ') | ' + m,
        'shank = cyl(' + n(p.radius * 0.96, 2) + ', ' + n(p.length * 0.3, 2) + ', segs=24, z0=' + n(p.headH, 2) + ') | ' + m,
        'threads = thread(' + n(p.radius * 0.82, 2) + ', ' + n(p.radius, 2) + ', ' + n(p.pitch, 2) + ', ' + turns + ', segs=24) | move(0, 0, ' + n(p.headH + p.length * 0.28, 2) + ') | ' + m
      ].join('\n');
    }
  },

  table: {
    label: 'Table / Desk',
    defaults: { width: 1.4, depth: 0.8, height: 0.75, thick: 0.05, legR: 0.035, bevel: 0.008 },
    sliders: [
      { key: 'width', label: 'Width (m)', min: 0.6, max: 2.4, step: 0.05 },
      { key: 'depth', label: 'Depth (m)', min: 0.4, max: 1.4, step: 0.05 },
      { key: 'height', label: 'Height (m)', min: 0.4, max: 1.1, step: 0.05 },
      { key: 'bevel', label: 'Edge Bevel (m)', min: 0, max: 0.02, step: 0.002 }
    ],
    build: function (p, mat) {
      const wood = matClause(Object.assign({ name: 'oak', color: [0.72, 0.54, 0.34], metallic: 0.05, roughness: 0.55 }, mat || {}));
      const legMat = matClause({ name: 'frame', color: [0.22, 0.24, 0.28], metallic: 0.6, roughness: 0.4 });
      const legH = Math.max(0.2, p.height - p.thick);
      const lx = p.width * 0.5 - p.legR * 2.2;
      const ly = p.depth * 0.5 - p.legR * 2.2;
      const bev = p.bevel > 0.001 ? ' | bevel("all", ' + n(p.bevel) + ')' : '';
      return [
        'top = box(' + n(p.width) + ', ' + n(p.depth) + ', ' + n(p.thick) + ', z0=' + n(legH) + ')' + bev + ' | ' + wood,
        'legs = cyl(' + n(p.legR) + ', ' + n(legH) + ', segs=16, at=[(-' + n(lx) + ', -' + n(ly) + ', ' + n(legH * 0.5) + '), (' +
          n(lx) + ', -' + n(ly) + ', ' + n(legH * 0.5) + '), (-' + n(lx) + ', ' + n(ly) + ', ' + n(legH * 0.5) + '), (' +
          n(lx) + ', ' + n(ly) + ', ' + n(legH * 0.5) + ')]) | ' + legMat
      ].join('\n');
    }
  },

  chair: {
    label: 'Chair',
    defaults: { width: 0.46, depth: 0.46, seatH: 0.45, backH: 0.42, bevel: 0.008 },
    sliders: [
      { key: 'width', label: 'Width (m)', min: 0.35, max: 0.65, step: 0.02 },
      { key: 'seatH', label: 'Seat Height (m)', min: 0.3, max: 0.6, step: 0.02 },
      { key: 'backH', label: 'Back Height (m)', min: 0.2, max: 0.65, step: 0.02 },
      { key: 'bevel', label: 'Edge Bevel', min: 0, max: 0.02, step: 0.002 }
    ],
    build: function (p, mat) {
      const m = matClause(Object.assign({ name: 'wood', color: [0.68, 0.50, 0.32], roughness: 0.55 }, mat || {}));
      const t = 0.035;
      const legH = p.seatH - t;
      const lx = p.width * 0.5 - 0.035;
      const ly = p.depth * 0.5 - 0.035;
      const bev = p.bevel > 0.001 ? ' | bevel("all", ' + n(p.bevel) + ')' : '';
      return [
        'seat = box(' + n(p.width) + ', ' + n(p.depth) + ', ' + n(t) + ', z0=' + n(legH) + ')' + bev + ' | ' + m,
        'back = box(' + n(p.width) + ', ' + n(t) + ', ' + n(p.backH) + ', at=(0, -' + n(p.depth * 0.5 - t * 0.5) + ', ' + n(p.seatH + p.backH * 0.5) + '))' + bev + ' | ' + m,
        'legs = box(0.038, 0.038, ' + n(legH) + ', at=[(-' + n(lx) + ', -' + n(ly) + ', ' + n(legH * 0.5) + '), (' +
          n(lx) + ', -' + n(ly) + ', ' + n(legH * 0.5) + '), (-' + n(lx) + ', ' + n(ly) + ', ' + n(legH * 0.5) + '), (' +
          n(lx) + ', ' + n(ly) + ', ' + n(legH * 0.5) + ')]) | ' + m
      ].join('\n');
    }
  },

  shelf: {
    label: 'Bookcase / Shelf',
    defaults: { width: 0.9, depth: 0.32, height: 1.35, shelves: 4, thick: 0.024 },
    sliders: [
      { key: 'width', label: 'Width (m)', min: 0.5, max: 1.8, step: 0.05 },
      { key: 'height', label: 'Height (m)', min: 0.6, max: 2.2, step: 0.05 },
      { key: 'depth', label: 'Depth (m)', min: 0.2, max: 0.5, step: 0.02 },
      { key: 'shelves', label: 'Shelves', min: 2, max: 7, step: 1 }
    ],
    build: function (p, mat) {
      const m = matClause(Object.assign({ name: 'timber', color: [0.66, 0.48, 0.30], roughness: 0.58 }, mat || {}));
      const t = p.thick;
      const cnt = Math.max(2, Math.round(p.shelves));
      const innerW = p.width - t * 2;
      const sx = p.width * 0.5 - t * 0.5;
      return [
        'sides = box(' + n(t) + ', ' + n(p.depth) + ', ' + n(p.height) + ', at=[(-' + n(sx) + ', 0, ' + n(p.height * 0.5) + '), (' + n(sx) + ', 0, ' + n(p.height * 0.5) + ')]) | ' + m,
        'back_panel = box(' + n(innerW) + ', 0.012, ' + n(p.height) + ', at=(0, -' + n(p.depth * 0.5 - 0.006) + ', ' + n(p.height * 0.5) + ')) | ' + m,
        'boards = box(' + n(innerW) + ', ' + n(p.depth - 0.014) + ', ' + n(t) + ', at=[(0, 0.006, ' + n(t * 0.5) + ' + i * ' + n((p.height - t) / (cnt - 1)) + ') for i in range(' + cnt + ')]) | ' + m
      ].join('\n');
    }
  },

  box: {
    label: 'Enclosure / Box',
    defaults: { width: 0.12, depth: 0.08, height: 0.05, wall: 0.004, bevel: 0.005, hollow: true, hole: false },
    sliders: [
      { key: 'width', label: 'Width (m)', min: 0.04, max: 0.4, step: 0.01 },
      { key: 'depth', label: 'Depth (m)', min: 0.04, max: 0.4, step: 0.01 },
      { key: 'height', label: 'Height (m)', min: 0.02, max: 0.3, step: 0.005 },
      { key: 'bevel', label: 'Corner Bevel', min: 0, max: 0.02, step: 0.001 }
    ],
    build: function (p, mat) {
      const m = matClause(mat);
      let chain = 'enclosure = box(' + n(p.width) + ', ' + n(p.depth) + ', ' + n(p.height) + ', z0=0)';
      if (p.bevel > 0.0005) chain += ' | bevel("vertical", ' + n(Math.min(p.bevel, Math.min(p.width, p.depth) * 0.2)) + ', segs=2)';
      if (p.hollow) chain += ' | shell(' + n(Math.min(p.wall, Math.min(p.width, p.depth) * 0.2)) + ', open_top=true)';
      if (p.hole) chain += ' | cut(cyl(' + n(Math.min(p.width, p.depth) * 0.18) + ', ' + n(p.height * 1.4) + ', segs=24))';
      return chain + ' | ' + m;
    }
  },

  flange: {
    label: 'Mounting Flange',
    defaults: { radius: 40, height: 8, bore: 14, holes: 4, holeR: 3.5, bevel: 1.0 },
    sliders: [
      { key: 'radius', label: 'Outer Radius (mm)', min: 20, max: 90, step: 2 },
      { key: 'height', label: 'Thickness (mm)', min: 3, max: 20, step: 1 },
      { key: 'bore', label: 'Center Bore (mm)', min: 4, max: 40, step: 1 },
      { key: 'holes', label: 'Bolt Holes', min: 2, max: 8, step: 1 }
    ],
    build: function (p, mat) {
      const m = matClause(Object.assign({ name: 'aluminum', color: [0.74, 0.78, 0.84], metallic: 0.88, roughness: 0.28 }, mat || {}));
      const boltR = (p.radius + p.bore) * 0.52;
      const cnt = Math.max(2, Math.round(p.holes));
      return [
        'units("mm")',
        '_center = cyl(' + n(Math.min(p.bore, p.radius * 0.75), 2) + ', ' + n(p.height + 4, 2) + ', segs=32, at=(0, 0, ' + n(p.height * 0.5, 2) + '))',
        '_bolt = cyl(' + n(p.holeR, 2) + ', ' + n(p.height + 4, 2) + ', segs=18)',
        'flange = cyl(' + n(p.radius, 2) + ', ' + n(p.height, 2) + ', segs=48, z0=0) | bevel("top_rim", ' + n(p.bevel, 2) + ') | cut(_center) | cut(_bolt, at=[(' + n(boltR, 2) + ' * cos(2 * pi * i / ' + cnt + '), ' + n(boltR, 2) + ' * sin(2 * pi * i / ' + cnt + '), ' + n(p.height * 0.5, 2) + ') for i in range(' + cnt + ')]) | ' + m
      ].join('\n');
    }
  },

  stand: {
    label: 'Phone Stand',
    defaults: { width: 0.08, depth: 0.09, backH: 0.11, thick: 0.008, bevel: 0.002 },
    sliders: [
      { key: 'width', label: 'Width (m)', min: 0.05, max: 0.16, step: 0.005 },
      { key: 'depth', label: 'Base Depth (m)', min: 0.06, max: 0.16, step: 0.005 },
      { key: 'backH', label: 'Backrest Height (m)', min: 0.06, max: 0.18, step: 0.005 },
      { key: 'thick', label: 'Thickness (m)', min: 0.004, max: 0.015, step: 0.001 }
    ],
    build: function (p, mat) {
      const m = matClause(Object.assign({ name: 'stand', color: [0.22, 0.25, 0.30], metallic: 0.25, roughness: 0.45 }, mat || {}));
      const bev = p.bevel > 0.0005 ? ' | bevel("all", ' + n(p.bevel) + ')' : '';
      return [
        'base = box(' + n(p.width) + ', ' + n(p.depth) + ', ' + n(p.thick) + ', z0=0)' + bev + ' | ' + m,
        'lip = box(' + n(p.width) + ', ' + n(p.thick) + ', 0.018, at=(0, ' + n(p.depth * 0.42) + ', ' + n(p.thick + 0.008) + ')) | ' + m,
        'back = box(' + n(p.width) + ', ' + n(p.thick) + ', ' + n(p.backH) + ', rot=(-25, 0, 0), at=(0, -' + n(p.depth * 0.12) + ', ' + n(p.backH * 0.46) + '))' + bev + ' | ' + m
      ].join('\n');
    }
  },

  house: {
    label: 'Cabin / House',
    defaults: { width: 4.0, depth: 3.2, wallH: 2.2, roofH: 1.4 },
    sliders: [
      { key: 'width', label: 'Width (m)', min: 2.0, max: 8.0, step: 0.2 },
      { key: 'depth', label: 'Depth (m)', min: 2.0, max: 7.0, step: 0.2 },
      { key: 'wallH', label: 'Wall Height (m)', min: 1.5, max: 4.0, step: 0.1 },
      { key: 'roofH', label: 'Roof Pitch (m)', min: 0.6, max: 2.8, step: 0.1 }
    ],
    build: function (p, mat) {
      const wallM = matClause(Object.assign({ name: 'stucco', color: [0.91, 0.87, 0.78], roughness: 0.75 }, mat || {}));
      const roofM = matClause({ name: 'roof', color: [0.68, 0.28, 0.22], roughness: 0.6 });
      const doorM = matClause({ name: 'door', color: [0.38, 0.24, 0.15], roughness: 0.55 });
      const hw = p.width * 0.54;
      const x1 = -p.width * 0.5, x2 = p.width * 0.5;
      return [
        'walls = box(' + n(p.width) + ', ' + n(p.depth) + ', ' + n(p.wallH) + ', z0=0) | ' + wallM,
        'roof = loft([(' + n(p.wallH) + ', [(' + n(-hw) + ', ' + n(-p.depth * 0.56) + '), (' + n(hw) + ', ' + n(-p.depth * 0.56) + '), (' + n(hw) + ', ' + n(p.depth * 0.56) + '), (' + n(-hw) + ', ' + n(p.depth * 0.56) + ')]), (' + n(p.wallH + p.roofH) + ', [(' + n(x1) + ', -0.05), (' + n(x2) + ', -0.05), (' + n(x2) + ', 0.05), (' + n(x1) + ', 0.05)])], segs=16) | ' + roofM,
        'door = box(' + n(p.width * 0.22) + ', 0.12, ' + n(p.wallH * 0.62) + ', at=(0, ' + n(p.depth * 0.5) + ', ' + n(p.wallH * 0.31) + ')) | ' + doorM
      ].join('\n');
    }
  },

  wheel: {
    label: 'Spoked Wheel',
    defaults: { radius: 0.28, tireR: 0.07, spokes: 6 },
    sliders: [
      { key: 'radius', label: 'Wheel Radius (m)', min: 0.12, max: 0.6, step: 0.02 },
      { key: 'tireR', label: 'Tire Thickness (m)', min: 0.03, max: 0.16, step: 0.01 },
      { key: 'spokes', label: 'Spokes', min: 3, max: 12, step: 1 }
    ],
    build: function (p, mat) {
      const tireM = matClause({ name: 'rubber', color: [0.16, 0.17, 0.19], roughness: 0.85 });
      const rimM = matClause(Object.assign({ name: 'alloy', color: [0.76, 0.80, 0.85], metallic: 0.9, roughness: 0.2 }, mat || {}));
      const cnt = Math.max(3, Math.round(p.spokes));
      const spokeLen = p.radius * 0.86;
      return [
        'tire = torus(' + n(p.radius) + ', ' + n(p.tireR) + ', segs=36) | ' + tireM,
        'hub = cyl(' + n(p.radius * 0.24) + ', ' + n(p.tireR * 1.4) + ', segs=24) | ' + rimM,
        'spokes = box(' + n(spokeLen) + ', ' + n(p.tireR * 0.45) + ', ' + n(p.tireR * 0.6) + ', at=(0, 0, 0)) | pattern_radial(' + cnt + ', r=' + n(spokeLen * 0.48) + ', axis=z) | ' + rimM
      ].join('\n');
    }
  },

  lamp: {
    label: 'Table Lamp',
    defaults: { baseR: 0.09, height: 0.34, shadeR: 0.14 },
    sliders: [
      { key: 'baseR', label: 'Base Radius (m)', min: 0.05, max: 0.18, step: 0.01 },
      { key: 'height', label: 'Height (m)', min: 0.2, max: 0.6, step: 0.02 },
      { key: 'shadeR', label: 'Shade Radius (m)', min: 0.08, max: 0.25, step: 0.01 }
    ],
    build: function (p, mat) {
      const baseM = matClause({ name: 'brass', color: [0.78, 0.64, 0.30], metallic: 0.85, roughness: 0.3 });
      const shadeM = matClause(Object.assign({ name: 'shade', color: [0.96, 0.92, 0.82], roughness: 0.7, emissive: [1.0, 0.82, 0.52] }, mat || {}));
      const stemH = p.height * 0.65;
      const shadeH = p.height * 0.38;
      return [
        'base = cyl(' + n(p.baseR) + ', 0.028, segs=32, z0=0) | bevel("top_rim", 0.006) | ' + baseM,
        'stem = cyl(0.014, ' + n(stemH) + ', segs=20, z0=0.025) | ' + baseM,
        'shade = cone(' + n(p.shadeR) + ', ' + n(p.shadeR * 0.58) + ', ' + n(shadeH) + ', segs=32, z0=' + n(stemH * 0.85) + ') | shell(0.006, open_top=true) | ' + shadeM
      ].join('\n');
    }
  },

  text: {
    label: '3D Text Plaque',
    defaults: { text: 'HUB OS', size: 0.22, depth: 0.05, bevel: 0.005 },
    sliders: [
      { key: 'size', label: 'Text Height (m)', min: 0.08, max: 0.6, step: 0.02 },
      { key: 'depth', label: 'Text Depth (m)', min: 0.02, max: 0.18, step: 0.01 }
    ],
    build: function (p, mat) {
      const txt = String(p.text || 'HUB OS').replace(/"/g, '').slice(0, 24) || 'HUB OS';
      const w = Math.max(0.4, txt.length * p.size * 0.72 + 0.14);
      const h = p.size * 1.6;
      const baseM = matClause({ name: 'slate', color: [0.18, 0.21, 0.26], metallic: 0.3, roughness: 0.45 });
      const txtM = matClause(Object.assign({ name: 'gold', color: [0.92, 0.74, 0.28], metallic: 0.85, roughness: 0.25 }, mat || {}));
      return [
        'plaque = box(' + n(w) + ', 0.04, ' + n(h) + ', z0=0) | bevel("all", ' + n(p.bevel) + ') | ' + baseM,
        'letters = text3d("' + txt + '", height=' + n(p.size) + ', depth=' + n(p.depth) + ') | rot(90, 0, 0) | move(' + n(-w * 0.36) + ', 0.04, ' + n(h * 0.32) + ') | ' + txtM
      ].join('\n');
    }
  },

  primitive: {
    label: 'Custom Shape',
    defaults: { shape: 'box', size: 1.0, height: 1.0, bevel: 0.06, hollow: false, hole: false },
    sliders: [
      { key: 'size', label: 'Size / Radius (m)', min: 0.2, max: 3.0, step: 0.1 },
      { key: 'height', label: 'Height (m)', min: 0.2, max: 3.0, step: 0.1 },
      { key: 'bevel', label: 'Bevel (m)', min: 0, max: 0.25, step: 0.01 }
    ],
    build: function (p, mat) {
      const m = matClause(mat);
      let base;
      if (p.shape === 'sphere') base = 'shape = sphere(' + n(p.size * 0.5) + ', segs=32) | move(0, 0, ' + n(p.size * 0.5) + ')';
      else if (p.shape === 'cyl') base = 'shape = cyl(' + n(p.size * 0.5) + ', ' + n(p.height) + ', segs=32, z0=0)';
      else if (p.shape === 'cone') base = 'shape = cone(' + n(p.size * 0.5) + ', 0.02, ' + n(p.height) + ', segs=32, z0=0)';
      else if (p.shape === 'torus') base = 'shape = torus(' + n(p.size * 0.5) + ', ' + n(p.size * 0.16) + ', segs=32) | move(0, 0, ' + n(p.size * 0.16) + ')';
      else base = 'shape = box(' + n(p.size) + ', ' + n(p.size) + ', ' + n(p.height) + ', z0=0)';
      if (p.bevel > 0.005 && (p.shape === 'box' || p.shape === 'cyl')) {
        const edge = p.shape === 'cyl' ? 'top_rim' : 'all';
        base += ' | bevel("' + edge + '", ' + n(Math.min(p.bevel, Math.min(p.size, p.height) * 0.2)) + ')';
      }
      if (p.hollow && (p.shape === 'box' || p.shape === 'cyl')) {
        base += ' | shell(' + n(Math.max(0.02, Math.min(p.size, p.height) * 0.08)) + ', open_top=true)';
      }
      if (p.hole) {
        base += ' | cut(cyl(' + n(p.size * 0.18) + ', ' + n(Math.max(p.size, p.height) * 1.6) + ', segs=24, at=(0, 0, ' + n(p.height * 0.5) + ')))';
      }
      return base + ' | ' + m;
    }
  }
};
