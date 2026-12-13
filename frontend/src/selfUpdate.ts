import { DownloadUpdate, RestartToUpdate } from "../wailsjs/go/main/App";
import { EventsOn } from "../wailsjs/runtime/runtime";
import { type DownloadProgress, percentOf, updateProblem } from "./updateStatus";

/**
 * Installing a newer release from inside the app, as in code-flow-go: one
 * download for the whole window, whichever button started it — the corner
 * notice and the settings screen both read this store.
 */
export type InstallState =
  | { kind: "idle" }
  | { kind: "downloading"; percent: number | null }
  | { kind: "ready" }
  | { kind: "restarting" }
  | { kind: "failed"; message: string; detail: string };

let state: InstallState = { kind: "idle" };
const listeners = new Set<() => void>();

function set(next: InstallState): void {
  state = next;
  for (const listener of listeners) {
    listener();
  }
}

export const installStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot: (): InstallState => state,
};

/** Downloads, verifies and puts the newer release in place. */
export async function startUpdate(): Promise<void> {
  if (state.kind === "downloading" || state.kind === "restarting") {
    return;
  }
  set({ kind: "downloading", percent: 0 });
  const stop = EventsOn("update:progress", (progress: DownloadProgress) => {
    if (state.kind === "downloading") {
      set({ kind: "downloading", percent: percentOf(progress) });
    }
  });
  try {
    await DownloadUpdate();
    set({ kind: "ready" });
  } catch (reason) {
    set({ kind: "failed", ...updateProblem(reason) });
  } finally {
    stop();
  }
}

/** Quits into the new version. On success the app is gone; on failure it says why. */
export async function restartToUpdate(): Promise<void> {
  set({ kind: "restarting" });
  try {
    await RestartToUpdate();
  } catch (reason) {
    set({ kind: "failed", ...updateProblem(reason) });
  }
}

/**
 * The state to show: the store's, except that a launch whose Go side already
 * holds a verified installer is ready even if this window never started it.
 */
export function shownState(stored: InstallState, ready: boolean): InstallState {
  return stored.kind === "idle" && ready ? { kind: "ready" } : stored;
}
