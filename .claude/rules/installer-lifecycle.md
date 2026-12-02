---
paths:
  - "internal/installer/**"
  - "internal/payload/**"
  - "internal/servicecli/**"
  - "app.go"
  - "app_test.go"
  - "main.go"
---
<!-- origin: 2026-12-02 — moved verbatim from AGENTS.md (each bullet records a failure already hit)
     review-by: 2027-06-01 — re-test with the rule removed; retire if not needed -->

# Installer and backend lifecycle

- **`go:embed` does not keep permissions.** Everything comes back read-only, so the extracted
  Bun is chmod'ed explicitly — without it the install fails with "permission denied" on a file
  that is plainly there.
- The payload's version marker is written **last**. A run that dies halfway leaves none, so
  the next launch extracts again instead of trusting a half-written tree.
- **An update is `stop` → extract → `restart`, in that order**, and it happens at startup, not
  behind a button. The backend is a service running out of the tree being replaced: Windows
  will not unlink a running executable, and on both systems it would otherwise keep executing
  the old code until the next login. `stop` failing is *not* fatal — a payload shipped before
  that command existed answers "unknown command", and refusing to update then would strand
  exactly the people an update is for. Which is why extraction falls back to **renaming** the
  old tree aside (`runtime.old`, cleared on a later launch) when it cannot delete it: Windows
  allows the rename it denies the unlink. **An update that dies halfway still ends with the
  backend running**: before the stop, `.update-pending` is written in the data directory
  (outside `runtime/`, which is what an interrupted update leaves half written, and whose CLI
  then cannot say whether a service exists), and it is cleared only after `repair` succeeds —
  so the retry repairs, and a tree already extracted whose repair failed is repaired without
  extracting again.
- **`Look` probing the port is not enough to say a machine has nothing.** A backend restarting
  after an update answers nothing for a second, and that used to come back as
  `KindInstallable` — "Todavía no está instalado en esta computadora" — over a real
  installation with sync configured. `Install`'s own guard caught it, so the app contradicted
  itself across two screens: not installed, then already installed. The probe coming back empty
  now asks the service control before concluding anything: registered is `KindStopped` (with a
  button that starts it), and could-not-ask is `KindUnknown`, which offers no install at all.
  **And registered-but-silent is given time before it is "stopped"** (`Deps.Settle`, 15 s):
  launchd and the Task Scheduler report a job before its process listens, so answering at
  once put "instalado, pero no responde" on every launch after an update, with the dashboard
  a second away. For the same reason `StartService` (`installer.Start`) waits for the port
  `repair` reports, like `Install` does: returning as soon as the job was registered sent the
  window back to the screen the button was pressed on, and pressing it again only restarted
  the backend once more.
- **An update calls `repair`, not `restart`.** Restarting reloads what is already registered, so
  a machine installed before the launcher existed would go on starting the server directly. That
  is the whole migration, and it lives in `Prepare`.
- **Every service-CLI spawn hides its console on Windows.** The app is a GUI process, so
  each bundled-Bun invocation would otherwise open a console window for the second it runs —
  saving a connection flashed three of them across the screen. `servicecli` sets
  `CREATE_NO_WINDOW` on every spawn; a new spawn path must do the same. Every call is also
  bounded (`servicecli.DefaultTimeout`) and a failure carries the tail of the CLI's stderr —
  unbounded, a stuck CLI held "Instalando…" forever, and without stderr the screen said
  only "exit status 1".
- **Every bound method that reaches into `deps` starts with `a.begin()`.** Wails 2 (2.12, still in 2.16) runs
  `OnStartup` on a goroutine of its own while the window loads, so the first `Look` used to
  run in the middle of `Prepare` and report a half-extracted tree as "unknown", or a service
  stopped for an update as "stopped". `begin` waits for startup, and refuses when there is no
  data directory — `deps` are never wired then. A failed `Prepare` is `KindSetupFailed`, never
  `KindNoPayload`: that one says "development build", which for a release is untrue.
- Measured, so nobody has to guess: the real payload is **80 MB, 485 files, extracted in
  ~130 ms**, and a second launch skips it in microseconds. The app binary is ~96 MB.
