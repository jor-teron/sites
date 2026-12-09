/* AI 3D Builder — a3_planner.js: 100% offline prompt parser, follow-up editor, and Sculta-Pipe builder. */

import { ARCHETYPES } from './a3_presets.js';

const COLORS = {
  red: [0.84, 0.22, 0.22],
  crimson: [0.75, 0.12, 0.20],
  orange: [0.92, 0.48, 0.16],
  amber: [0.90, 0.65, 0.18],
  yellow: [0.94, 0.80, 0.22],
  gold: [0.88, 0.70, 0.26],
  brass: [0.80, 0.64, 0.28],
  bronze: [0.68, 0.45, 0.24],
  copper: [0.82, 0.44, 0.28],
  green: [0.22, 0.70, 0.36],
  emerald: [0.14, 0.62, 0.42],
  teal: [0.16, 0.64, 0.66],
  cyan: [0.18, 0.72, 0.86],
  blue: [0.24, 0.52, 0.92],
  navy: [0.14, 0.24, 0.54],
  purple: [0.56, 0.32, 0.84],
  pink: [0.92, 0.44, 0.64],
  white: [0.94, 0.95, 0.97],
  silver: [0.78, 0.81, 0.85],
  gray: [0.52, 0.56, 0.62],
  grey: [0.52, 0.56, 0.62],
  black: [0.14, 0.15, 0.17],
  wood: [0.70, 0.50, 0.30],
  oak: [0.74, 0.56, 0.36],
  walnut: [0.42, 0.27, 0.18],
  terracotta: [0.82, 0.40, 0.28],
  ceramic: [0.90, 0.88, 0.84]
};

const KEYWORDS = [
  { key: 'mug', re: /\b(mug|cup|teacup|coffee)\b/i },
  { key: 'bowl', re: /\b(bowl|vase|pot|chalice|goblet|urn|planter)\b/i },
  { key: 'gear', re: /\b(gear|cog|sprocket|pinion)\b/i },
  { key: 'bolt', re: /\b(bolt|screw|fastener|threaded)\b/i },
  { key: 'lamp', re: /\b(lamp|lantern|light\s*shade)\b/i },
  { key: 'stand', re: /\b(phone\s*stand|tablet\s*stand|holder|dock|cradle)\b/i },
  { key: 'table', re: /\b(table|desk|bench|stand\s*table)\b/i },
  { key: 'chair', re: /\b(chair|stool|seat)\b/i },
  { key: 'shelf', re: /\b(shelf|shelves|bookcase|bookshelf|rack|cabinet)\b/i },
  { key: 'flange', re: /\b(flange|bracket|plate|mount|washer|disc)\b/i },
  { key: 'house', re: /\b(house|cabin|home|cottage|shed|building)\b/i },
  { key: 'wheel', re: /\b(wheel|tire|tyre|rim)\b/i },
  { key: 'text', re: /\b(sign|plaque|nameplate|text|badge|logo)\b/i },
  { key: 'box', re: /\b(enclosure|case|tray|crate|container|bin|bucket)\b/i }
];

const FOLLOWUP_RE = /\b(make\s+it|make\s+the|set\s+|change\s+|turn\s+it|add\s+(?:a\s+)?(?:hole|bevel|rim)|remove\s+(?:the\s+)?hole|taller|shorter|wider|narrower|bigger|larger|smaller|thicker|thinner|more\s+|fewer\s+|less\s+|hollow|solid|round(?:ed)?)\b/i;

