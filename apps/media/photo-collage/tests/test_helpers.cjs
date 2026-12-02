const fs = require('node:fs');
const path = require('node:path');

const appDir = path.resolve(__dirname, '..');
const PhotoCollage = require(path.join(appDir, 'photo_collage.js'));

function readAllUiCss() {
  const uiDir = path.join(appDir, 'ui');
  return fs.readdirSync(uiDir)
    .filter((name) => name.endsWith('.css'))
    .sort()
    .map((name) => fs.readFileSync(path.join(uiDir, name), 'utf8'))
    .join('\n');
}

module.exports = {
  appDir,
  PhotoCollage,
  readAllUiCss
};
