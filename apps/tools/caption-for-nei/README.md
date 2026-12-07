# Caption for NEI (Caption for North East India)

Personal live captions for English, Assamese, Hindi, Bengali, and Nepali.

Formerly **Live Subtitle for Assam** (`tools/live-subtitle-assam/`, v0.11). The old URL redirects here, and the saved key, RPD counts and hour logs are copied once to the new storage keys.

| | |
|---|---|
| Version | **0.23** (API Edition) |
| First release | 27 Sep 2026 |
| Last edit | 7 Dec 2026 |
| Credit | Personal project (Karbi Anglong / Assam) |

**Input engine:** `gemini-3.5-transcribe-live`  
**Output (optional):** `gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite`  
**ABC (romanized line):** Off / Local (rule-based, on this device) / AI  
**Blocks:** one per time window (`WINDOW_SEC` 5 s in config), one translation request per window, one line per sentence  
**Parked:** 2-panel, Karbi, Local Pack, Live Translate, speaker

## Run

Open `caption-for-nei.html` (or the folder / `index.html`, which redirects) in Chrome over **https** or **localhost**. GitHub Pages works.

**Page (v0.22, unchanged in v0.23 except for the Gemini row below):** `caption-for-nei.html` is the only page. The top row shows Start/Stop, the status LED, the gain meter, and a square Settings button (⚙, 95% of the full top-bar height, 15px in from the right edge). Input, ABC, Output, Model, Gemini, Gain, Copy, Clear, Log, Key, the requests-left note and About are in the Settings panel, which starts closed. About opens a modal on this page (`about.html` is removed). Scrollbars are hidden; the page still scrolls. `index.html` still redirects to it. The old `caption-for-nei_full.html` and `caption-for-nei_lite.html` URLs are removed.

**Mic (v0.17):** `MIC_GAIN` (2.0, clamped 0.5–4) boosts the mic with a GainNode before audio goes to Google and to the level bar. The Gain slider (in Settings since v0.23) changes it live and saves it (`cfn_mic_gain_v1`). The mic level meter stays on the top bar. `MIC_NOISE_SUPPRESSION` false, `MIC_AUTO_GAIN` true, `MIC_ECHO_CANCEL` true.

**Shared key (v0.17):** the page loads `../../script/api_keys.js` (optional; `window.SITES_KEYS.GEMINI`, template `script/api_keys.sample.js`). Key order: saved in this browser → shared key (non-empty, not `PASTE_YOUR_KEY_HERE`) → the Key row asks. That file is public: restrict the key in Google Cloud (referrers, Generative Language API only, no billing).

```bash
python3 -m http.server 8080
```

1. Gemini source: **MOAB relay** (default, no key needed; see below) or **My API key**. For My API key: get one at https://aistudio.google.com/apikey, then Key → Save  
2. Input language (Auto, English, Assamese, Hindi, Bengali, Nepali) → Start  
3. Allow microphone  
4. Output (English, Hindi, Assamese, Bengali, Nepali) only when you need translation (uses Flash-Lite quota)
5. ABC: Off / Local / AI (default Local)

Every user setting is remembered in this browser: Input (`cfn_input_v1`), ABC (`cfn_abc_mode_v1`), Output (`cfn_output_v1`), Model (`cfn_model_v1`), Gain (`cfn_mic_gain_v1`), the Gemini source (`cfn_gemini_source_v1`: `relay` or `key`, default `relay`), the relay URL (`cfn_relay_url_v1`, empty = default) and the API key (`cfn_gemini_api_key_v01`). A saved Input or Model that is no longer a valid option (for example a model now turned Off) falls back to the default. The Settings, Log and Key panels start closed and are not remembered. With My API key, pressing Start with no key opens Settings so you can paste one; a page load never opens the Key panel. Do not commit a real key.

## Files

