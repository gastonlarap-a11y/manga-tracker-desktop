# manga-tracker-desktop

Desktop app (Wails v2, Go + React) that makes the local-first manga tracker installable by
someone who does not program. One download, and the browser extension is one click away.

**Current state.** Released and in use: the installer (first install, and updating the backend
in place when a newer app is installed over an older one), the window, and the settings
screen (sync with a diagnosis of why it is down, the extension, which browser opens a
chapter, exporting the library as a JSON backup or a CSV), and updating itself — download,
checksum, "Reiniciar e instalar" (`internal/updates`). macOS Apple Silicon and Windows
x64, from GitHub Releases. The window's screens are drawn with `@galarap/ui` in the window's
own look (see `docs/LAYOUT.md`). **macOS 15 is the floor** (`LSMinimumSystemVersion`): the
kit's colours are `light-dark()`, which WebKit has from Safari 17.5. On macOS 13 and 14
that was a Safari update someone may never have installed; macOS 15 came out with Safari 18
(Apple's Safari 18 notes list it), so no update is left to chance. A copy
on macOS 13 or 14 that self-updates gets an app macOS will not open, and the release notes
say so first.

Sibling repos, consumed but never merged into this one:
- `../manga-tracker-api` — the backend. Runs as a **system service**, not as a child of this
  app.
- `../manga-tracker-dashboard` — the UI the window shows.
- `../manga-tracker-extension` — what the app helps install into the user's browsers.

Full directory map: [docs/LAYOUT.md](docs/LAYOUT.md).

## What this app is, and what it deliberately is not

Three responsibilities, and nothing else:

1. **Installer.** Copies the backend tree into the user's data directory, registers the
   system service and starts it.
2. **Window.** Shows the dashboard served by that backend.
3. **Settings.** Opt-in sync, a per-browser button to install the extension, and a copy of
   the library to keep — the export is the backend's; saving it to a file is the window's,
   because the embedded dashboard cannot (see the download rule below).

It **does not own the backend process**. That is the load-bearing decision of the whole
design: if the backend only lived while the app was open, the extension could not record a
chapter with the app closed — which is exactly when someone reads manga. The backend is a
launchd job on macOS and a scheduled task on Windows, the same way it already runs today.

The consequence worth stating: this app can be closed, or never opened, and tracking keeps
working. It is a control panel, not a runtime.

## Non-obvious locations
- `app.go` — the bound struct; wiring only: anything worth testing lives under `internal/`.
- `frontend/wailsjs/` — generated bindings (`wails build`/`wails dev` regenerate them); never edit.
- `internal/payload/dist/` holds only `VERSION` in git: a development build carries nothing.
- `sources.json` — the commits of the sibling repos a release bundles, and the Bun version.
  **A change here that depends on a sibling repo bumps its pin in the same PR**: the failure is
  not a build error but an app that ships and then does not work.

## Commands
- Dev: `wails dev` · Build: `wails build`
- Frontend alone: `cd frontend && bun run build` — `tsc -b` then Vite. **`-b`, not bare
  `tsc`**: `tsconfig.json` is a solution file with no files of its own, and the bare `tsc` the
  script used to run checked nothing and passed every time
- Frontend tests: `cd frontend && bun run test` (`bun test`; pure logic lives in modules like
  `src/syncOutcome.ts` so it is tested without rendering)
- Go: `go vet ./...` · `go test -race ./...`

## Area rules — read before touching these paths
Claude Code loads them automatically; other agents read the file first.

| Touching | Read |
|---|---|
| `internal/installer/**`, `payload/**`, `servicecli/**`, `app.go`, `main.go` | `.claude/rules/installer-lifecycle.md` |
| `internal/reach/**`, `syncurl/**`, `publicip/**`, `servicecli/**`, sync screens | `.claude/rules/sync-diagnosis.md` |
| `main.go`, `frontend/src/**`, `export/**`, `browsers/**`, `updates/**`, `prefs/**` | `.claude/rules/window-embedding.md` |
| `build/**`, `wails.json` | `.claude/rules/windows-installer.md` |

## Rules
- **Never vendor the sibling repos.** They are consumed as released artifacts; a copy of
  their source in here would rot the day one of them changes.
- **Nothing personal ships.** `manga-tracker-api/deploy/azure.json` names the author's own
  resource group and vault. It is not a secret, but it has no business inside an artifact
  someone else installs: `deploy/` is excluded from what gets packaged, except the service
  modules the installer reuses (`deploy/lib/{macos,windows,platform}.ts`).
- **Sync is off by default and never shared.** With no credentials the library lives in the
  local SQLite file, there is no automatic sync and no button to trigger one — the backend
  and dashboard already behave that way with `MONGODB_URL` unset. A user who wants sync
  enters **their own** credentials, stored in the system keystore (Keychain / DPAPI). The
  author's Key Vault cascade is not distributed.
- **The backend's port is not 5150 by convention.** The installer picks a free port in
  **5150-5159** — the range the extension probes — and writes it into the service's
  environment. Widening the range means changing it in the extension too.
- The extension's Web Store URL is **configuration, not code**. It was approved on
  2026-08-10, and holding the id in `StoreURL` is what let the one-click button start working
  without shipping a new version. The manual "load unpacked" path stays for development
  builds — as that, not as "the review is pending".
- **"I could not find out" is a state, never a false.** Four times now a boolean has had to
  grow a companion for it: `Settings.asked` (no service, versus could not ask one),
  `SyncOutcome.settled` (it did not connect, versus it was still restarting when I looked),
  `Look` (nothing answered, versus nothing is installed — see below), and `reach.Unknown` (the
  path is closed, versus the probe could not be carried out). Every time, the missing
  distinction produced a screen that confidently said something untrue: the second told someone
  their working sync had failed, and the third offered to install over a configured machine.
  Anything answered by asking a service that is being restarted needs the third state before it
  needs anything else.

## Engineering standards
- Every feature ships with its tests. `go vet` + `go test` + the frontend build and tests must
  pass on macOS and Windows before declaring work done; report real results.
- Handle errors explicitly at boundaries: a bound method returns an error the frontend can
  render, never a silent failure.
- UI strings are Spanish; code, identifiers and comments are English.

<!-- dev-harness:agreement:start -->
<!-- Written by `harness repo adopt` from dev-harness/standards/agreement.md. Edit it there, then adopt again. -->

## Working agreement

- **Language**: talk to the person in Spanish; code, identifiers, comments, commit messages and
  config files are in English.
- **Authorship**: commits, pull requests and issues carry only the person's identity — no
  co-author trailer, no "generated with" footer, no AI attribution anywhere.
- **Publishing**: commit, push, open or merge a pull request only when the person orders it; then
  on a branch, with Conventional Commits (`feat|fix|refactor|test|chore(scope): message`).
- **No cost**: nothing that costs money — a paid API key, credits, a plan, paid CI minutes —
  unless the person said so first.
- **Verify before you say**: run this repository's own checks and report what they really
  printed; name what stayed unverified.
- **Look it up, or ask**: for a third-party API read its official documentation instead of
  trusting memory; when a request can be read two ways, ask.

<!-- dev-harness:agreement:end -->
