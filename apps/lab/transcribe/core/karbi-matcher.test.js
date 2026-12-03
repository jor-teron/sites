const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { KarbiMatcher } = require('./karbi-matcher');

const dictPath = path.join(__dirname, '..', 'data', 'karbi-dict.json');
const entries = JSON.parse(fs.readFileSync(dictPath, 'utf8'));

const matcher = new KarbiMatcher().init(entries);

assert(matcher.ready, 'KarbiMatcher should be ready after init');
assert(entries.length > 3000, 'Dictionary should contain over 3000 Karbi entries');

// Exact match test (e.g. "aaphi" -> after, "abiri" -> garden)
const exactRes = matcher.assist('aaphi we go to abiri');
assert(exactRes.matches.length >= 2, 'Should match exact Karbi words');
assert.strictEqual(exactRes.matches[0].karbi, 'aaphi');
assert.strictEqual(exactRes.matches[0].type, 'exact');

// Fuzzy phonetic match test (e.g. "abakus" -> "abakas", "achom" -> "acham")
const fuzzyRes = matcher.assist('look at the abakus');
assert(fuzzyRes.matches.some((m) => m.karbi === 'abakas'), 'Should fuzzy-match abakus -> abakas');

// English stopwords should not be replaced
const stopRes = matcher.assist('the and is are hello');
assert.strictEqual(stopRes.matches.length, 0, 'Common English stopwords must not be replaced');
assert.strictEqual(stopRes.text, 'the and is are hello');

console.log(`PASS: All KarbiMatcher unit tests passed (${entries.length} dictionary entries loaded).`);
