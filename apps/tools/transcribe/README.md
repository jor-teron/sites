# Transcribe

Live speech-to-text in the browser. It opens a Gemini Live Transcribe session (`gemini-3.5-transcribe-live`), shows a live line while you speak, then saves the text into timed cards. Optional Roman and English (Flash-Lite) lines sit under the original. Language can be Auto, Assamese, Hindi, Bengali or Nepali. Open `transcribe.html` in Chrome over https or localhost.

## Changelog

- **TR-R1:** raw Verbatim transcript. `TRANSCRIBE_MODE` is now `VERBATIM` (was `SMART`), so the saved card keeps the same wording as the live line, with no rewriting.