| File | Role |
|---|---|
| `index.html` | Redirect to `caption-for-nei.html` |
| `caption-for-nei.html` | The page (tidy top bar, Settings panel and About modal, markup only) |
| `caption-for-nei.css` | Styles |
| `caption-for-nei_config.js` | Window, block colours, split, models, RPM/RPD, vocab list, languages, storage keys, UI text |
| `caption-for-nei_logic.js` | Mic, Live captions, time windows / blocks, ABC line, chat translate, logs, storage migration |
| `caption-for-nei_commit_test.js` | C-R3 node simulation of live-row → card commit (`node caption-for-nei_commit_test.js`) |
| `caption-for-nei_roman.js` | Local romanizer engine (`CFN_ROMAN.romanize(text, lang)`) |
| `caption-for-nei_roman_deva.js` | Devanagari tables (Hindi, Nepali) |
| `caption-for-nei_roman_beng.js` | Bengali-script tables (Assamese, Bengali) |
| `roman_hi.csv` `roman_ne.csv` `roman_as.csv` `roman_bn.csv` | Word lists for the romanizer (`native,roman`) |
| `city.csv` `town.csv` `surname.csv` `vocab.csv` | Recognition bias |
| `favicon.svg` | Browser tab icon |
| `caption-for-nei_icon.png` | Hub icon |

## Config

Edit `caption-for-nei_config.js` only when you can. `caption-for-nei_logic.js` can be replaced later.

- `WINDOW_SEC` — window length in seconds (5; config only since v0.15 — the old `cfn_window_sec_v1` key is ignored)  
- `WINDOW_PAUSE_GAP_MS` / `WINDOW_MAX_EXTRA_SEC` — pause check at window end (600 ms / 1.25 s)  
- `BLOCK_COLORS` / `BLOCK_TINT_ALPHA` — block accent colours (cycled) and tint strength  
- `LINE_MAX_WORDS` — cut a line without punctuation after this many words (15; was `WORD_SPLIT`)  
- `ABBREVIATIONS` — words whose `.` does not end a sentence (Mr. Dr. …)  
- `SPLIT_SECONDS` — commit a stale partial (interim) transcript after this long (5, tied to WINDOW_SEC); a later final does not rewrite the card  
- `MODELS[].rpm` / `rpd` — per-minute and per-UTC-day caps  
- `PINNED_MODEL` — `"auto"` or a model id  
- `DEFAULT_GEMINI_SOURCE` (`"relay"`), `DEFAULT_RELAY_URL`, `RELAY_HEALTH_TIMEOUT_MS` (4000), `RELAY_RECONNECT_FALLBACK_TRIES` (3) — Gemini source defaults and limits (v0.23)  
- `VOCAB_FILES` — extra csv lists  
- `ABC_MODE` — default ABC mode (`"off"`, `"local"`, `"ai"`); the top-bar choice is saved in `cfn_abc_mode_v1`
- `DEFAULT_OUTPUT` — Output / Translation engine default (`"off"`); the top-bar choice is saved in `cfn_output_v1`  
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

## Gemini source (v0.23)

Settings → **Gemini** picks where Gemini calls go. The choice is remembered (`cfn_gemini_source_v1`) and a fallback never changes it.

| Source | Live captions | Translate / ABC AI | Needs a key here |
|---|---|---|---|
| **MOAB relay** (default) | `wss://<relay>/ws` | `POST <relay>/v1beta/models/<model>:generateContent` | No (the key stays on the MOAB server) |
| **My API key** | Google Live socket with `?key=` | Google `generateContent?key=` | Yes (Key button, or the shared key file) |

