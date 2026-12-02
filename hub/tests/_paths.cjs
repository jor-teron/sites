'use strict';
// H185: repo root for Hub tests (the folder that contains hub/, desktop/, apps/).
// Tests live in hub/tests/<group>/, so they load this as require('../_paths.cjs').
// (before H185) each file used: const ROOT = path.join(__dirname, '..', '..');
const path = require('node:path');
const ROOT = path.join(__dirname, '..', '..');
module.exports = { ROOT };
