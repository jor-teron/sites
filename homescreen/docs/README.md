# Hub OS — `/homescreen/`

Elder-friendly, whitelist-only web homescreen designed for an Android WebView launcher (separate from `/phone/`, which remains untouched).

## Live URL
- **GitHub Pages**: `https://jor-teron.github.io/sites/homescreen/`
- **Local Mirror**: `/home/www/sites/homescreen/`

## Performance Design
- **Stale-while-revalidate caching (`sw.js`)**: serves cached assets immediately on launch while refreshing them in the background (`homescreen-v8`), with manual **Refresh Cache** in Settings.
- **No CSS `@import` waterfall (`index.html`)**: loads `tokens.css` and `layout.css` directly in parallel, and loads `modals.css` non-blocking (`media="print" onload="this.media='all'"`).
- **Zero-FOUC startup & lazy Settings (`index.html`, `core/main.js`)**: hydrates saved `homescreen_prefs_v1` attributes synchronously in `<head>` before first paint, and dynamically `import('./admin.js')` (plus `prefs.js`, `contacts.js`, `about.js`) only when Settings is opened.

## Files
- `index.html` — Inline preference hydration, direct stylesheet links, fixed clock header, app grid, PIN modal, and categorized Settings modal.
- `sw.js` — Stale-while-revalidate service worker (`homescreen-v8`) for instant startup and offline fallback.
- `apps/` — Built-in vanilla WebApps sharing `ui/tokens.css`:
  - `apps/notepad/` — Minimalist Notepad (`index.html`, `app.css`, `app.js`) with auto-saving notes in `localStorage` (`homescreen_notepad_v1`).
  - `apps/camera/` — Simple Android-style Photo Camera (`index.html`, `app.css`, `app.js`) with live viewfinder, front/rear flip, IndexedDB photo storage (`homescreen_camera_v1`), preview/save/delete, and native capture fallback.
  - `apps/photos/` — Minimalist Photo Gallery (`index.html`, `app.css`, `app.js`) reading `homescreen_camera_v1` with device import, full-screen view, Save, and two-tap Delete.
  - `apps/flashlight/` — Minimalist Flashlight (`index.html`, `app.css`, `app.js`) with camera torch control and warm/white screen-light fallback.
  - `apps/emergency/` — India Medical Emergency Card (`index.html`, `app.css`, `app.js`) with one-tap `112` / `108` & ICE calling, DOB-to-Age-only display, mother tongue, religion, dietary/care preferences, address, medications, and preferred hospital (`homescreen_emergency_v1`).
- `core/` — Vanilla ES modules:
  - `main.js` — Entry point wiring clock, grid, toast, and lazy Settings loading.
  - `storage.js` — `localStorage` persistence (`homescreen_apps_v1`, `homescreen_pin_v1`, `homescreen_prefs_v1`).
  - `prefs.js` — Theme (`cream`, `light`, `dark`, `contrast`), text size, grid columns, and clock date preferences.
  - `contacts.js` — Pin/edit contact form and offscreen `256×256` JPEG photo resizing.
  - `about.js` — Live environment info (app version, bridge, network, and service worker cache status).
  - `bridge.js` — `window.AndroidBridge` wrapper (`launchApp`, `callContact`, `exitLauncher`, `isAppInstalled`) with browser preview fallback.
  - `clock.js` — Live clock/date updater, header height sync, and scroll date fade.
  - `toast.js` — Status toast helper.
  - `grid.js` — Whitelist app and pinned contact grid renderer (with photo/initials/masked-number tiles and top spacer row).
  - `admin.js` — Lazy-loaded Settings modal coordinator, app list, Add App, WebView controls, PIN/reset, and 5-minute auto-lock.
  - `pin.js` — PIN unlock modal helper.
- `ui/` — Vanilla CSS3 stylesheets:
  - `tokens.css` — Theme tokens (`cream`, `light`, `dark`, `contrast`), text-size scales, and base page styles.
  - `layout.css` — Fixed clock header, bottom-right settings button, app grid, tiles, and toast.
  - `modals.css` — Modals, grouped collapsible settings cards, buttons, and form controls.
  - `homescreen.css` — Legacy entry stylesheet (kept for compatibility; `index.html` links stylesheets directly).
- `docs/README.md` — Project documentation.

## `window.AndroidBridge` Contract
The Android WebView host should expose a `JavascriptInterface` named `AndroidBridge` with:
- `launchApp(packageName: string): boolean` — Launches the approved Android app; returns `false` if not installed.
- `callContact(phone: string): void` — Places a one-tap call to a pinned contact (falls back to `tel:`).
- `isAppInstalled(packageName: string): boolean` — *(Optional)* Used to hide apps not installed on the device.
- `exitLauncher(): void` — Exits the launcher / opens system settings.
- `setFaceUnlockEnabled(enabled: boolean): void` — *(Optional)* Toggles WebView face unlock.
- `clearCache(): void` — *(Optional)* Clears native WebView cache.

When opened in a regular browser without `AndroidBridge`, tiles show a preview toast instead of failing.

## Local Storage & Defaults
- `homescreen_apps_v1` — JSON array of `{ id, name, pkg, icon, enabled }` (or `{ id, name, phone, photo, icon, enabled }` for contacts, `{ id, name, url, icon, enabled }` for web routes).
- `homescreen_prefs_v1` — JSON object `{ theme, textSize, columns, showDate }`.
- `homescreen_pin_v1` — Admin PIN string (defaults to `1234`).