- **Relay URL:** shown while MOAB relay is selected. Default `https://debian.tail94ffdb.ts.net/server/relay/gemini` (`DEFAULT_RELAY_URL`). Base URL only, no key, no query. **Save** stores it (`cfn_relay_url_v1`), **Default** clears it, **Check** sends one `GET <relay>/health` and shows the result in the row. The Live URL swaps `https`→`wss` (`http`→`ws`) and adds `/ws`.
- **Start with MOAB relay:** one `GET <relay>/health` (4 s timeout, `RELAY_HEALTH_TIMEOUT_MS`; no polling). `{ok:true, key_configured:true}` → the session runs on the relay.
- **Automatic fallback (this session only):** if health fails (laptop offline, network error, 502/504), `key_configured` is false, the module is off (503), or the origin is refused (403), **and a key is saved**, the session starts on Google with the key and the top bar says *MOAB relay unavailable, using your API key*. The saved choice stays MOAB relay, so the next Start tries the relay again. The same happens if the relay Live socket will not open: on the first connect after one failure; on a reconnect after `RELAY_RECONNECT_FALLBACK_TRIES` (3) failures in a row. A drop after the session was ready uses the normal reconnect logic below.
- **No key saved:** the top bar shows a short error (*MOAB relay unavailable (laptop offline?)*, *MOAB relay has no Gemini key*, *MOAB relay is off*, *MOAB relay: this page is not allowed*) and the Start button opens Settings with the Key row. A page load (`AUTO_START`) never opens a panel; with MOAB relay it starts by itself when the relay is healthy (no key needed), and with My API key only when a key is saved.
- **Translate:** goes to the same source as the session. A 502 / 503 / 504 from the relay stops after one try and shows *Translate failed* in the block note.
- **Relay limits to know:** access is by browser Origin only (`https://jor-teron.github.io`, `localhost`, `127.0.0.1` and the Tailscale host; a page on another port such as `localhost:8080` is refused by the relay until it is added there). The relay's Live socket drops after 300 s of silence; the app sends audio all the time while Start is on.
- Changing the Gemini select while running stops the session; press Start again. Nothing logs a key or token.

## Languages

| Language | Input code | Output |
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
• Translation of the whole window (larger; faint "translating…" while waiting; only when Output is not Off)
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

- Engine: `caption-for-nei_roman.js`; tables in `caption-for-nei_roman_deva.js` and `caption-for-nei_roman_beng.js`.  
- Language = the Input choice (Hindi, Nepali, Assamese, Bengali). With Auto, Devanagari uses Hindi rules and Bengali script uses Assamese rules (config).  
- Handles vowels, matras, nukta letters (क़ ज़ ड़ फ़ … ড় ঢ় য়), anusvara / chandrabindu / visarga, conjuncts, khanda ta ৎ, Assamese ৰ ৱ, digits → 0–9, danda → `.`.  
- Inherent vowel: `a` for Hindi/Nepali, `o` for Assamese/Bengali. Word-final and common medial schwa deletion (कमल → kamal, समझना → samajhna).  
- Assamese: স/শ/ষ → `x`, চ/ছ → `s`, word-initial অ → `a` (অসম → axom).  
- Word lists `roman_xx.csv` (lines starting `#` are comments, then `native,roman`) win over the rules for whole words, and for a listed stem + a common suffix (तपाईं + लाई → tapailai). Add words there when the rules get one wrong.

## Translation and quota

One chat request per **window** (none when Input = Output language), holding only that window's lines (no earlier blocks as context), so a longer `WINDOW_SEC` uses fewer requests. Silent windows cost nothing. If a model errors or is at its per-minute / per-day cap, the next On model is tried for that window; if none is free, the translation line shows a short note. ABC = AI adds no extra request: the same JSON reply carries the translation and the romanized lines (with Output Off, AI mode costs one request per window that has Indic script). ABC = Local never uses the network.

## Logs

