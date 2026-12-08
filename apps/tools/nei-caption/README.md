# NEI Caption

Personal live captions for English, Assamese, Hindi, Bengali, and Nepali.

Formerly **Live Subtitle for Assam** (`tools/live-subtitle-assam/`, v0.11) and **Caption for NEI** (`tools/caption-for-nei/`). Those folders were removed in v0.25 (no redirect). Saved keys and settings are copied once from the old `cfn_` (or leftover `lsa_`) localStorage keys onto the `nc_` keys, then the old keys are removed.

| | |
|---|---|
| Version | **0.29** (API Edition) |
| First release | 27 Sep 2026 |
| Last edit | 8 Dec 2026 |
| Credit | Personal project (Karbi Anglong / Assam) |

**Input engine:** `gemini-3.5-transcribe-live`  
**Translation (optional):** `gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite`  
**Romanization:** Off / Local (rule-based, on this device) / AI  
**Blocks:** one per time window (`WINDOW_SEC` 5 s in config), one translation request per window, one line per sentence  
**Parked:** 2-panel, Karbi, Local Pack, Live Translate, speaker

## Run

Open `nei-caption.html` (or the folder / `index.html`, which redirects) in Chrome over **https** or **localhost**. GitHub Pages works.

**Page (v0.26):** `nei-caption.html` is the only page. The top row shows Start/Stop, the status LED, the gain meter, and a square Settings button (⚙, 95% of the full top-bar height, 15px in from the right edge). Settings starts closed and is grouped: **Input** (Device — Microphone only for now, Gain), **Transcribe** (Spoken language, Transcribe via), **Romanization**, **Translation** (language, Translation via, Model), **Connection** (Gemini API key, always visible; MOAB relay URL when either via-setting is the relay; status/error line), **Tools** (Copy, Clear, Log, About). About opens a modal on this page (`about.html` is removed). Scrollbars are hidden; the page still scrolls. `index.html` still redirects to it. The old `caption-for-nei_full.html` and `caption-for-nei_lite.html` URLs are removed.

**Mic (v0.17):** `MIC_GAIN` (2.0, clamped 0.5–4) boosts the mic with a GainNode before audio goes to Google and to the level bar. The Gain slider (in Settings since v0.23) changes it live and saves it (`nc_mic_gain_v1`). The mic level meter stays on the top bar. `MIC_NOISE_SUPPRESSION` false, `MIC_AUTO_GAIN` true, `MIC_ECHO_CANCEL` true.

**Shared key (v0.17):** the page loads `../../script/api_keys.js` (optional; `window.SITES_KEYS.GEMINI`, template `script/api_keys.sample.js`). Key order: saved in this browser → shared key (non-empty, not `PASTE_YOUR_KEY_HERE`) → Settings → Connection asks. That file is public: restrict the key in Google Cloud (referrers, Generative Language API only, no billing).

```bash
python3 -m http.server 8080
```

1. Transcribe via defaults to **My API key** — get one at https://aistudio.google.com/apikey, then Settings → Connection → Save the Gemini API key. Or choose **MOAB relay**  
2. Spoken language (Auto, English, Assamese, Hindi, Bengali, Nepali) → Start  
3. Allow microphone  
4. Translation (English, Hindi, Assamese, Bengali, Nepali) only when you need Translation (uses Flash-Lite quota)
5. Romanization: Off / Local / AI (default Local; AI uses the same source as Translation via)

Every user setting is remembered in this browser: Spoken language (`nc_input_v1`), Romanization (`nc_abc_mode_v1`), Translation (`nc_output_v1`), Model (`nc_model_v1`), Gain (`nc_mic_gain_v1`), Transcribe via (`nc_transcribe_source_v1`: `key` or `relay`, default `key`), Translation via (`nc_translate_source_v1`: `relay` or `key`, default `key` since v0.27), the relay URL (`nc_relay_url_v1`, empty = default) and the API key (`nc_gemini_api_key_v01`). A leftover v0.23 `nc_gemini_source_v1` is copied to Translation via only. A saved Spoken language or Model that is no longer a valid option falls back to the default. Settings and Log start closed and are not remembered. The API key field is always visible in Connection. Pressing Start when a key is required and missing opens Settings and focuses the key field; a page load never does. Errors are shown only in Settings → Connection, not on the caption screen. Do not commit a real key.