function parseHexColor(text) {
  const m = text.match(/#([0-9a-f]{6})\b/i);
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function extractMaterial(text, prevMat) {
  const mat = Object.assign({ name: 'surface', color: [0.32, 0.55, 0.92], metallic: 0.12, roughness: 0.45 }, prevMat || {});
  const hex = parseHexColor(text);
  if (hex) mat.color = hex;
  Object.keys(COLORS).forEach(function (name) {
    if (new RegExp('\\b' + name + '\\b', 'i').test(text)) {
      mat.color = COLORS[name].slice();
      mat.name = name;
      if (name === 'gold' || name === 'brass' || name === 'silver' || name === 'copper' || name === 'bronze') {
        mat.metallic = 0.88;
        mat.roughness = 0.25;
      }
    }
  });
  if (/\b(metal|metallic|steel|chrome|aluminum|aluminium|iron)\b/i.test(text)) {
    mat.metallic = 0.9;
    mat.roughness = 0.24;
  } else if (/\b(matte|clay|ceramic|chalk|plaster)\b/i.test(text)) {
    mat.metallic = 0.04;
    mat.roughness = 0.78;
  } else if (/\b(gloss|glossy|shiny|polished|plastic)\b/i.test(text)) {
    mat.metallic = 0.08;
    mat.roughness = 0.16;
  } else if (/\b(glass|crystal|clear|transparent)\b/i.test(text)) {
    mat.metallic = 0.05;
    mat.roughness = 0.08;
    mat.transmission = 0.82;
  }
  return mat;
}

function extractUnitFactor(text) {
  if (/\bmm\b/i.test(text)) return 0.001;
  if (/\bcm\b/i.test(text)) return 0.01;
  return 1;
}

function applyModifiers(text, params) {
  if (/\b(round|rounded|bevel|beveled|chamfer|smooth)\b/i.test(text)) {
    if ('bevel' in params && (!params.bevel || params.bevel < 0.002)) {
      params.bevel = params.teeth != null || params.holes != null ? 1.0 : 0.012;
    }
  }
  if (/\b(sharp|no\s+bevel|unbeveled)\b/i.test(text) && 'bevel' in params) params.bevel = 0;
  if (/\b(hollow|open|shell|cup|tray)\b/i.test(text) && 'hollow' in params) params.hollow = true;
  if (/\b(solid|filled|closed)\b/i.test(text) && 'hollow' in params) params.hollow = false;
  if (/\b(hole|bore|pierce|cutout)\b/i.test(text) && 'hole' in params) params.hole = true;
  if (/\b(no\s+hole|plug|fill\s+hole)\b/i.test(text) && 'hole' in params) params.hole = false;

  const teethM = text.match(/(\d+)\s*(?:tooth|teeth)\b/i);
  if (teethM && 'teeth' in params) params.teeth = Math.max(8, Math.min(64, parseInt(teethM[1], 10)));

  const shelfM = text.match(/(\d+)\s*(?:shelf|shelves|tier|tiers|level|levels)\b/i);
  if (shelfM && 'shelves' in params) params.shelves = Math.max(2, Math.min(8, parseInt(shelfM[1], 10)));

  const holeM = text.match(/(\d+)\s*(?:bolt\s*)?holes?\b/i);
  if (holeM && 'holes' in params) params.holes = Math.max(2, Math.min(12, parseInt(holeM[1], 10)));

  const spokeM = text.match(/(\d+)\s*spokes?\b/i);
  if (spokeM && 'spokes' in params) params.spokes = Math.max(3, Math.min(16, parseInt(spokeM[1], 10)));

  const quoteM = text.match(/["']([^"']{1,24})["']/);
  if (quoteM && 'text' in params) params.text = quoteM[1];
  else if ('text' in params) {
    const sayM = text.match(/\b(?:saying|text|label|word)\s+([a-z0-9 _-]{1,20})/i);
    if (sayM) params.text = sayM[1].trim().toUpperCase();
  }
}

function applyRelativeEdits(text, params) {
  const scaleHeight = /\b(taller|higher)\b/i.test(text) ? 1.25 : (/\b(shorter|lower)\b/i.test(text) ? 0.8 : 1);
  const scaleWidth = /\b(wider|broader)\b/i.test(text) ? 1.25 : (/\b(narrower|slimmer)\b/i.test(text) ? 0.8 : 1);
  const scaleAll = /\b(bigger|larger|scale\s*up)\b/i.test(text) ? 1.25 : (/\b(smaller|tiny|shrink|scale\s*down)\b/i.test(text) ? 0.8 : 1);
  const scaleThick = /\b(thicker|sturdier)\b/i.test(text) ? 1.3 : (/\b(thinner)\b/i.test(text) ? 0.75 : 1);

  ['height', 'wallH', 'backH', 'seatH', 'length'].forEach(function (k) {
    if (k in params) params[k] = Number((params[k] * scaleHeight * scaleAll).toFixed(4));
  });
  ['width', 'depth', 'radius', 'size', 'baseR', 'shadeR'].forEach(function (k) {
    if (k in params) params[k] = Number((params[k] * scaleWidth * scaleAll).toFixed(4));
  });
  ['wall', 'thick', 'tireR'].forEach(function (k) {
    if (k in params) params[k] = Number((params[k] * scaleThick).toFixed(4));
  });
  if (/\bmore\s+teeth\b/i.test(text) && 'teeth' in params) params.teeth = Math.min(64, params.teeth + 4);
  if (/\b(fewer|less)\s+teeth\b/i.test(text) && 'teeth' in params) params.teeth = Math.max(8, params.teeth - 4);
  if (/\bmore\s+shelves\b/i.test(text) && 'shelves' in params) params.shelves = Math.min(8, params.shelves + 1);
  if (/\b(fewer|less)\s+shelves\b/i.test(text) && 'shelves' in params) params.shelves = Math.max(2, params.shelves - 1);
  if (/\bmore\s+holes\b/i.test(text) && 'holes' in params) params.holes = Math.min(12, params.holes + 2);
  if (/\bmore\s+spokes\b/i.test(text) && 'spokes' in params) params.spokes = Math.min(16, params.spokes + 2);
}

function detectArchetype(text) {
  for (let i = 0; i < KEYWORDS.length; i++) {
    if (KEYWORDS[i].re.test(text)) return { key: KEYWORDS[i].key, shape: null };
  }
  if (/\b(sphere|ball|orb)\b/i.test(text)) return { key: 'primitive', shape: 'sphere' };
  if (/\b(cylinder|pillar|column|rod|pipe|tube)\b/i.test(text)) return { key: 'primitive', shape: 'cyl' };
  if (/\b(cone|funnel|pyramid|spire)\b/i.test(text)) return { key: 'primitive', shape: 'cone' };
  if (/\b(torus|donut|ring)\b/i.test(text)) return { key: 'primitive', shape: 'torus' };
  if (/\b(box|cube|block|brick)\b/i.test(text)) return { key: 'primitive', shape: 'box' };
  return null;
}

/** Rebuild Sculta-Pipe code from an existing plan object (e.g. after slider edit). */
export function buildFromPlan(plan) {
  const spec = ARCHETYPES[plan.archetype] || ARCHETYPES.primitive;
  return {
    archetype: plan.archetype,
    label: spec.label,
    params: Object.assign({}, plan.params),
    sliders: spec.sliders || [],
    material: Object.assign({}, plan.material),
    code: spec.build(plan.params, plan.material),
    isFollowUp: !!plan.isFollowUp,
    summary: plan.summary
  };
}

/** Parse a natural-language prompt (new or follow-up) into a Sculta-Pipe plan completely offline. */
export function planFromPrompt(promptText, prevPlan) {
  const text = String(promptText || '').trim();
  if (!text) return null;

  const detected = detectArchetype(text);
  const isFollowUp = !!(prevPlan && (!detected || FOLLOWUP_RE.test(text)));

  let archetype = isFollowUp ? prevPlan.archetype : (detected ? detected.key : 'primitive');
  const spec = ARCHETYPES[archetype] || ARCHETYPES.primitive;
  const params = isFollowUp ? Object.assign({}, prevPlan.params) : Object.assign({}, spec.defaults);
  if (!isFollowUp && detected && detected.shape) params.shape = detected.shape;

  const material = extractMaterial(text, isFollowUp ? prevPlan.material : null);
  applyModifiers(text, params);
  if (isFollowUp) applyRelativeEdits(text, params);

  const dimM = text.match(/(\d+(?:\.\d+)?)\s*(mm|cm|m)\b/i);
  if (dimM && archetype !== 'gear' && archetype !== 'bolt' && archetype !== 'flange') {
    const valM = parseFloat(dimM[1]) * extractUnitFactor(dimM[2]);
    if (valM > 0.005 && valM < 10) {
      if ('height' in params && /\b(tall|high|height)\b/i.test(text)) params.height = valM;
      else if ('width' in params && /\b(wide|width)\b/i.test(text)) params.width = valM;
      else if ('size' in params) params.size = valM;
    }
  }

  const plan = {
    archetype: archetype,
    label: spec.label,
    params: params,
    sliders: spec.sliders || [],
    material: material,
    isFollowUp: isFollowUp,
    summary: (isFollowUp ? 'Updated ' : 'Built ') + spec.label
  };
  return buildFromPlan(plan);
}
