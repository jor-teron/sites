# Hub OS — `/homescreen/`

Elder-friendly, whitelist-only web home screen designed for an Android WebView launcher (separate from `/phone/`, which remains untouched).

## Live URL
- **GitHub Pages**: `https://jor-teron.github.io/sites/homescreen/`
- **Local Mirror**: `/home/www/sites/homescreen/`

## Files
- `index.html` — Fixed clock header, app grid, PIN modal, and categorized Settings modal.
- `sw.js` — Network-first service worker (`homescreen-v2`) for offline fallback.
- `core/` — Vanilla ES modules:
  - `main.js` — Entry point applying preferences and wiring clock, grid, toast, and settings.
  - `storage.js` — `localStorage` persistence (`homescreen_apps_v1`, `homescreen_pin_v1`, `homescreen_prefs_v1`).
  - `prefs.js` — Theme (`cream`, `light`, `dark`, `contrast`), text size, grid columns, and clock date preferences.
  - `contacts.js` — Pin/edit contact form and offscreen `256×256` JPEG photo resizing.
  - `about.js` — Live environment info (app version, bridge, network, and service worker cache status).
  - `bridge.js` — `window.AndroidBridge` wrapper (`launchApp`, `callContact`, `exitLauncher`, `isAppInstalled`) with browser preview fallback.
  - `clock.js` — Live clock/date updater, header height sync, and scroll date fade.
  - `toast.js` — Status toast helper.
  - `grid.js` — Whitelist app and pinned contact grid renderer (with photo/initials/masked-number tiles and top spacer row).
  - `admin.js` — Settings modal coordinator, app list, Add App, WebView controls, PIN/reset, and 5-minute auto-lock.
  - `pin.js` — PIN unlock modal helper.
- `ui/` — Vanilla CSS3 stylesheets:
  - `homescreen.css` — Entry stylesheet importing modular CSS.
  - `tokens.css` — Theme tokens (`cream`, `light`, `dark`, `contrast`), text-size scales, and base page styles.
  - `layout.css` — Fixed clock header, bottom-right settings button, app grid, tiles, and toast.
  - `modals.css` — Modals, grouped collapsible settings cards, buttons, and form controls.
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