## Files

| File | Role |
|---|---|
| `index.html` | Redirect to `nei-caption.html` |
| `nei-caption.html` | The page (tidy top bar, Settings panel and About modal, markup only) |
| `nei-caption.css` | Styles |
| `nei-caption_config.js` | Window, block colours, split, models, RPM/RPD, vocab list, languages, storage keys, UI text |
| `nei-caption_logic.js` | Mic, Live captions, time windows / blocks, ABC line, chat translate, logs, storage migration |
| `nei-caption_commit_test.js` | C-R3 node simulation of live-row → card commit (`node nei-caption_commit_test.js`) |
| `nei-caption_roman.js` | Local romanizer engine (`CFN_ROMAN.romanize(text, lang)`) |
| `nei-caption_roman_deva.js` | Devanagari tables (Hindi, Nepali) |
| `nei-caption_roman_beng.js` | Bengali-script tables (Assamese, Bengali) |
| `roman_hi.csv` `roman_ne.csv` `roman_as.csv` `roman_bn.csv` | Word lists for the romanizer (`native,roman`) |
| `city.csv` `town.csv` `surname.csv` `vocab.csv` | Recognition bias |
| `favicon.svg` | Browser tab icon |
| `nei-caption_icon.png` | Hub icon |

## Config

Edit `nei-caption_config.js` only when you can. `nei-caption_logic.js` can be replaced later.

- `WINDOW_SEC` — window length in seconds (5; config only since v0.15 — the old window-sec key is ignored)  
- `WINDOW_PAUSE_GAP_MS` / `WINDOW_MAX_EXTRA_SEC` — pause check at window end (600 ms / 1.25 s)  
- `BLOCK_COLORS` / `BLOCK_TINT_ALPHA` — block accent colours (cycled) and tint strength  
- `LINE_MAX_WORDS` — cut a line without punctuation after this many words (15; was `WORD_SPLIT`)  
- `ABBREVIATIONS` — words whose `.` does not end a sentence (Mr. Dr. …)  
- `SPLIT_SECONDS` — commit a stale partial (interim) transcript after this long (5, tied to WINDOW_SEC); a later final does not rewrite the card  
- `MODELS[].rpm` / `rpd` — per-minute and per-UTC-day caps  
- `PINNED_MODEL` — `"auto"` or a model id  
- `DEFAULT_TRANSCRIBE_SOURCE` (`"key"`), `DEFAULT_TRANSLATE_SOURCE` (`"key"` since v0.27), `DEFAULT_RELAY_URL`, `RELAY_HEALTH_TIMEOUT_MS` (4000, used by the Check button and the one-time give-up lookup), `RELAY_CONNECT_TIMEOUT_MS` (6000, v0.28: a relay socket that has not opened by then fails over to the saved key), `RELAY_RECONNECT_FALLBACK_TRIES` (3) — Transcribe via / Translation via defaults (v0.24)  
- `VOCAB_FILES` — extra csv lists  
- `ABC_MODE` — default ABC mode (`"off"`, `"local"`, `"ai"`); the top-bar choice is saved in `nc_abc_mode_v1`
- `DEFAULT_OUTPUT` — Output default (`"off"`); the choice is saved in `nc_output_v1`  
- `ROMAN_WORD_FILES` — word list per language  
- `ROMAN_AUTO_DEVANAGARI_LANG` / `ROMAN_AUTO_BENGALI_SCRIPT_LANG` — rules used for Input Auto (`hi` / `as`)  
- `ROMAN_STYLE` — everyday spelling (`aa`/`a`, `ee`/`i`, `oo`/`u`, `v`/`w`, nasal `n`/`m`)  
- `ROMAN_LANG` — per-language tweaks (inherent vowel, Assamese `x`/`s`, word-initial অ → `a`, …)  
- `LOG_ABC_PREFIX` / `LOG_TRANS_PREFIX` — prefixes of the ABC and translation lines in hour logs  
- `INPUT_LANGUAGES` — Input dropdown (BCP-47 codes sent to Transcribe Live; `auto` = detect)  
- `OUTPUT_LANGUAGES` — Output dropdown (translate targets)  
- `STORAGE` / `LEGACY_STORAGE_KEYS` / `LEGACY_STORAGE_PREFIXES` — localStorage keys and old → new map  
- `AUDIO.SETUP_TIMEOUT_MS` — wait this long for the server's `setupComplete` before a connect counts as failed (5000; audio is never sent before it)  
- `AUDIO.RESUME_CHECK_MS` — when to check that the AudioContext really resumed (400)  
- `RECONNECT_BASE_MS` / `RECONNECT_MAX_MS` / `RECONNECT_MAX_TRIES` — auto reconnect backoff (1 s doubling to 15 s, 20 tries in a row)  
- `SESSION_RESUMPTION` — Live session resumption on reconnect (on; falls back to a fresh session)  
- `CONTEXT_COMPRESSION` / `CONTEXT_COMPRESSION_CONFIG` — sliding-window compression (off)  
- `LOG_SESSION_EVENTS` / `LOG_EVENT_PREFIX` — reconnect events in the hour log (`# …` lines)  
- `TEXT` — status and button text  

