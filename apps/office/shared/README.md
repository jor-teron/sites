# Office shared files

Shared by the Office apps (Spreadsheet, Draftly; PDF Tools loads none of these today). Not the repo-root `shared/` (Hub).
Plain scripts, no build, work from `file://`. Each app keeps its own storage keys.

- `office-ribbon.css` / `office-ribbon.js`: Draftly-style ribbon (36px top row with File + tabs,
  one scrolling row of `.of-group`s per tab, File dropdown). Tabs are data `{id, label}`.
- `office-dialog.css` / `office-dialog.js`: `OfficeDialog.prompt / confirm / alert / form` modal dialogs.
  HO2 opens them with `<dialog>.showModal()` so they sit above other dialogs.
- `office-page.js`: paper sizes, margin presets (Normal / Narrow / Wide), `clampMargins`,
  `pageRule` (@page text), `inject` (style tag), `customMarginsDialog`.
- `office-native.js` (HOS1): Hub Local drive Documents save, open-from-hash, and the
  standalone save picker or download. Same path as Writer's HOW1 `.how` files
  (`apps/office/writer/modules/writer-how.js`, which keeps its own copy; before DF25 `apps/office/draftly/modules/draftly-how.js`).
  Spreadsheet's `.hos` files and Tables' `.hot` files use `OfficeNative.create(...)`.

SH1 (moved from Draftly, used by Draftly and Spreadsheet). Colours come from the app's `--of-*`
variables (`--of-bg, --of-text, --of-border, --of-group, --of-muted, --of-focus, --of-ui-font`);
set them on `body` so dark/light overrides flow through.

- `office-notify.css` / `office-notify.js` (SH7, was office-toast): `OfficeNotify.show(msg, ms)` or
  `OfficeNotify.show({icon, title, text, onClick, timeoutMs})` -> `{close(), update(text)}`. Inside the Hub it shows a
  Hub notification card (`HubNotify.notice`); standalone a small local card (bottom-right, ~5 s, max 3). Plain text gets
  an icon from its wording and the app name as title. `OfficeToast` stays as an alias.
  HO2: `saveProblem(key, err)` / `saveOk(key)` keep one sticky card ("Couldn't save — storage full" or
  "Couldn't save — storage blocked") until the next save works. That card stays in the app, even inside the Hub.
- `office-theme.css` / `office-theme.js`: `OfficeTheme.isDark(mode)` (light / dark / auto),
  `apply(dark, {darkClass, lightClass, key})` (body classes + per-app storage key), `watch(fn)`, `watchHub(fn)`, `modes`.
  Theme colours stay in each app's CSS. HO2: Auto inside the Hub follows `sites-hub.theme`; standalone Auto follows the device.
- `office-settings.css` / `office-settings.js`: `OfficeSettings.create({key, defaults, sections, migrate,
  validate, gearBtn, onChange, onReset, confirm, toast})` (`toast` = optional message fn; default OfficeNotify). Builds the slide-in panel (switch / select /
  external / about rows), one JSON localStorage key per app. Writer: `writer_settings`
  (sections + migration in writer-settings.js; before DF25 `draftly_settings` in draftly-settings.js); Spreadsheet: `spreadsheet_settings`.
- `office-colour.css` / `office-colour.js`: `OfficeColour.create({btn, arrow, menu, bar, palette, key,
  fallback, autoBar, onPick, onOpen, onClose, autoRemember})`. Split button + swatch grid, one open at a time.
- `office-hover.js` (DF13): `OfficeHover.attach({tabsEl, tabSelector, selectTab, fileBtn, fileMenu,
  isFileOpen, setFile, enabled, delay:100, closeDelay:300})`: mouse-only hover opens ribbon tabs (100 ms)
  and the File menu (closes 300 ms after leaving). Touch keeps click. Used by Draftly + Spreadsheet,
  each gated by a `hoverTabs` setting ("Open tabs on hover").
- `office-collapse.css` / `office-collapse.js` (DF13c): `OfficeCollapse.attach({tabsEl, tabSelector, ribbonEl,
  docEl, collapsed, onUserChange, onLayout})`: Word-style ribbon collapse. Click the active tab to collapse
  (`body.ribbon-collapsed`), click / hover a tab to peek the ribbon as an overlay (`.of-peek`, hides on a
  doc click, Esc or 300 ms after the mouse leaves), double-click a tab to expand. The ribbon element needs
  class `of-collapsible`. Persisted by each app as setting `ribbonCollapsed` ("Collapse ribbon").

## SH4 — shared ribbon controls
Shared `../shared/office-tools.css` (tool groups, tool buttons, File menu items) and `office-icons.js` (one SVG icon set via `data-icon`). Both apps use the same Bold/Italic/Underline, Align left/center/right and File menu icons. Spreadsheet: Draftly-style File menu (with Settings) and Alignment buttons instead of the select.

## SH5 — Settings pop-up

`office-settings.*` now opens as a centred modal dialog (dim backdrop, close X, Esc/backdrop close, jelly pop, scrollable body with section headings, fits phones) instead of a right-side bar. Same API; ids unchanged. Document sidebar parked.

## HO1 — Quick Access Toolbar + Hub title-bar helper

