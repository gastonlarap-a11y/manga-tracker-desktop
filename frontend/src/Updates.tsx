import { Button, cn, Switch } from "@galarap/ui";
import { Download, RefreshCw, RotateCw, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  CheckForUpdate,
  DismissUpdate,
  OpenUpdatePage,
  SetUpdateChecks,
} from "../wailsjs/go/main/App";
import type { main } from "../wailsjs/go/models";
import {
  installStore,
  restartToUpdate,
  shownState,
  startUpdate,
} from "./selfUpdate";
import { GLASS_SHADOW, GLASS_STRONG, PRIMARY_GLOW } from "./look";
import { Actions, Note, Reason, SettingsCard } from "./SettingsParts";
import { canCheckAgain, noticeFor, updateLine } from "./updateStatus";

/** What a failed action says; the Go side returns codes, never sentences. */
const UPDATE_PROBLEMS: Record<string, string> = {
  "no-update": "No hay una versión nueva para descargar.",
  "bad-version": "Esa no es una versión.",
};

/** Where a failure is written: under the notice's row, or in the section. */
const NOTICE_PROBLEM = "m-0 basis-full text-[0.8rem] text-danger";
const SECTION_PROBLEM = "m-0 text-[0.88rem] text-danger";

function problemOf(reason: unknown): string {
  const code = String(reason);
  return UPDATE_PROBLEMS[code] ?? `No se pudo completar. ${code}`;
}

/**
 * The button that installs the newer release from here: "Actualizar", the
 * download's progress, then "Reiniciar e instalar". A build that cannot
 * replace itself (`selfUpdate` false) opens the release's page instead, as
 * every release before 0.1.27 did.
 */
function InstallAction({
  status,
  onProblem,
  size = "md",
}: {
  status: main.UpdateStatus;
  onProblem: (problem: string) => void;
  /** `sm` in the corner notice, which is one line over the dashboard. */
  size?: "sm" | "md";
}) {
  const stored = useSyncExternalStore(
    installStore.subscribe,
    installStore.getSnapshot,
  );
  if (!status.selfUpdate) {
    return (
      <Button
        size={size}
        className={PRIMARY_GLOW}
        onClick={() => {
          OpenUpdatePage().catch((reason: unknown) =>
            onProblem(problemOf(reason)),
          );
        }}
      >
        <Download aria-hidden="true" className="size-4" />
        Descargar {status.latest}
      </Button>
    );
  }
  const install = shownState(stored, status.ready);
  switch (install.kind) {
    case "downloading":
      return (
        <Button size={size} className={PRIMARY_GLOW} disabled>
          Descargando…{install.percent === null ? "" : ` ${install.percent} %`}
        </Button>
      );
    case "ready":
      return (
        <Button
          size={size}
          className={PRIMARY_GLOW}
          onClick={() => void restartToUpdate()}
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Reiniciar e instalar
        </Button>
      );
    case "restarting":
      return (
        <Button size={size} className={PRIMARY_GLOW} disabled>
          Reiniciando…
        </Button>
      );
    default:
      return (
        <Button
          size={size}
          className={PRIMARY_GLOW}
          onClick={() => void startUpdate()}
        >
          <Download aria-hidden="true" className="size-4" />
          {install.kind === "failed" ? "Reintentar" : "Actualizar"}
        </Button>
      );
  }
}

/** Why the last attempt failed, under the button that can retry it. */
function InstallProblem({ className }: { className: string }) {
  const stored = useSyncExternalStore(
    installStore.subscribe,
    installStore.getSnapshot,
  );
  if (stored.kind !== "failed") {
    return null;
  }
  return (
    <p className={className} role="alert">
      {stored.message}
      {stored.detail !== "" && (
        <span className="opacity-75"> {stored.detail}</span>
      )}
    </p>
  );
}

/**
 * The corner notice: a newer release, the button that installs it, and a way
 * to close it for that release. Over the dashboard, bottom left — clear of the
 * floating gear and of anything the dashboard puts at the top — and only when
 * there is something to say.
 */