## Live captions and Translation (v0.24)

Settings has two separate choices, each remembered on its own.

| Setting | Options | Default | Used for |
|---|---|---|---|
| **Transcribe via** | My API key / MOAB relay | My API key | Live captions (`gemini-3.5-transcribe-live` WebSocket) |
| **Translation via** | My API key / MOAB relay | My API key (v0.27) | Translation / Romanization-AI REST calls |

- **My API key:** Google, with the key from Settings → Connection (or the shared key file). Start never health-checks the relay (v0.28): the live socket is opened straight away on the chosen source.
- **MOAB relay:** `wss://<relay>/ws` for live captions, `POST <relay>/v1beta/models/<model>:generateContent` for Translation. No key is sent. Default relay URL `https://debian.tail94ffdb.ts.net/server/relay/gemini` (`DEFAULT_RELAY_URL`, saved as `nc_relay_url_v1`). The URL row is shown when either setting is MOAB relay.
- **Fallback:** if the chosen relay is down, has no key, is off, or refuses the origin, **and a key is saved**, that path uses the key for this session only and Settings says *MOAB relay unavailable, using your API key*. **v0.27, the other way:** if the saved choice is **My API key** but no key is saved, or the key call fails (no key, auth error 401/403, quota 429, server 5xx, network error), that path uses the **MOAB relay** for this session and Settings says *API key unavailable, using MOAB relay*. Each path falls back at most once per session (no bouncing back and forth). The saved choice is not changed. No key = a short error in Settings → Connection; the Start button also opens Settings and focuses the key field. A page load never opens a panel.
- A leftover v0.23 `nc_gemini_source_v1` is copied once to `nc_translate_source_v1` (Translation via only). Transcribe via is not migrated and stays at its default (My API key) until the user changes it.
- **Errors stay in Settings → Connection** (`#settingsNote`). The caption screen does not show error banners or notes. The status LED may still turn amber or off. *Tap anywhere to start audio* can still appear on the top bar (that is a prompt, not an error).

## Languages

| Language | Spoken-language code | Translation |
|---|---|---|
| Auto (detect) | `auto` (sends `[]`) | — |
| English | `en-IN` | `en` |
| Assamese | `as-IN` | `as` |
| Hindi | `hi-IN` | `hi` |
| Bengali (India) | `bn-IN` | `bn` |
| Nepali | `ne-NP` | `ne` |

Assamese and Bengali share the Bengali script; Hindi and Nepali share Devanagari. Transcription never guesses the language from the script — pick the Input language when Auto mixes them up. (With Auto, only the Local ABC romanizer picks rules by script: Hindi for Devanagari, Assamese for Bengali script.)

RPD text on the bar resets at **00:00 UTC**.

## Caption block (time window)

Everything transcribed during one window (`WINDOW_SEC`, 5 s) goes into that window's block, **one line per sentence** (split at `.` `?` `!` `।` `॥` and full-width `？` `！` `。`; `3.5`, `Mr.`, `Dr.`, initials like `J.` do not split; a line with no punctuation is cut after `LINE_MAX_WORDS` = 15 words). Each block has its own accent colour (left border + faint tint, cycled from `BLOCK_COLORS`):

```
• Output of the whole window (larger; faint "translating…" while waiting; only when Output is not Off)
   ◦ Original line 1 (native script)
      – ABC: the same words in everyday Latin letters (only for Devanagari / Bengali script)
   ─────────
   ◦ Original line 2
      – ABC line 2
```

