---
paths:
  - "main.go"
  - "app.go"
  - "frontend/src/**"
  - "internal/export/**"
  - "internal/browsers/**"
  - "internal/updates/**"
  - "internal/prefs/**"
---
<!-- origin: 2026-12-02 — moved verbatim from AGENTS.md (each bullet records a failure already hit)
     review-by: 2027-06-01 — re-test with the rule removed; retire if not needed -->

# Window, embedded dashboard and settings screens

- **A link from the embedded dashboard never reaches the system from the iframe.** It crosses
  into Go through `OpenChapter`, which is where the scheme is checked (a page can carry any
  href, and `javascript:` must not be handed to the OS) and where the browser is chosen.
  Wails 2 (checked in 2.12 and again in 2.16) implements no new-window handler on either platform — no
  `createWebViewWithConfiguration:`, nothing subscribed to `NewWindowRequested` — so
  `target="_blank"` inside that frame did nothing at all; the dashboard cancels the click and
  posts the URL up instead. And the browser has to be *chosen*: opening the system default
  can mean opening where the extension is not, and a chapter read there records nothing.
- **A download inside the embedded dashboard does nothing on macOS.** Wails 2.16's darwin
  frontend implements no download handling — no `WKDownload`, nothing deciding a navigation
  response — the same gap as the missing new-window handler above. So the library export is
  not a link in the dashboard: `ExportLibrary` checks a backend is answering *before* the
  native save dialog opens (picking a place for a file that cannot be produced is a
  question wasted), takes the dialog's answer, and has `internal/export` fetch and write it.
  Cancelling is a state (`cancelled`), not a failure. The dialog's title and filter name
  come from the window like every other word on screen (`ExportLabels`). Anything else
  that ever needs to hand the user a file goes the same way.
- **While the dashboard is showing, the window has no bar of its own.** The two stacked bars
  (this one with the backend's URL, the dashboard's repeating the name) became one: the
  dashboard's, which carries a settings button only when greeted, and asks for them with
  `manga-tracker:open-settings` (`src/bridge.ts`, origin-checked like the links). The button
  is the dashboard's to have, so this window waits for it to say so — `embed-ready` with
  `settings` — and when that answer does not come within 3 s (a dashboard older than it, a
  backend run from a checkout) shows a floating gear itself. The settings must be reachable
  whatever is in the frame. **And the greeting says this window opens them**
  (`hello` sends `features: ["settings"]`, since 0.1.27): a dashboard shows its gear only
  then. Before, it showed one on any greeting, so a window that could not open them — a
  build older than the bridge, still in use — showed its own gear beside a dead one. Closing them re-checks without unmounting the frame: it used to
  pass through "Buscando…", which reloaded the whole dashboard to land on the same page.
- **Vibrancy on macOS only.** `mac.Options{WindowIsTranslucent, WebviewIsTransparent}` and a
  transparent `BackgroundColour` (`windowBackground` in `main.go`) put the system's material
  behind the page; the status screens are transparent from the first frame (`data-window`,
  set in `main.tsx` from the user agent, the only thing known that early), and the dashboard
  stops painting its background once the greeting says `translucent`. Windows stays opaque,
  its background following the theme through `WindowSetBackgroundColour`: Mica needs Windows
  11 22621+, and WebView2 transparency has never been looked at on a real machine.
- **The update check is the one request the app makes on its own, and it is the user's to
  turn off.** Once per launch, remembered in memory (GitHub allows 60 anonymous requests an
  hour per address), and nothing at all while "Buscar versiones nuevas" is off — nor while the
  preferences cannot be read, since then whether it is allowed is not known either. Its
  answer is a state like every other: `unknown` (no network, rate limited, an answer that is
  not a release) never reads as "estás al día". The page it opens is built from the tag
  (`updates.ReleasePage`), never taken from the answer.
- **Installing a release is one click, as in code-flow-go (since 0.1.27; harness decision
  0006).** "Actualizar" downloads this system's installer into `<dataDir>/updates/`, after
  reading its digest from the release's `SHA256SUMS.txt` — no checksum, or a URL outside this
  repository's release downloads, and nothing is fetched; a mismatch deletes the file. On
  macOS the new app is swapped into the running bundle by rename (`hdiutil -nobrowse`,
  `ditto`); on Windows nothing happens until "Reiniciar e instalar", when a detached
  PowerShell waits for the app to exit, runs the NSIS installer with `/S` and opens the app
  again (the release workflow installs it silently on a real Windows runner to prove it).
  Nothing is downloaded without the click, nor while the checks are off. The backend still
  moves on the new app's first launch (`installer.Prepare`). A build not in a bundle (`wails
  dev`) has `selfUpdate: false` and keeps the page link.
- **User-facing reasons cross the Go boundary as codes, never as sentences.** Every word
  someone reads is written in `frontend/src`, in one language. A Go error string that reaches
  the screen is technical detail under a sentence the window wrote, not the message itself.
- `internal/prefs/`: **Write through `Update`, never `Save`** — `Save` takes a whole `Prefs`,
  so building one from the single value at hand blanks every other setting (full context in
  docs/LAYOUT.md).