`office-quick.js/.css`: `OfficeQuick.register({app, undo, redo, canUndo, canRedo, save, canSave, print, undoKey, tabs, activeTab, onTab, mount, before, fallback})` draws Undo | Redo | Save | Print before the ribbon tabs, routes Ctrl/Cmd+Z/Y/Shift+Z/S/P, shows the "✓ Saved" tick. `office-hubbar.js`: `HubTitleBar.set/update/clear/onClick/onHello` (Hub contract H49, `hubTitleBar` / `hubTitleBarHello` / `hubTitleBarClick`, v:1). In-app bar hides only after the Hub's hello. Base: Undo/Redo disabled until it has history.

## HO2 — Office fixes

Dialogs, save notices, and Auto theme (see above). No vendor file was moved or deleted.

## HO8a — title-bar label and align

`office-hubbar.js` passes `showLabel` and `kind:'text'` on buttons, and `align:'left'` on `set()`. Callers that omit them behave as before (icon-only buttons, right-aligned).

## HO11 — document name for Hub Office tabs

`office-docname.js`: `OfficeDocName.set(name)` posts `{hubOfficeDocName:{v:1, name}}` to `window.parent` when the suite is in a frame, and is a no-op otherwise. It does not send `hub-hello` or add `body.in-hub`. `sanitize`, `displayLabel` (40-character cap with …), `placeholder` (`Untitled N`) and `parse` are the pure helpers Hub Office uses for tab labels.

## HO12b — Untitled N and names without extension

`office-docname.js` adds `stripExt` (known office extensions only, so `Report v1.2` stays), `untitledNumber`, `untitled(names, preferred)` (lowest free `Untitled N`, case and extension ignored; `preferred` when free), `preferred(search)` (`?untitled=N`) and `initial(search)`. `set(name)` now posts the name without its extension. `office-newdoc.js` `frameSrc(url, {untitled:N})` adds `&untitled=N` with `new=1`. `office-native.js` sessions get `newName()` (names a new document `Untitled N` and marks it auto-made), `autoName` / `isAutoName()`, and an autosave or Save of an auto-made name that is already taken quietly moves to the next free `Untitled N` instead of opening the clash dialog. `start()` names the blank document of a `?new=1` tab (or an empty Documents folder) this way.

## HO9 — shared Hub Office settings

`office-shared-settings.js`: `OfficeSharedSettings` (`DEFAULTS`, `normalize`, `load`, `save`, `subscribe`) stores starting defaults for new documents in `hubOffice.settings` (font and size, paper and units, date and number format, autosave, save location, your name). Per-app settings still win and must not be copied into per-app keys. Already-open documents are not restyled. Suites do not read this key yet.

## HO16 — shared Office vendor libraries

jsPDF 2.5.1, jsQR 1.4.0 and Kazuhiko Arase's qrcode.js used by more than one Office app now live in `vendor/` in this folder. Writer, Sketchbook, Print, Paper Scan and OCR load them from `../shared/vendor/…` (works on `file://`). Print still keeps PeerJS in `print/vendor/`. Writer still keeps a jsPDF copy in `writer/vendor/` for Invoice Maker until that app is pointed at the shared file.

The remaining rows below are still byte-for-byte copies outside Office (or a temporary Writer jsPDF copy). A later release can point those apps at one copy, with their owners.

| bytes | copies |
| --- | --- |
| 1133660 | `apps/office/ocr/vendor/pdf.worker.min.js`, `shared/vendor/pdfjs/pdf.worker.min.js` |
| 377116 | `apps/office/ocr/vendor/pdf.min.js`, `shared/vendor/pdfjs/pdf.min.js` |
| 364463 | `apps/office/shared/vendor/jspdf.umd.min.js`, `apps/office/writer/vendor/jspdf.umd.min.js` (kept for Invoice Maker; Writer itself loads the shared copy). (before HO16) also `apps/office/sketchbook/vendor/jspdf.umd.min.js` |
<!-- (before MV2) sketchbook copy was `apps/lab/sketchbook/vendor/jspdf.umd.min.js` -->
| 257127 | `apps/office/shared/vendor/jsQR.js`, `apps/connectivity/filedrop/vendor/jsQR.js`, `apps/connectivity/pooh-chat/vendor/jsQR.js`, `apps/media/hub-photo-editor/vendor/jsQR.js`, `hub/controller/vendor/jsQR.js`, `phone/vendor/jsQR.js`. (before HO16) also `apps/office/paper-scan/vendor/jsQR.js`, `apps/office/print/vendor/jsQR.js` |
| 97630 | `apps/office/ocr/vendor/jszip.min.js`, `apps/connectivity/filedrop/vendor/jszip.min.js`, `shared/vendor/jszip.min.js` |
| 92865 | `apps/office/print/vendor/peerjs.min.js`, `shared/vendor/peerjs.min.js` |
| 56694 | `apps/office/shared/vendor/qrcode.js`, `apps/connectivity/filedrop/vendor/qrcode.js`, `shared/vendor/qrcode.js`. (before HO16) also `apps/office/print/vendor/qrcode.js`, `apps/office/ocr/vendor/qrcode.js` |