- When the window time is up: if the text ends at a sentence end the window closes at once; otherwise it waits for a sentence end or a pause (no pending interim, no text for 0.6 s), at most `WINDOW_MAX_EXTRA_SEC` = 1.25 s more. At that hard close the unfinished last sentence moves into the next block (only if a full sentence came before it; a window that is one unfinished sentence is translated as is).  
- The card's original line is the live-row interim, moved onto the card at each window close (and after `SPLIT_SECONDS` or 15 new words). A later server final does not rewrite that text. If a segment had no interim, the final is used so no words are lost. Across window boundaries, only new words of the same segment are appended (no duplicates).  
- Input and Output the same language (e.g. English → English, Hindi → Hindi): no translation request; the block shows a small grey “same language, no translation”. English Input never has an ABC line (not even in AI mode, which then sends nothing). Other languages still get the Local ABC line; ABC = AI may send one romanization-only request per window.
- A window with no speech sends nothing and draws no block.  
- Stop closes the open window at once, so its last lines are still translated.

### ABC modes

| Mode | What the ABC line shows |
|---|---|
| Off | Hidden |
| Local (default) | Rule-based romanizer in the browser, no network, no quota |
| AI | Local result first, then the chat model's romanization of each line, carried in the window's single request (with the translation, or alone when Output is Off). Falls back to Local on any error. Old blocks are not re-asked when you switch to AI. |

Switching the mode re-renders the ABC lines on the blocks already on screen. AI mode is kept separate so it can be removed later.

### Local romanizer

- Engine: `nei-caption_roman.js`; tables in `nei-caption_roman_deva.js` and `nei-caption_roman_beng.js`.  
- Language = the Input choice (Hindi, Nepali, Assamese, Bengali). With Auto, Devanagari uses Hindi rules and Bengali script uses Assamese rules (config).  
- Handles vowels, matras, nukta letters (क़ ज़ ड़ फ़ … ড় ঢ় য়), anusvara / chandrabindu / visarga, conjuncts, khanda ta ৎ, Assamese ৰ ৱ, digits → 0–9, danda → `.`.  
- Inherent vowel: `a` for Hindi/Nepali, `o` for Assamese/Bengali. Word-final and common medial schwa deletion (कमल → kamal, समझना → samajhna).  
- Assamese: স/শ/ষ → `x`, চ/ছ → `s`, word-initial অ → `a` (অসম → axom).  
- Word lists `roman_xx.csv` (lines starting `#` are comments, then `native,roman`) win over the rules for whole words, and for a listed stem + a common suffix (तपाईं + लाई → tapailai). Add words there when the rules get one wrong.

## Output and quota

One chat request per **window** (none when Input = Output language), holding only that window's lines (no earlier blocks as context), so a longer `WINDOW_SEC` uses fewer requests. Silent windows cost nothing. If a model errors or is at its per-minute / per-day cap, the next On model is tried for that window; if none is free, the translation line shows a short note. ABC = AI adds no extra request: the same JSON reply carries the translation and the romanized lines (with Output Off, AI mode costs one request per window that has Indic script). ABC = Local never uses the network.

## Logs

Hour logs (Log panel, `nc_hour_YYYY-MM-DD_HH`) keep one entry per window block:

```
2026-09-28 10:15:02 IST
मेरा नाम जोर है।
ABC: mera naam jor hai.
आप कैसे हैं
ABC: aap kaise hain
TR: My name is Jor. How are you?
```

`ABC:` lines are present only when shown; the `TR:` line only when there is a translation. Older entries (v0.13: stamp, original, ABC, unprefixed translation) are unchanged.

## Session and audio (v0.16)