Hour logs (Log panel, `cfn_hour_YYYY-MM-DD_HH`) keep one entry per window block:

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
- **Auto reconnect:** when the connection closes or errors and you did not press Stop, the app reconnects after 1 s, 2 s, 4 s, 8 s, then every 15 s (20 tries in a row; resets after each good session). The top bar shows **Reconnecting… (n)**, the LED turns amber. On the server's **GoAway** (sent before the ~10-minute cut) it renews at once. The mic and audio stay open (no new mic prompt) and the open caption block stays open; only an unfinished interim line is dropped. **Stop** cancels any pending reconnect.  
- **Session resumption:** setup asks for `sessionResumption`; the newest handle from `sessionResumptionUpdate` is sent on reconnect. Google documents this for the Live API in general, not explicitly for `gemini-3.5-transcribe-live`: if a setup with a handle fails the next try is fresh, and a clear rejection switches resumption off until the page is reloaded. Context window compression is off (not documented for the transcribe model).  
- Hour logs get short `# Reconnecting (n): reason` / `# Reconnected` entries (`LOG_SESSION_EVENTS`).

## Notes

- Audio goes to Google while Start is on, straight from this browser (My API key) or through the MOAB relay on the laptop (MOAB relay).  
- A live connection lasts ~10 minutes; the app renews it automatically.  
- Weak Celeron is fine (cloud does the work).  
- `file://` often blocks the mic — use a local server.

## Changelog

- **v0.23 (7 Dec 2026):** the Gain slider and its value move from the top bar into Settings (still live, still saved as `cfn_mic_gain_v1`, default `MIC_GAIN` 2.0). The mic level meter stays on the top bar.
- **v0.23 (7 Dec 2026):** Gemini source. Settings gets a **Gemini** select: **MOAB relay** (default, no key in this browser) or **My API key** (as before), plus a relay URL row (Save / Default / Check). Relay Start does one health check; if the relay is down, has no key, is off, or its socket will not open, and a key is saved, the session runs on the key and the saved choice is kept (short top-bar note). No key = short relay error and the Key row on the Start button. Relay URLs never carry a key. Auto start no longer needs a key with MOAB relay. New storage keys `cfn_gemini_source_v1`, `cfn_relay_url_v1`. Tests added to `caption-for-nei_commit_test.js`.
- **v0.22 (5 Dec 2026):** top-bar vertical padding is 4px, so the Settings button can be 95% of the full bar height (on a wrapped phone row, 95% of its own line). The button sits 15px in from the right edge. Scrollbars are hidden everywhere; scrolling still works.
- **v0.21 (5 Dec 2026):** larger Settings button (a square, 95% of the top-row height, with the ⚙ filling most of it). About moves into a modal on the page, opened from Settings; `about.html` is removed. The modal starts closed and is not remembered.
- **v0.20 (5 Dec 2026):** tidy top bar. Start/Stop, the status LED, the gain meter and the Gain slider stay visible; other controls move into a Settings panel (starts closed). The parked translation feature (C-R2) still needs its own future version number.
- **v0.20:** every user setting is remembered: Input (`cfn_input_v1`) and Model (`cfn_model_v1`) join ABC, Output, Gain and the API key. A saved value that is no longer a valid option falls back to the default. Settings, Log and Key panels start closed and are not saved. Pressing Start with no API key opens Settings; a page load does not.
- **v0.19 (5 Dec 2026):** one page only. The Full page is now `caption-for-nei.html`; `caption-for-nei_full.html` and `caption-for-nei_lite.html` are removed. `index.html` still redirects. (This version number was also reserved for a parked translation feature, which stays parked.)
- **C-R4:** wider Start/Stop button (about 100px, same height) so it is easier to tap.
- **C-R3 (v0.18, 3 Dec 2026):** cards keep the live transcript word for word. The server's final `inputTranscription` no longer replaces the card; it only ends the segment (and fills the card if that segment had no interim). Window length is 5 s. Output stays Off by default (choice remembered in `cfn_output_v1`); ABC stays Local by default (still `cfn_abc_mode_v1`).
- **C-R1:** raw Verbatim transcript; duplicate text fixed. `TRANSCRIBE_MODE` is now `VERBATIM` (was `SMART`).
