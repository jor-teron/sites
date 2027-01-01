# Hub OS — `/homescreen/`

Elder-friendly, whitelist-only web home screen designed for an Android WebView launcher (separate from `/phone/`, which remains untouched).

## Live URL
- **GitHub Pages**: `https://jor-teron.github.io/sites/homescreen/`
- **Local Mirror**: `/home/www/sites/homescreen/`

## Files
- `index.html` — Clock header, app grid, PIN modal, and Admin modal.
- `core/` — Vanilla ES modules:
  - `main.js` — Entry point wiring clock, grid, toast, and admin controls.
  - `storage.js` — `localStorage` persistence and default app/PIN config.
  - `bridge.js` — `window.AndroidBridge` wrapper with browser preview fallback.
  - `clock.js` — Live clock and date updater.
  - `toast.js` — Status toast helper.
  - `grid.js` — Whitelist app grid renderer.
  - `admin.js` — Admin modal, app management, WebView settings, and 5-minute auto-lock.
  - `pin.js` — PIN unlock modal.
- `ui/` — Vanilla CSS3 stylesheets:
  - `homescreen.css` — Entry stylesheet importing modular CSS.
  - `tokens.css` — Color/radius variables and base page styles.
  - `layout.css` — Top bar, clock, app grid, tiles, and toast.
  - `modals.css` — PIN/Admin modals, buttons, and form controls.
- `docs/README.md` — Project documentation.

## `window.AndroidBridge` Contract
The Android WebView host should expose a `JavascriptInterface` named `AndroidBridge` with:
- `launchApp(packageName: string): boolean` — Launches the approved Android app; returns `false` if not installed.
- `isAppInstalled(packageName: string): boolean` — *(Optional)* Used to hide apps not installed on the device.
- `exitLauncher(): void` — Exits the launcher / opens system settings (called only from the PIN-locked Admin modal).

When opened in a regular browser without `AndroidBridge`, tiles show a preview toast instead of failing.

## Local Storage & Defaults
- `homescreen_apps_v1` — JSON array of `{ id, name, pkg, icon, enabled }`. Defaults to Phone, Contacts, Messages, WhatsApp, Camera, and Photos.
- `homescreen_pin_v1` — Admin PIN string (defaults to `1234`).