- **Audio resume:** browsers keep audio "suspended" until you touch the page (auto start on load). The app calls `resume()`; if audio is still held back the top bar shows **Tap anywhere to start audio** and the first tap / key press starts it (mic bar too).  
- **Real ready:** audio goes out only after the server's `setupComplete`. No answer within `AUDIO.SETUP_TIMEOUT_MS` (5 s) = failed connect → reconnect.  
- **Auto reconnect:** when the connection closes or errors and you did not press Stop, the app reconnects after 1 s, 2 s, 4 s, 8 s, then every 15 s (20 tries in a row; resets after each good session). The top bar shows **Reconnecting… (n)**, the LED turns amber. On the server's **GoAway** (sent before the ~10-minute cut) it opens a second connection and swaps over once that one is ready (v0.28, no audio gap); if that fails it reconnects at once. The mic and audio stay open (no new mic prompt) and the open caption block stays open; only an unfinished interim line is dropped. **Stop** cancels any pending reconnect.  
- **Session resumption:** setup asks for `sessionResumption`; the newest handle from `sessionResumptionUpdate` is sent on reconnect. Google documents this for the Live API in general, not explicitly for `gemini-3.5-transcribe-live`: if a setup with a handle fails the next try is fresh, and a clear rejection switches resumption off until the page is reloaded. Context window compression is off (not documented for the transcribe model).  
- Hour logs get short `# Reconnecting (n): reason` / `# Reconnected` entries (`LOG_SESSION_EVENTS`).

## Notes

- Audio (live captions) goes to Google or through the MOAB relay, depending on Transcribe via. Translation uses Translation via.  
- A live connection lasts ~10 minutes; the app renews it automatically.  
- Weak Celeron is fine (cloud does the work).  
- `file://` often blocks the mic — use a local server.

## Changelog

