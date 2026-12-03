/*
 * Karbi dictionary phonetic & fuzzy matcher for Transcribe.
 * Works in browser (window.KarbiMatcher) and Node (module.exports).
 */
(function (root) {
  'use strict';

  const ENGLISH_STOPWORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'for',
    'of', 'with', 'by', 'from', 'up', 'about', 'into', 'over', 'after', 'is',
    'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do',
    'does', 'did', 'will', 'would', 'shall', 'should', 'may', 'might', 'must',
    'can', 'could', 'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him',
    'her', 'us', 'them', 'my', 'your', 'his', 'its', 'our', 'their', 'this',
    'that', 'these', 'those', 'what', 'which', 'who', 'whom', 'where', 'when',
    'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other',
    'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so', 'than',
    'too', 'very', 'just', 'now', 'here', 'there', 'then', 'once', 'yes', 'no',
    'ok', 'okay', 'hello', 'hi', 'hey', 'well', 'like', 'good', 'bad', 'one',
    'two', 'three', 'four', 'five', 'time', 'day', 'way', 'man', 'men', 'get',
    'got', 'go', 'going', 'went', 'come', 'came', 'see', 'saw', 'know', 'knew',
    'take', 'took', 'make', 'made', 'say', 'said', 'tell', 'told', 'think'
  ]);

  function normalize(word) {
    return String(word || '')
      .toLowerCase()
      .replace(/[^a-z0-9'-]/g, '')
      .replace(/^-+|-+$/g, '');
  }

  function stripHyphens(word) {
    return normalize(word).replace(/[-']/g, '');
  }

  function phoneticKey(word) {
    let s = stripHyphens(word);
    if (!s) return '';
    s = s
      .replace(/ph/g, 'f')
      .replace(/kh/g, 'k')
      .replace(/th/g, 't')
      .replace(/dh/g, 'd')
      .replace(/bh/g, 'b')
      .replace(/gh/g, 'g')
      .replace(/ch/g, 'c')
      .replace(/sh/g, 's')
      .replace(/ng/g, 'n')
      .replace(/aa+/g, 'a')
      .replace(/ee+/g, 'i')
      .replace(/oo+/g, 'u')
      .replace(/([a-z])\1+/g, '$1');
    return s;
  }

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    const dp = new Array(n + 1);
    for (let j = 0; j <= n; j++) dp[j] = j;
    for (let i = 1; i <= m; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= n; j++) {
        const temp = dp[j];
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
        prev = temp;
      }
    }
    return dp[n];
  }

  function similarity(a, b) {
    const maxLen = Math.max(a.length, b.length);
    if (maxLen === 0) return 1;
    return 1 - levenshtein(a, b) / maxLen;
  }

  class KarbiMatcher {
    constructor() {
      this.entries = [];
      this.exactMap = new Map();
      this.phoneticBuckets = new Map();
      this.ready = false;
    }

    init(entries) {
      this.entries = [];
      this.exactMap.clear();
      this.phoneticBuckets.clear();

      if (!Array.isArray(entries)) return this;

      for (let i = 0; i < entries.length; i++) {
        const item = entries[i];
        if (!item || !item.k) continue;
        const karbi = String(item.k).trim();
        const meaning = String(item.e || '').trim();
        const clean = stripHyphens(karbi);
        if (!clean) continue;

        const record = {
          k: karbi,
          e: meaning,
          clean: clean,
          phonetic: phoneticKey(clean)
        };
        this.entries.push(record);

        if (!this.exactMap.has(clean)) {
          this.exactMap.set(clean, record);
        }

        // Index by first character of phonetic key for fast lookup
        const bucketKey = record.phonetic[0] || '_';
        if (!this.phoneticBuckets.has(bucketKey)) {
          this.phoneticBuckets.set(bucketKey, []);
        }
        this.phoneticBuckets.get(bucketKey).push(record);
      }

      this.ready = true;
      return this;
    }

    async loadFromUrl(url) {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error('Failed to load Karbi dictionary: ' + res.status);
      }
      const data = await res.json();
      return this.init(data);
    }

    findMatch(token) {
      if (!this.ready) return null;
      const clean = stripHyphens(token);
      if (!clean || clean.length < 3) return null;

      // 1. Exact match (even if it looks like a short word, exact dictionary hit wins)
      if (this.exactMap.has(clean) && !ENGLISH_STOPWORDS.has(clean)) {
        const hit = this.exactMap.get(clean);
        return { karbi: hit.k, meaning: hit.e, type: 'exact', score: 1 };
      }

      // Skip fuzzy replacement for common English stopwords
      if (ENGLISH_STOPWORDS.has(clean) || clean.length < 4) {
        return null;
      }

      // 2. Phonetic + edit-distance fuzzy match within same initial phonetic bucket
      const pKey = phoneticKey(clean);
      const bucket = this.phoneticBuckets.get(pKey[0] || '_') || [];

      let best = null;
      let bestScore = 0;

      for (let i = 0; i < bucket.length; i++) {
        const cand = bucket[i];
        if (Math.abs(cand.clean.length - clean.length) > 3) continue;

        const pSim = similarity(pKey, cand.phonetic);
        if (pSim < 0.72) continue;

        const cSim = similarity(clean, cand.clean);
        const combined = pSim * 0.65 + cSim * 0.35;

        if (combined > bestScore) {
          bestScore = combined;
          best = cand;
        }
      }

      if (best && bestScore >= 0.76) {
        return {
          karbi: best.k,
          meaning: best.e,
          type: 'fuzzy',
          score: Number(bestScore.toFixed(2))
        };
      }

      return null;
    }

    assist(rawText) {
      const text = String(rawText || '').trim();
      if (!text) {
        return { text: '', tokens: [], matches: [] };
      }

      // Split preserving whitespace and punctuation
      const parts = text.split(/(\s+)/);
      const tokens = [];
      const matches = [];
      const outParts = [];

      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (/^\s+$/.test(part)) {
          outParts.push(part);
          tokens.push({ text: part, isSpace: true });
          continue;
        }

        // Separate leading/trailing punctuation
        const m = part.match(/^([^a-zA-Z0-9'-]*)([a-zA-Z0-9'-]+)([^a-zA-Z0-9'-]*)$/);
        if (!m) {
          outParts.push(part);
          tokens.push({ text: part, isSpace: false });
          continue;
        }

        const [, lead, core, trail] = m;
        const match = this.findMatch(core);
        if (match) {
          const replaced = lead + match.karbi + trail;
          outParts.push(replaced);
          matches.push({
            original: core,
            karbi: match.karbi,
            meaning: match.meaning,
            type: match.type,
            score: match.score
          });
          tokens.push({
            text: replaced,
            lead: lead,
            core: match.karbi,
            trail: trail,
            original: core,
            meaning: match.meaning,
            matchType: match.type,
            isSpace: false
          });
        } else {
          outParts.push(part);
          tokens.push({ text: part, isSpace: false });
        }
      }

      return {
        text: outParts.join(''),
        tokens: tokens,
        matches: matches
      };
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { KarbiMatcher, normalize, phoneticKey, similarity };
  } else {
    root.KarbiMatcher = KarbiMatcher;
  }
})(typeof window !== 'undefined' ? window : globalThis);
