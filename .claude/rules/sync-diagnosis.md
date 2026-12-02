---
paths:
  - "internal/reach/**"
  - "internal/syncurl/**"
  - "internal/publicip/**"
  - "internal/servicecli/**"
  - "app.go"
  - "frontend/src/sync*"
  - "frontend/src/Sync*"
---
<!-- origin: 2026-12-02 — moved verbatim from AGENTS.md (each bullet records a failure already hit)
     review-by: 2027-06-01 — re-test with the rule removed; retire if not needed -->

# Sync: credential, diagnosis and connection strings

- **The credential lives in the system keystore, and the app finds out whether that works.**
  `set-sync` leaves only a marker in the service's configuration; the bundled launcher reads the
  real value at startup. Whether a service *can* read its own keystore then is not knowable in
  advance — a Windows task running as S4U has no password behind it, and user-scope DPAPI
  derives its key from one — so the app watches whether sync comes up and calls
  `pin-config-secret` if it did not, putting the credential back in the file and saying so.
  Never assume the good path worked; watch for it.
  **But only when an unreadable keystore is a possible explanation.** The fallback used to run
  on any sync that failed to come up, and that is how a Mac with a perfectly good Keychain
  ended up with its MongoDB password in plaintext in `com.mangatracker.plist`: the cluster's
  allowlist no longer held the machine's address, and nothing about where a password lives
  could have fixed a connection that never reached the server. `awaitSyncOrFallBack` now probes
  the path first and falls back only on `reach.Reachable`. A retry never falls back at all —
  someone asking to try again is not asking to move their password somewhere weaker. And the
  state has a way out: `use-stored-sync` is reachable from the settings screen while sync is
  configured, which it was not, so the degraded state was permanent once entered.
- **"It did not connect" is not a cause.** It is the same sentence for an allowlist that no
  longer has this machine's address, a name that stopped resolving, a wrong password and a
  keystore the service cannot read — and the driver words all four as `Server selection timed
  out after 15000 ms`. Matching on that string would be guessing and would break the day the
  driver rewords it, so `internal/reach` tests the path instead and the screen explains what it
  found. This is not decoration: every action taken on a failed sync has to know which of the
  four it was, and taking the wrong one is what the rule below is about.
- **The app knows a connection string and nothing about where Mongo lives.** A residential IP
  rotates — twice in one afternoon, on the machine this was written for — and a managed
  database's allowlist stops matching it, which is the single most likely reason a sync that
  worked yesterday does not today. The screen reports the machine's public address (via
  `internal/publicip`) and leaves the allowlist to a person in their provider's portal — the
  same shape as sync itself, which takes a connection string and never asks whose it is. An
  opt-in button that wrote the firewall rule itself through `az rest` (`internal/azurefw`) was
  built and dropped before ever landing, with the move off Azure: on Atlas a one-time
  `0.0.0.0/0` entry solves what it existed for.
- **A credential never goes into a command line.** `CallWithSecret` puts it on the service
  control's stdin; `Call` is for everything else. An argument is readable by every process on
  the machine (`ps`, Task Manager) for as long as the command runs, which is the rule
  manga-tracker-api already holds for `az`. Tests assert the value is absent from the recorded
  arguments, not merely present on stdin.
- **A password is percent-encoded by `net/url`, never by hand.** A MongoDB URI is a URL, so a
  password holding `@`, `:`, `/`, `?`, `#` or `%` breaks one it is pasted into — and the failure
  is an authentication error, not a parse error, so nothing on screen points at the cause. That
  is the whole reason `syncurl.Build` exists and why the fields form is the default.
