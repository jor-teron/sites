/*
 * Transcribe UI controller: wires SpeechEngine, KarbiMatcher, and stacked 5s cards.
 */
(function () {
  'use strict';

  const micBtn = document.getElementById('micBtn');
  const micLabel = document.getElementById('micLabel');
  const langSelect = document.getElementById('langSelect');
  const clearBtn = document.getElementById('clearBtn');
  const statusText = document.getElementById('statusText');
  const levelFill = document.getElementById('levelFill');
  const segmentFill = document.getElementById('segmentFill');
  const segmentCountdown = document.getElementById('segmentCountdown');
  const feed = document.getElementById('feed');
  const emptyState = document.getElementById('emptyState');
  const interimText = document.getElementById('interimText');

  const matcher = new window.KarbiMatcher();

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderKarbiTokens(assisted) {
    if (!assisted || !Array.isArray(assisted.tokens)) {
      return escapeHtml(assisted ? assisted.text : '');
    }
    return assisted.tokens
      .map((tok) => {
        if (tok.isSpace) return tok.text;
        if (tok.matchType) {
          const title = `${tok.original} → ${tok.karbi}${tok.meaning ? ' (' + tok.meaning + ')' : ''}`;
          return (
            escapeHtml(tok.lead || '') +
            `<span class="karbi-hit" title="${escapeHtml(title)}">${escapeHtml(tok.core)}</span>` +
            escapeHtml(tok.trail || '')
          );
        }
        return escapeHtml(tok.text);
      })
      .join('');
  }

  function appendSegmentCard(segment) {
    if (emptyState) {
      emptyState.hidden = true;
    }

    const assisted = matcher.assist(segment.rawText);
    const matchCount = assisted.matches.length;

    const card = document.createElement('article');
    card.className = 'segment-card';

    const badgeHtml = matchCount > 0
      ? `<span class="karbi-badge">${matchCount} Karbi match${matchCount > 1 ? 'es' : ''}</span>`
      : '';

    card.innerHTML = `
      <div class="card-header">
        <span class="timestamp">[${escapeHtml(segment.timestamp)}]</span>
        ${badgeHtml}
      </div>
      <div class="card-row">
        <span class="row-label">Raw Transcribe</span>
        <p class="row-text">${escapeHtml(segment.rawText)}</p>
      </div>
      <div class="card-row">
        <span class="row-label is-karbi">Karbi-Assisted Transcribe</span>
        <p class="row-text">${renderKarbiTokens(assisted)}</p>
      </div>
    `;

    feed.appendChild(card);
    feed.scrollTop = feed.scrollHeight;
  }

  function updateMicButton(isOn) {
    micBtn.classList.toggle('is-on', isOn);
    micBtn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    micLabel.textContent = isOn ? 'Mic ON' : 'Mic OFF';
  }

  const engine = new window.SpeechEngine({
    lang: langSelect.value,
    onSegment: appendSegmentCard,
    onInterim: (text) => {
      interimText.textContent = text || 'Listening for speech...';
    },
    onProgress: (ratio, remainingSec) => {
      segmentFill.style.width = Math.round(ratio * 100) + '%';
      segmentCountdown.textContent = remainingSec + 's';
    },
    onLevel: (level) => {
      levelFill.style.width = Math.round(level * 100) + '%';
    },
    onStatus: (state, message) => {
      statusText.textContent = message;
      statusText.classList.toggle('is-error', state === 'blocked' || state === 'unsupported' || state === 'error');
      updateMicButton(state === 'listening' || state === 'starting');
    }
  });

  micBtn.addEventListener('click', () => {
    if (engine.active) {
      engine.stop();
    } else {
      engine.start();
    }
  });

  langSelect.addEventListener('change', () => {
    engine.setLanguage(langSelect.value);
  });

  clearBtn.addEventListener('click', () => {
    const cards = feed.querySelectorAll('.segment-card');
    cards.forEach((c) => c.remove());
    if (emptyState) emptyState.hidden = false;
  });

  // Load Karbi dictionary, then auto-start microphone ON by default
  matcher
    .loadFromUrl('data/karbi-dict.json')
    .then(() => {
      engine.start();
    })
    .catch((err) => {
      statusText.textContent = 'Karbi dictionary load warning: ' + err.message;
      engine.start();
    });
})();