- **v0.29 (8 Dec 2026):** The plain **translation** prompt now names the spoken language: it starts with *The speech is in {src}.* and asks the model to *choose word meanings from the sentence's context, as {src} speakers mean them*. {src} is the Spoken / Input language picked in Settings (e.g. Assamese), so look-alike words such as Assamese *ইটা* (brick) and Bengali *এটা* (this) are read in the right language. With Spoken language = **Auto**, {src} is the existing hint *an Indian language (Assamese, Hindi, Bengali or Nepali)*. The language is the one the caption block was recorded in. It applies on the key and relay paths, with streaming, and on every fallback retry (the prompt is built once per window). The AI-romanization prompts are unchanged.
- **v0.28 (8 Dec 2026):** Speed pass, audio untouched (no resampling, compression, skipping or dropped frames). (1) **Start no longer checks the relay first**: the live socket opens at once on the chosen source. A relay socket that is refused, or has not opened within 6 s (`RELAY_CONNECT_TIMEOUT_MS`), fails over to the saved key for the session, or with no key shows the error in Settings (the reason is looked up once, in the background). The key-saved-but-missing path opens on the relay at once. Same once-per-session rules as v0.27; the saved choice never changes. (6) **The socket opens in parallel with the mic permission prompt**; audio is sent only when the mic is running and setup is complete; if the mic is denied the socket is closed. (4) **Translation streams** (`streamGenerateContent?alt=sse`) on the key and relay paths: plain Translation text appears as it arrives and is finalised when the stream ends; AI Romanization JSON is applied only when complete; a broken stream tries the next model. Through the MOAB relay the translation is correct but arrives in 16 KB pieces until the relay reads with `read1` (a MOAB-side change, not made here). (2) **Gapless GoAway renewal**: on the server's GoAway the app opens a second socket (same source, newest resumption handle), waits for its setup to complete, then swaps. The old socket keeps carrying the 100 ms audio frames until the swap, so none is lost or delayed; the old socket is then closed. If the second socket fails (closes, or no setup within `AUDIO.SETUP_TIMEOUT_MS`, 5 s), or there was no ready socket to hand over from, it falls back to the earlier tear-down and immediate reconnect. Setup timeout (5 s) and reconnect back-off (cap 15 s) are unchanged.
- **v0.27 (8 Dec 2026):** On a fresh install, **Translation via** now defaults to **My API key** (was MOAB relay), like Transcribe via; a saved choice is kept. If the saved choice is My API key but no key is saved, or the key call fails, live captions and Translation / Romanization AI fall back to the MOAB relay for that session; users who picked the relay still fall back to their key as before. Each path falls back at most once per session. The Model dropdown and its RPD note follow the **saved** Translation via, so they stay visible during a session fallback to the relay. In Settings → Translation, the Model dropdown and its RPD note show only when **Translation via** is My API key. When Translation via is the MOAB relay, both are hidden; switching back to My API key shows them again with the saved Model (`nc_model_v1`), which is never cleared while hidden. The same applies on page load from the saved Translation-via setting. Live captions keep using the fixed Transcribe Live model (`TRANSCRIBE_MODEL`).
- **v0.26 (7 Dec 2026):** Model moves from the Transcribe group into Translation (language, Translation via, Model). The Model dropdown still picks the chat model used for Translation and Romanization AI (`pickChatModel()`, `nc_model_v1`); live captions keep using the fixed Transcribe Live model (`TRANSCRIBE_MODEL`).
- **v0.25 (7 Dec 2026):** renamed to **NEI Caption**. The app folder is `apps/tools/nei-caption/`, files are `nei-caption*`, and localStorage keys use the `nc_` prefix (a one-time copy from the old `cfn_` keys keeps the API key and settings, then the old keys are removed). The old `caption-for-nei/` and `live-subtitle-assam/` folders are gone (no redirect).
- **v0.24 (7 Dec 2026):** Settings is grouped into Input, Transcribe, Romanization, Translation, Connection and Tools. **Transcribe via** (My API key default, or MOAB relay) and **Translation via** (MOAB relay default, or My API key) are saved separately (`cfn_transcribe_source_v1`, `cfn_translate_source_v1`). A leftover `cfn_gemini_source_v1` is migrated to Translation via only. If the chosen relay is down and a key is saved, that path falls back to the key for this session. Transcribe via My API key does not health-check the relay on Start. The Gemini API key field is always visible in Connection (the separate Key button is gone); Start with no key opens Settings and focuses that field. The Input Device list has Microphone only for now. Errors are shown only in Settings → Connection, not on the caption screen.
- **v0.23 (7 Dec 2026):** the Gain slider and its value move from the top bar into Settings (still live, still saved as `cfn_mic_gain_v1`, default `MIC_GAIN` 2.0). The mic level meter stays on the top bar.
- **v0.23 (7 Dec 2026):** Gemini source. Settings gets a **Gemini** select: **MOAB relay** (default, no key in this browser) or **My API key** (as before), plus a relay URL row (Save / Default / Check). Relay Start does one health check; if the relay is down, has no key, is off, or its socket will not open, and a key is saved, the session runs on the key and the saved choice is kept (short top-bar note). No key = short relay error and the Key row on the Start button. Relay URLs never carry a key. Auto start no longer needs a key with MOAB relay. New storage keys `cfn_gemini_source_v1`, `cfn_relay_url_v1`. Tests added to `nei-caption_commit_test.js`.
- **v0.22 (5 Dec 2026):** top-bar vertical padding is 4px, so the Settings button can be 95% of the full bar height (on a wrapped phone row, 95% of its own line). The button sits 15px in from the right edge. Scrollbars are hidden everywhere; scrolling still works.
- **v0.21 (5 Dec 2026):** larger Settings button (a square, 95% of the top-row height, with the ⚙ filling most of it). About moves into a modal on the page, opened from Settings; `about.html` is removed. The modal starts closed and is not remembered.
- **v0.20 (5 Dec 2026):** tidy top bar. Start/Stop, the status LED, the gain meter and the Gain slider stay visible; other controls move into a Settings panel (starts closed). The parked translation feature (C-R2) still needs its own future version number.
- **v0.20:** every user setting is remembered: Input (`cfn_input_v1`) and Model (`cfn_model_v1`) join ABC, Output, Gain and the API key. A saved value that is no longer a valid option falls back to the default. Settings, Log and Key panels start closed and are not saved. Pressing Start with no API key opens Settings; a page load does not.
- **v0.19 (5 Dec 2026):** one page only. The Full page is now `caption-for-nei.html`; `caption-for-nei_full.html` and `caption-for-nei_lite.html` are removed. `index.html` still redirects. (This version number was also reserved for a parked translation feature, which stays parked.)
- **C-R4:** wider Start/Stop button (about 100px, same height) so it is easier to tap.
- **C-R3 (v0.18, 3 Dec 2026):** cards keep the live transcript word for word. The server's final `inputTranscription` no longer replaces the card; it only ends the segment (and fills the card if that segment had no interim). Window length is 5 s. Output stays Off by default (choice remembered in `cfn_output_v1`); ABC stays Local by default (still `cfn_abc_mode_v1`).
- **C-R1:** raw Verbatim transcript; duplicate text fixed. `TRANSCRIBE_MODE` is now `VERBATIM` (was `SMART`).
