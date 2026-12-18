# Repository layout

Full map, moved verbatim from AGENTS.md (most of it is derivable by reading the tree; the
rules that must always hold stay in AGENTS.md and `.claude/rules/`).

- `main.go` — Wails entry point: window options, embedded assets, bindings
- `app.go` — the bound struct; methods here are callable from the frontend. Wiring only:
  anything worth testing lives under `internal/`
- `internal/backend/` — finds the running backend (`GET /health` over 5150-5159, matching on
  `service`). Pure Go with no Wails import, so `go test` reaches it
- `internal/installer/` — what the window offers and does about the backend: `Look` (running,
  installable, stopped, unknown, setup failed, development build), `Install`, and `Prepare`,
  the startup step that extracts the payload and moves an installed backend to it
  (stop → extract → repair). Its dependencies are fields of `Deps`, so the orchestration is
  tested without launchd, the Task Scheduler or a real filesystem
- `internal/servicecli/` — spawns the backend's bundled `service.js` and reads its JSON.
  Registering a launchd agent or a Windows task correctly is already written and tested in
  `manga-tracker-api/deploy/lib`; this calls it rather than reimplementing it in Go
- `internal/payload/` — the backend, a Bun and the extension build, embedded with `go:embed`
  and extracted on first launch. `dist/` holds only `VERSION` in git: a development build
  carries nothing, `Available()` says so, and `wails dev` keeps working
- `frontend/` — React 19 + Vite 8 + TypeScript 7 (same stack as the dashboard), built with
  **Bun**; `wails.json` points `frontend:install`/`frontend:build` at it. The window's own
  pages (status screens, settings) are drawn with **`@galarap/ui`** on Tailwind CSS v4, and
  there is no other stylesheet: `src/style.css` imports Tailwind and the kit's tokens, holds
  the dashboard's design tokens (same colour names, each one `light-dark()`, dark by default
  and light when the system is), the window's scale as Tailwind's `@theme` (so `rounded-md`
  is 14px here, on purpose), and the **bridge** that restates the kit's `--ui-*` properties
  from those tokens. Two things there are deliberate: the buttons are pills by one unlayered
  rule on `[data-slot="button"]`, since the kit has no property for a button's radius alone;
  and the window's own base rules sit in `@layer base`, because unlayered they would beat
  the kit's utilities (a global `:focus-visible` drew a second ring inside every `Input`).
  `src/look.ts` holds the glass the window repeats on kit components, as utilities
  tailwind-merge recognises; `src/SettingsParts.tsx` the parts every settings section is
  built from. `lucide-react` stays, for the glyphs: the kit ships no icon set.
  `src/bridge.ts` is this side of the frame protocol; `src/theme.ts` keeps the Windows window
  background on the system theme
- `frontend/wailsjs/` — generated bindings (`wails build`/`wails dev` regenerate them)
- `internal/browsers/` — which Chromium browsers are installed, and opening **one specific
  one**: someone whose default is Safari still wants the extension in Brave
- `internal/syncurl/` — refuses a connection string that cannot work, and **assembles** one out
  of separately typed fields, returning a code the window turns into a sentence
- `internal/prefs/` — what the window remembers between runs (which browser opens a chapter),
  as a JSON file beside the database. Not in the payload tree, which an update replaces
  wholesale. A missing file is
  the zero value and no error; a file that is there and unreadable is an error, because those
  are different states. **Write through `Update`, never `Save`**: `Save` takes a whole `Prefs`,
  so building one from the single value at hand blanks every other setting — invisible while
  there was one field, and a lost browser choice the moment there were two
- `internal/reach/` — why sync cannot reach its store, by testing the network rather than by
  reading the driver's error text. Resolve the name, dial the port, and answer `unresolved`,
  `unreachable`, `reachable` or `unknown`. The sync host is **a seed list** for any cluster —
  every resolved `mongodb+srv://`, so every Atlas one — and may carry no port (27017) or be an
  SRV name kept from before conversion (its record is followed). Reading only `name:port`
  made every Atlas cluster `unknown`, and the keystore fallback never ran. Its network
  dependencies are parameters (`reach.Network`), so the tests touch neither a resolver nor a
  socket
- `internal/updates/` — whether a newer release is published: one question to GitHub's
  releases API (`/releases/latest`), the tag compared as numbers with `payload.Version()`.
  `current`, `available`, `unknown` and `development` (a build with no release tag, which asks
  nothing). And installing it: `download.go` (the installer, checked against the release's
  `SHA256SUMS.txt`), `install_darwin.go` (the bundle swapped in place, the relaunch),
  `install_windows.go` (the NSIS installer run with `/S` once the app quits). The window's
  notice and the settings section are `frontend/src/Updates.tsx`, the download's state shared
  between them `frontend/src/selfUpdate.ts`, their wording `frontend/src/updateStatus.ts`
- `internal/export/` — saves the backend's `GET /api/library/export?format=json|csv` into
  the file the save dialog answered: written beside it and renamed over it only once whole,
  so a transfer that stops halfway leaves the previous file alone. Its own HTTP client — the
  app's shared one times out at 5 s, and a big library is hundreds of MB — bounded on the
  headers only. Errors are `ErrUnsupported` (an older backend), `ErrDownload`, `ErrWrite`,
  which `ExportLibrary` turns into codes. The settings section is `frontend/src/Backup.tsx`,
  its wording and the dialog's own words `frontend/src/backupOutcome.ts`
- `internal/publicip/` — the address this machine appears to come from, which is the only way
  to learn what an allowlist has to contain. **IPv4 pinned**: on a dual-stack machine an
  unpinned request answers with the IPv6 address, and a firewall rule written from that allows
  nothing
- `build/` — icons and platform packaging metadata; `build/bin/` is the output (gitignored)
- `sources.json` — the commits of the sibling repos a release bundles, and the Bun version.
  Pinned to commits, not `main`: a tag has to be rebuildable, and a broken commit landing in a
  sibling repo must not silently ship.
  **A change here that depends on a sibling repo bumps its pin in the same PR.** Three releases
  in a row needed a follow-up commit for this, each caught only by reading the pin by hand
  before tagging — and the failure it produces is not a build error but an app that ships and
  then does not work: the bundled CLI answering a question the app has stopped asking