export function UpdateNotice({
  status,
  onDismissed,
}: {
  status: main.UpdateStatus | null;
  onDismissed: (version: string) => void;
}) {
  const [problem, setProblem] = useState("");
  const version = noticeFor(status);
  if (status === null || version === null) {
    return null;
  }

  return (
    // Bottom left, clear of the floating gear on the right, and glass like it:
    // it floats above the page rather than being part of it.
    <aside
      className={cn(
        GLASS_STRONG,
        GLASS_SHADOW,
        "fixed bottom-4 left-4 z-5 flex max-w-[min(440px,calc(100vw-96px))] flex-wrap items-center gap-x-2.5 gap-y-2 rounded-lg border py-2 pr-2 pl-3.5 text-[0.88rem] text-(--text)",
      )}
      aria-label="Versión nueva"
    >
      <Download aria-hidden="true" className="size-4.5 text-(--accent)" />
      <span>
        Hay una versión nueva: <strong>{version}</strong>
      </span>
      <InstallAction status={status} onProblem={setProblem} size="sm" />
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-(--text-2)"
        aria-label="No volver a avisar de esta versión"
        title="No volver a avisar de esta versión"
        onClick={() => {
          DismissUpdate(version)
            .then(() => onDismissed(version))
            .catch((reason: unknown) => setProblem(problemOf(reason)));
        }}
      >
        <X aria-hidden="true" className="size-4.5" />
      </Button>
      {problem !== "" && <p className={NOTICE_PROBLEM}>{problem}</p>}
      <InstallProblem className={NOTICE_PROBLEM} />
    </aside>
  );
}

/**
 * The settings screen's section: where this build stands, the download when
 * there is one, asking again, and turning the check off — which stops the one
 * request the app makes to GitHub on its own.
 */
export function UpdatesSection() {
  const [status, setStatus] = useState<main.UpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let current = true;
    // Remembered for this launch on the Go side, so this answers at once.
    CheckForUpdate(false)
      .then((found) => {
        if (current) {
          setStatus(found);
        }
      })
      .catch((reason: unknown) => {
        if (current) {
          setProblem(problemOf(reason));
        }
      });
    return () => {
      current = false;
    };
  }, []);

  async function checkAgain(): Promise<void> {
    setChecking(true);
    setProblem("");
    try {
      setStatus(await CheckForUpdate(true));
    } catch (reason) {
      setProblem(problemOf(reason));
    } finally {
      setChecking(false);
    }
  }

  async function setChecks(on: boolean): Promise<void> {
    setProblem("");
    try {
      await SetUpdateChecks(on);
      // Turned on, it asks now rather than at the next launch.
      setStatus(await CheckForUpdate(on));
    } catch (reason) {
      setProblem(problemOf(reason));
    }
  }

  return (
    <SettingsCard Icon={RefreshCw} title="Actualizaciones">
      {status === null ? (
        problem === "" && <Note>Comprobando…</Note>
      ) : (
        <>
          <Note>{updateLine(status)}</Note>
          {status.state === "unknown" && status.problem !== "" && (
            <p className="m-0">
              <Reason>{status.problem}</Reason>
            </p>
          )}
          <Actions>
            {status.state === "available" && (
              <InstallAction status={status} onProblem={setProblem} />
            )}
            {canCheckAgain(status) && (
              <Button
                variant="outline"
                disabled={checking}
                onClick={() => void checkAgain()}
              >
                {checking ? "Buscando…" : "Buscar de nuevo"}
              </Button>
            )}
          </Actions>
          {status.state !== "development" && (
            // Applied the moment it is flipped, which is what a switch says.
            <label className="flex items-center gap-2 text-[0.88rem]">
              <Switch
                checked={status.state !== "off"}
                onCheckedChange={(on) => void setChecks(on)}
              />
              Buscar versiones nuevas al abrir la app
            </label>
          )}
          <Note tone="quiet">
            Para saberlo, la app le pregunta a GitHub una vez por apertura. No
            se envía nada tuyo; GitHub solo ve la dirección desde la que llega
            la pregunta. "Actualizar" descarga el instalador, lo compara con la
            suma que publicó la versión y, al reiniciar, queda instalada.
          </Note>
        </>
      )}
      {problem !== "" && <Note tone="bad">{problem}</Note>}
      <InstallProblem className={SECTION_PROBLEM} />
    </SettingsCard>
  );
}
